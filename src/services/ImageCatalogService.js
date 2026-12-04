import * as THREE from 'three';
import EventEmitter from '../experience/utils/EventEmitter.js';
import localCatalog from '../assets/aquaCatalog.json' with { type: 'json' };

const DEFAULT_HUE_HEX = '#85CED1';
const ALT_HUE_HEX = '#83CFD2';
const FETCH_TIMEOUT_MS = 5000;
const LRU_MAX_ENTRIES = 100;
const MAX_CONCURRENT_LOADS = 2;
const SHARD_PREFETCH_THRESHOLD = 0.8;
const MAX_DECK_SIZE = 2000;
const LOCAL_DEV_DATASET_BASE = '/__local-dataset';

const CATEGORY_TOKEN_OVERRIDES = Object.freeze({
  '3d': '3D',
  ai: 'AI',
  cd: 'CD',
  dj: 'DJ',
  dvd: 'DVD',
  pc: 'PC',
  suv: 'SUV',
  tshirt: 'T-Shirt',
  tv: 'TV',
  ufo: 'UFO',
  ukiyoe: 'Ukiyo-e',
  usb: 'USB',
  vr: 'VR',
  wifi: 'Wi-Fi',
});

/**
 * Convert a category slug (e.g. `stained-glass-mosaics`) into a readable label
 * (`Stained Glass Mosaics`).
 * @param {string | undefined | null} slug
 * @returns {string}
 */
export function formatCategoryLabel(slug) {
  const cleaned = String(slug || '').trim();
  if (!cleaned) {
    return 'General';
  }
  if (cleaned.toLowerCase() === 'all') {
    return 'All';
  }

  return cleaned
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((token) => {
      const lower = token.toLowerCase();
      if (CATEGORY_TOKEN_OVERRIDES[lower]) {
        return CATEGORY_TOKEN_OVERRIDES[lower];
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

/**
 * Fisher-Yates in-place shuffle returning the array.
 * @template T
 * @param {T[]} list
 * @returns {T[]}
 */
function fisherYatesShuffle(list) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

/**
 * Group records by category, Fisher-Yates shuffle within each category and
 * across category order, and interleave round-robin (1 item per category per
 * round) so consecutive items span distinct categories until buckets exhaust.
 * @template T
 * @param {T[]} records
 * @returns {T[]}
 */
export function stratifyByCategory(records) {
  if (!Array.isArray(records) || records.length === 0) {
    return [];
  }
  if (records.length === 1) {
    return [records[0]];
  }

  /** @type {Map<string, T[]>} */
  const buckets = new Map();
  for (let i = 0; i < records.length; i += 1) {
    const item = records[i];
    if (!item) {
      continue;
    }
    const category = String(item.category || 'general').trim() || 'general';
    let bucket = buckets.get(category);
    if (!bucket) {
      bucket = [];
      buckets.set(category, bucket);
    }
    bucket.push(item);
  }

  const bucketList = Array.from(buckets.values());
  for (let i = 0; i < bucketList.length; i += 1) {
    fisherYatesShuffle(bucketList[i]);
  }
  fisherYatesShuffle(bucketList);

  const result = [];
  let round = 0;
  let hasMore = true;

  while (hasMore) {
    hasMore = false;
    for (let i = 0; i < bucketList.length; i += 1) {
      const bucket = bucketList[i];
      if (round < bucket.length) {
        result.push(bucket[round]);
        if (round + 1 < bucket.length) {
          hasMore = true;
        }
      }
    }
    round += 1;
  }

  return result;
}

/**
 * Strip trailing slashes from a base URL.
 * @param {string | undefined | null} url
 * @returns {string}
 */
function stripTrailingSlash(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

/**
 * Convert a jsDelivr GitHub URL (`https://cdn.jsdelivr.net/gh/<owner>/<repo>@<ref>/<path>`)
 * into its `raw.githubusercontent.com` equivalent to bypass stale `@main` edge caches.
 * @param {string | undefined | null} url
 * @returns {string | null}
 */
function toGitHubRawUrl(url) {
  const cleaned = String(url || '').trim().split('?')[0];
  const match = cleaned.match(
    /^https:\/\/cdn\.jsdelivr\.net\/gh\/([^/]+\/[^/@]+)@([^/]+)\/(.+)$/i
  );
  if (!match) {
    return null;
  }
  const [, repo, ref, filePath] = match;
  return `https://raw.githubusercontent.com/${repo}/${ref}/${filePath}`;
}

/**
 * Extract record array from either an array payload or `{ records: [...] }`.
 * @param {any} payload
 * @returns {Array<object>}
 */
function extractShardRecords(payload) {
  if (Array.isArray(payload)) {
    return payload;
  }
  if (payload && Array.isArray(payload.records)) {
    return payload.records;
  }
  return [];
}

/**
 * Resolve a relative asset key or URL against a CDN base URL, optionally
 * rewriting a configured remote CDN prefix (e.g. to local dev dataset assets).
 * @param {string | null | undefined} value
 * @param {string} baseUrl
 * @param {string} [rewritePrefix]
 * @returns {string | null}
 */
function resolveCdnUrl(value, baseUrl, rewritePrefix = '') {
  if (!value || typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (rewritePrefix && baseUrl && trimmed.startsWith(`${rewritePrefix}/`)) {
    const relative = trimmed.slice(rewritePrefix.length + 1).replace(/^\/+/, '');
    return `${baseUrl}/${relative}`;
  }
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return trimmed;
  }
  const cleaned = trimmed.replace(/^\/+/, '');
  return baseUrl ? `${baseUrl}/${cleaned}` : cleaned;
}

/**
 * Convert a `#RRGGBB` hex string to HSL `{ h, s, l }` in degrees / [0, 1].
 * @param {string} hex
 * @returns {{ h: number, s: number, l: number } | null}
 */
function hexToHsl(hex) {
  if (typeof hex !== 'string') {
    return null;
  }

  const cleaned = hex.trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return null;
  }

  const r = parseInt(cleaned.slice(0, 2), 16) / 255;
  const g = parseInt(cleaned.slice(2, 4), 16) / 255;
  const b = parseInt(cleaned.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) * 0.5;

  if (max === min) {
    return { h: 0, s: 0, l };
  }

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;

  if (max === r) {
    h = (g - b) / d + (g < b ? 6 : 0);
  } else if (max === g) {
    h = (b - r) / d + 2;
  } else {
    h = (r - g) / d + 4;
  }

  return { h: h * 60, s, l };
}

/**
 * Check whether a hex color falls near the Pantone Aqua Splash (`#85CED1` / `#83CFD2`) range.
 * @param {string | undefined | null} hex
 * @returns {boolean}
 */
function isAquaSplashTone(hex) {
  const hsl = hexToHsl(hex);
  if (!hsl) {
    return true;
  }
  return hsl.h >= 162 && hsl.h <= 204 && hsl.s >= 0.18 && hsl.l >= 0.32 && hsl.l <= 0.9;
}

/**
 * Catalog and throttled 60 FPS LRU texture loader for Aqua Splash floating cards.
 * Seeds immediately from `aquaCatalog.json`, loads sharded Cloudflare R2 manifests
 * when `VITE_CDN_BASE_URL` is configured, and enforces a 100-texture GPU LRU cache.
 */
export default class ImageCatalogService extends EventEmitter {
  /**
   * @param {object} [options]
   * @param {THREE.WebGLRenderer | null} [options.renderer]
   */
  constructor({ renderer = null } = {}) {
    super();
    this.renderer = renderer;
    this._destroyed = false;

    /** @type {Array<object>} */
    this.entries = [];
    this._seenIds = new Set();
    this._seenUrls = new Set();

    /** @type {Array<object>} */
    this._galleryEntries = [];
    this._gallerySeenIds = new Set();
    /** @type {Set<number>} */
    this._loadedShardIndices = new Set();
    /** @type {Set<number>} */
    this._inFlightShardIndices = new Set();
    this._totalCatalogImages = 0;
    /** @type {Promise<{ addedEntries: Array<object>, hasMore: boolean, totalLoaded: number }> | null} */
    this._galleryFetchPromise = null;
    /** @type {Promise<{ totalLoaded: number, hasMore: boolean }> | null} */
    this._loadAllGalleryPromise = null;

    /** @type {Map<string, { texture: THREE.Texture, material: THREE.MeshStandardMaterial }>} */
    this._lruCache = new Map();

    this._textureLoader = new THREE.TextureLoader();
    this._textureLoader.setCrossOrigin('anonymous');

    /** @type {Map<string, Set<Function>>} */
    this._pendingListeners = new Map();
    /** @type {Array<{ url: string }>} */
    this._loadQueue = [];
    /** @type {Array<{ url: string, texture: THREE.Texture }>} */
    this._readyQueue = [];
    this._inFlightCount = 0;

    /** @type {Set<AbortController>} */
    this._abortControllers = new Set();

    /** @type {Map<string, string>} */
    this._modalSrcCache = new Map();

    // Sharded CDN / local dataset state
    this._cdnBaseUrl = '';
    this._rewriteRemotePrefix = '';
    this._isLocalDevCatalog = false;
    this._cdnActive = false;
    /** @type {Array<{ index?: number, key?: string, url?: string, count?: number }>} */
    this._manifestShards = [];
    /** @type {number[]} */
    this._unvisitedShardIndices = [];
    /** @type {Array<object>} */
    this._cdnDeck = [];
    this._deckCursor = 0;
    this._currentShardSize = 0;
    this._currentShardServedCount = 0;
    this._prefetchingShard = false;

    this._initialCatalogSettled = false;
    /** @type {((info: { settled: boolean, cdnActive: boolean, source: string }) => void) | null} */
    this._resolveInitialCatalog = null;
    this._initialCatalogPromise = new Promise((resolve) => {
      this._resolveInitialCatalog = resolve;
    });

    this._seedLocalManifest();
    this._initRemoteCatalogs();
  }

  /**
   * Resolve and emit initial catalog settlement once (manifest shard ready or fallback active).
   * @param {'manifest' | 'fallback' | 'destroyed'} [source='fallback']
   * @private
   */
  _markInitialCatalogSettled(source = 'fallback') {
    if (this._initialCatalogSettled) {
      return;
    }
    this._initialCatalogSettled = true;
    const info = {
      settled: true,
      cdnActive: this._cdnActive,
      source,
    };
    this._resolveInitialCatalog?.(info);
    this._resolveInitialCatalog = null;
    if (!this._destroyed) {
      this.emit('catalog:settled', info);
    }
  }

  /**
   * Return whether the initial catalog probe/shard load has settled.
   * @returns {boolean}
   */
  isInitialReady() {
    return this._initialCatalogSettled;
  }

  /**
   * Resolves once either the initial remote/local shard activates or fallback completes.
   * @returns {Promise<{ settled: boolean, cdnActive: boolean, source: string }>}
   */
  waitForInitialCatalog() {
    return this._initialCatalogPromise;
  }

  /**
   * Attach or update the WebGLRenderer reference for anisotropy queries.
   * @param {THREE.WebGLRenderer | null} renderer
   */
  setRenderer(renderer) {
    this.renderer = renderer;
  }

  /**
   * Seed catalog entries from local curated Aqua Splash manifest.
   * @private
   */
  _seedLocalManifest() {
    if (!Array.isArray(localCatalog)) {
      return;
    }

    for (let i = 0; i < localCatalog.length; i += 1) {
      this._addEntry(localCatalog[i]);
    }
  }

  /**
   * Normalize a raw catalog record into the canonical card entry shape.
   * @param {object} raw
   * @param {number} fallbackIndex
   * @param {string} [cdnBaseUrl]
   * @returns {object | null}
   * @private
   */
  _normalizeEntry(raw, fallbackIndex, cdnBaseUrl = '', rewritePrefix = '') {
    if (!raw || typeof raw !== 'object') {
      return null;
    }

    const id = String(raw.id || raw.sourceId || `entry-${fallbackIndex}`);
    const thumbUrl = resolveCdnUrl(raw.thumbUrl, cdnBaseUrl, rewritePrefix);
    const fullUrl = resolveCdnUrl(raw.fullUrl, cdnBaseUrl, rewritePrefix);

    const category = String(raw.category || 'general').trim() || 'general';

    return {
      id,
      title: raw.title || 'Aqua Splash Study',
      photographer: raw.photographer || raw.author || 'Aqua Archive',
      paletteIndex: Number.isFinite(raw.paletteIndex) ? raw.paletteIndex : fallbackIndex % 14,
      hueHex: raw.hueHex || raw.dominantHex || (fallbackIndex % 2 === 0 ? DEFAULT_HUE_HEX : ALT_HUE_HEX),
      license: raw.license || 'Curated Aqua Archive',
      source: raw.source || 'local',
      sourceUrl: raw.sourceUrl || null,
      category,
      categoryLabel: formatCategoryLabel(category),
      colorMode: raw.colorMode || 'harmony',
      thumbUrl,
      fullUrl,
    };
  }

  /**
   * Deduplicate and append a normalized catalog entry to the local/fallback catalog.
   * @param {object} raw
   * @private
   */
  _addEntry(raw) {
    const normalized = this._normalizeEntry(raw, this.entries.length);
    if (!normalized) {
      return;
    }

    if (this._seenIds.has(normalized.id)) {
      return;
    }
    if (normalized.thumbUrl && this._seenUrls.has(normalized.thumbUrl)) {
      return;
    }
    if (normalized.fullUrl && this._seenUrls.has(normalized.fullUrl)) {
      return;
    }

    this._seenIds.add(normalized.id);
    if (normalized.thumbUrl) {
      this._seenUrls.add(normalized.thumbUrl);
    }
    if (normalized.fullUrl) {
      this._seenUrls.add(normalized.fullUrl);
    }

    this.entries.push(normalized);
    this._appendGalleryEntries([normalized]);
  }

  /**
   * Deduplicate and append normalized entries into the persistent gallery collection.
   * @param {Array<object>} entries
   * @returns {Array<object>}
   * @private
   */
  _appendGalleryEntries(entries) {
    if (!Array.isArray(entries) || entries.length === 0) {
      return [];
    }

    const added = [];
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      if (!entry || !entry.id || this._gallerySeenIds.has(entry.id)) {
        continue;
      }
      this._gallerySeenIds.add(entry.id);
      this._galleryEntries.push(entry);
      added.push(entry);
    }
    return added;
  }

  /**
   * Fetch JSON with an AbortController timeout, returning null silently on failure.
   * @param {string} url
   * @param {RequestInit} [init]
   * @returns {Promise<any | null>}
   * @private
   */
  async _fetchJsonWithTimeout(url, init = {}) {
    if (typeof fetch !== 'function' || typeof AbortController !== 'function') {
      return null;
    }

    const controller = new AbortController();
    this._abortControllers.add(controller);
    const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(url, { ...init, signal: controller.signal });
      if (!response.ok) {
        return null;
      }
      return await response.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timeoutId);
      this._abortControllers.delete(controller);
    }
  }

  /**
   * Initialize local dev dataset (if available) or sharded CDN loading when
   * `VITE_CDN_BASE_URL` is configured, otherwise fall back to legacy APIs / local catalog.
   * @private
   */
  _initRemoteCatalogs() {
    const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};
    const cdnBaseUrl = stripTrailingSlash(env.VITE_CDN_BASE_URL);
    const isDev = Boolean(env.DEV);

    this._initCatalogSource(cdnBaseUrl, isDev, env).finally(() => {
      this._markInitialCatalogSettled(this._cdnActive ? 'manifest' : 'fallback');
    });
  }

  /**
   * Probe local Vite dev `./dataset-dist` mount first in dev mode, then fall back
   * to `VITE_CDN_BASE_URL` or legacy API sources.
   * @param {string} cdnBaseUrl
   * @param {boolean} isDev
   * @param {object} env
   * @private
   */
  async _initCatalogSource(cdnBaseUrl, isDev, env) {
    if (isDev) {
      const localManifest = await this._fetchJsonWithTimeout(
        `${LOCAL_DEV_DATASET_BASE}/manifest.json`,
        { cache: 'no-store' }
      );
      if (this._destroyed) {
        return;
      }
      if (
        localManifest &&
        Array.isArray(localManifest.shards) &&
        localManifest.shards.length > 0
      ) {
        this._cdnBaseUrl = LOCAL_DEV_DATASET_BASE;
        this._isLocalDevCatalog = true;
        this._rewriteRemotePrefix = cdnBaseUrl;
        const activated = await this._activateManifest(localManifest, LOCAL_DEV_DATASET_BASE);
        if (activated || this._destroyed) {
          return;
        }
        this._isLocalDevCatalog = false;
        this._rewriteRemotePrefix = '';
      }
    }

    if (cdnBaseUrl) {
      this._cdnBaseUrl = cdnBaseUrl;
      await this._loadShardedManifest(cdnBaseUrl);
      return;
    }

    console.info(
      `[Catalog] VITE_CDN_BASE_URL is not set; using local fallback catalog (${this.entries.length} entries).`
    );

    const pexelsKey = env.VITE_PEXELS_API_KEY;
    const unsplashKey = env.VITE_UNSPLASH_ACCESS_KEY;
    const enableOpenverse = env.VITE_ENABLE_OPENVERSE === 'true';

    if (pexelsKey) {
      this._loadPexels(pexelsKey);
    }
    if (unsplashKey) {
      this._loadUnsplash(unsplashKey);
    }
    if (enableOpenverse) {
      this._loadOpenverse();
    }
  }

  /**
   * Fetch `${VITE_CDN_BASE_URL}/manifest.json` and activate its sharded deck.
   * Falls back cleanly to `aquaCatalog.json` on any error.
   * @param {string} cdnBaseUrl
   * @private
   */
  async _loadShardedManifest(cdnBaseUrl) {
    let manifest = await this._fetchJsonWithTimeout(`${cdnBaseUrl}/manifest.json`, {
      cache: 'no-store',
    });
    if (this._destroyed) {
      return;
    }
    if (!manifest || !Array.isArray(manifest.shards) || manifest.shards.length === 0) {
      const rawManifestUrl = toGitHubRawUrl(`${cdnBaseUrl}/manifest.json`);
      if (rawManifestUrl) {
        manifest = await this._fetchJsonWithTimeout(rawManifestUrl, { cache: 'no-store' });
        if (this._destroyed) {
          return;
        }
      }
    }
    if (
      !manifest ||
      !Array.isArray(manifest.shards) ||
      manifest.shards.length === 0
    ) {
      console.warn(
        `[Catalog] Remote manifest unavailable at ${cdnBaseUrl}/manifest.json; falling back to local catalog (${this.entries.length} entries).`
      );
      return;
    }

    await this._activateManifest(manifest, cdnBaseUrl);
  }

  /**
   * Activate a loaded sharded manifest, fetch an initial random shard, and emit `catalog:ready`.
   * @param {object} manifest
   * @param {string} sourceLabel
   * @returns {Promise<boolean>}
   * @private
   */
  async _activateManifest(manifest, sourceLabel) {
    this._manifestShards = manifest.shards;
    this._totalCatalogImages = Number.isFinite(manifest.totalImages)
      ? manifest.totalImages
      : 0;
    this._loadedShardIndices.clear();
    this._inFlightShardIndices.clear();
    this._unvisitedShardIndices = manifest.shards.map((_, index) => index);

    const firstRecords = await this._fetchNextRandomShard();
    if (this._destroyed) {
      return false;
    }
    if (firstRecords.length === 0) {
      console.warn(
        `[Catalog] Failed to load initial shard from ${sourceLabel}; falling back to local catalog (${this.entries.length} entries).`
      );
      return false;
    }

    this._cdnDeck = firstRecords;
    this._deckCursor = 0;
    this._currentShardSize = firstRecords.length;
    this._currentShardServedCount = 0;
    this._cdnActive = true;
    this.entries = this._cdnDeck;

    this._galleryEntries = [];
    this._gallerySeenIds.clear();
    this._appendGalleryEntries(firstRecords);

    const sourceKind = this._isLocalDevCatalog ? 'local dataset-dist' : 'CDN';
    console.info(
      `[Catalog] Loaded ${firstRecords.length} images from ${sourceKind} (${this._totalCatalogImages || firstRecords.length} total)`
    );
    this.emit('catalog:ready', {
      count: firstRecords.length,
      totalImages: this._totalCatalogImages || firstRecords.length,
    });
    this._markInitialCatalogSettled('manifest');
    return true;
  }

  /**
   * Return whether the remote sharded CDN catalog is currently active.
   * @returns {boolean}
   */
  isCdnActive() {
    return this._cdnActive;
  }

  /**
   * Fetch, normalize, and stratify a specific shard index from `this._manifestShards`.
   * Marks `shardIndex` as loaded on successful payload fetch.
   * @param {number} shardIndex
   * @returns {Promise<Array<object>>}
   * @private
   */
  async _fetchShardByIndex(shardIndex) {
    const shardMeta = this._manifestShards[shardIndex];
    if (!shardMeta) {
      return [];
    }

    const shardRef =
      this._isLocalDevCatalog ||
      this._cdnBaseUrl.startsWith('https://raw.githubusercontent.com/')
        ? shardMeta.key || shardMeta.url
        : shardMeta.url || shardMeta.key;
    const shardUrl = resolveCdnUrl(shardRef, this._cdnBaseUrl, this._rewriteRemotePrefix);
    if (!shardUrl) {
      return [];
    }

    this._inFlightShardIndices.add(shardIndex);
    try {
      const payload = await this._fetchJsonWithTimeout(shardUrl, { cache: 'no-store' });
      if (this._destroyed || !payload) {
        return [];
      }

      let rawRecords = extractShardRecords(payload);

      // If jsDelivr @main returns a stale cached shard whose length disagrees with
      // manifest.json, retry once against raw.githubusercontent.com.
      if (
        !this._isLocalDevCatalog &&
        Number.isFinite(shardMeta.count) &&
        rawRecords.length !== shardMeta.count
      ) {
        const rawFallbackUrl = toGitHubRawUrl(shardUrl);
        if (rawFallbackUrl) {
          const fallbackPayload = await this._fetchJsonWithTimeout(rawFallbackUrl, {
            cache: 'no-store',
          });
          if (this._destroyed) {
            return [];
          }
          const fallbackRecords = extractShardRecords(fallbackPayload);
          if (fallbackRecords.length > 0) {
            rawRecords = fallbackRecords;
          }
        }
      }

      this._loadedShardIndices.add(shardIndex);

      const normalized = [];
      for (let i = 0; i < rawRecords.length; i += 1) {
        const entry = this._normalizeEntry(
          rawRecords[i],
          i,
          this._cdnBaseUrl,
          this._rewriteRemotePrefix
        );
        if (entry) {
          normalized.push(entry);
        }
      }

      return stratifyByCategory(normalized);
    } finally {
      this._inFlightShardIndices.delete(shardIndex);
    }
  }

  /**
   * Pick a random unvisited shard from `manifest.shards`, fetch it, and stratify it by category.
   * @returns {Promise<Array<object>>}
   * @private
   */
  async _fetchNextRandomShard() {
    if (this._manifestShards.length === 0) {
      return [];
    }

    if (this._unvisitedShardIndices.length === 0) {
      this._unvisitedShardIndices = this._manifestShards.map((_, index) => index);
    }

    const pickPos = Math.floor(Math.random() * this._unvisitedShardIndices.length);
    const [shardIndex] = this._unvisitedShardIndices.splice(pickPos, 1);
    return this._fetchShardByIndex(shardIndex);
  }

  /**
   * Append newly fetched records to `_cdnDeck`, trimming old already-served entries if over capacity.
   * @param {Array<object>} records
   * @private
   */
  _appendToCdnDeck(records) {
    if (!Array.isArray(records) || records.length === 0) {
      return;
    }

    if (this._deckCursor > 0 && this._cdnDeck.length + records.length > MAX_DECK_SIZE) {
      const trimCount = Math.min(this._deckCursor, this._cdnDeck.length - 100);
      if (trimCount > 0) {
        this._cdnDeck.splice(0, trimCount);
        this._deckCursor -= trimCount;
      }
    }

    this._cdnDeck.push(...records);
  }

  /**
   * Silently prefetch the next unvisited shard in the background when 80% of the
   * current shard has been served, ensuring infinite zero-stall sailing.
   * @private
   */
  async _prefetchNextShard() {
    if (
      this._destroyed ||
      this._prefetchingShard ||
      !this._cdnActive ||
      this._manifestShards.length <= 1
    ) {
      return;
    }

    this._prefetchingShard = true;
    try {
      const nextRecords = await this._fetchNextRandomShard();
      if (this._destroyed || nextRecords.length === 0) {
        return;
      }

      const stratifiedNext = stratifyByCategory(nextRecords);
      this._appendToCdnDeck(stratifiedNext);
      this._currentShardSize = stratifiedNext.length;
      this._currentShardServedCount = 0;

      const addedEntries = this._appendGalleryEntries(stratifiedNext);
      if (addedEntries.length > 0) {
        this.emit('catalog:updated', {
          addedCount: addedEntries.length,
          totalLoaded: this._galleryEntries.length,
          hasMore: this.hasMoreGalleryShards(),
          categories: this.getCategories(),
        });
      }
    } finally {
      this._prefetchingShard = false;
    }
  }

  /**
   * Return a shallow copy of all currently loaded normalized gallery entries.
   * @returns {Array<object>}
   */
  getAllEntries() {
    return this._galleryEntries.slice();
  }

  /**
   * Return a sorted array of distinct non-empty category slugs across `_galleryEntries`.
   * @returns {string[]}
   */
  getCategories() {
    const categories = new Set();
    for (let i = 0; i < this._galleryEntries.length; i += 1) {
      const category = String(this._galleryEntries[i]?.category || '').trim();
      if (category) {
        categories.add(category);
      }
    }
    return Array.from(categories).sort((a, b) => a.localeCompare(b));
  }

  /**
   * Return sorted `{ slug, label }` category descriptors across `_galleryEntries`.
   * @returns {Array<{ slug: string, label: string }>}
   */
  getCategoryLabels() {
    return this.getCategories().map((slug) => ({
      slug,
      label: formatCategoryLabel(slug),
    }));
  }

  /**
   * Return whether additional CDN manifest shards remain unloaded for the gallery.
   * @returns {boolean}
   */
  hasMoreGalleryShards() {
    return Boolean(
      this._cdnActive &&
        this._loadedShardIndices.size < this._manifestShards.length
    );
  }

  /**
   * Return the total available catalog image count (remote manifest total when CDN is active,
   * otherwise the loaded local gallery count).
   * @returns {number}
   */
  getTotalCatalogCount() {
    return this._cdnActive && this._totalCatalogImages > 0
      ? this._totalCatalogImages
      : this._galleryEntries.length;
  }

  /**
   * Fetch and append the next unvisited CDN manifest shard for incremental gallery scrolling.
   * Deduplicates concurrent calls via an in-flight promise.
   * @returns {Promise<{ addedEntries: Array<object>, hasMore: boolean, totalLoaded: number }>}
   */
  async loadNextGalleryShard() {
    if (this._destroyed || !this.hasMoreGalleryShards()) {
      return {
        addedEntries: [],
        hasMore: false,
        totalLoaded: this._galleryEntries.length,
      };
    }

    if (this._galleryFetchPromise) {
      return this._galleryFetchPromise;
    }

    this._galleryFetchPromise = (async () => {
      let shardIndex = -1;

      while (this._unvisitedShardIndices.length > 0) {
        const candidate = this._unvisitedShardIndices.shift();
        if (
          !this._loadedShardIndices.has(candidate) &&
          !this._inFlightShardIndices.has(candidate)
        ) {
          shardIndex = candidate;
          break;
        }
      }

      if (shardIndex === -1) {
        for (let i = 0; i < this._manifestShards.length; i += 1) {
          if (
            !this._loadedShardIndices.has(i) &&
            !this._inFlightShardIndices.has(i)
          ) {
            shardIndex = i;
            break;
          }
        }
      }

      if (shardIndex === -1) {
        return {
          addedEntries: [],
          hasMore: false,
          totalLoaded: this._galleryEntries.length,
        };
      }

      const records = await this._fetchShardByIndex(shardIndex);
      if (this._destroyed || records.length === 0) {
        return {
          addedEntries: [],
          hasMore: this.hasMoreGalleryShards(),
          totalLoaded: this._galleryEntries.length,
        };
      }

      const addedEntries = this._appendGalleryEntries(records);
      this._appendToCdnDeck(addedEntries);

      const hasMore = this.hasMoreGalleryShards();
      this.emit('catalog:updated', {
        addedCount: addedEntries.length,
        totalLoaded: this._galleryEntries.length,
        hasMore,
        categories: this.getCategories(),
      });

      return {
        addedEntries,
        hasMore,
        totalLoaded: this._galleryEntries.length,
      };
    })();

    try {
      return await this._galleryFetchPromise;
    } finally {
      this._galleryFetchPromise = null;
    }
  }

  /**
   * Immediately remove deleted/blocked entries from the active in-memory catalog,
   * dispose their cached GPU textures, and notify 3D cards & gallery views.
   * @param {string[]} ids
   * @returns {number} Number of removed entries
   */
  removeEntriesByIds(ids = []) {
    const idSet = new Set(
      (Array.isArray(ids) ? ids : [])
        .map((id) => String(id ?? '').trim())
        .filter(Boolean)
    );
    if (idSet.size === 0) {
      return 0;
    }

    const removedUrls = new Set();
    let removedCount = 0;

    const filterList = (list) => {
      const kept = [];
      for (let i = 0; i < list.length; i += 1) {
        const entry = list[i];
        if (entry && idSet.has(String(entry.id))) {
          if (entry.thumbUrl) removedUrls.add(entry.thumbUrl);
          if (entry.fullUrl) removedUrls.add(entry.fullUrl);
          removedCount += 1;
          continue;
        }
        kept.push(entry);
      }
      return kept;
    };

    const prevGalleryLen = this._galleryEntries.length;
    this._cdnDeck = filterList(this._cdnDeck);
    this._galleryEntries = filterList(this._galleryEntries);
    if (this.entries !== this._cdnDeck) {
      this.entries = filterList(this.entries);
    } else {
      this.entries = this._cdnDeck;
    }

    if (this._deckCursor >= this._cdnDeck.length) {
      this._deckCursor = 0;
    }

    const galleryRemoved = prevGalleryLen - this._galleryEntries.length;
    if (this._totalCatalogImages > 0 && galleryRemoved > 0) {
      this._totalCatalogImages = Math.max(0, this._totalCatalogImages - galleryRemoved);
    }

    for (const id of idSet) {
      this._seenIds.delete(id);
      this._gallerySeenIds.delete(id);
    }

    for (const url of removedUrls) {
      this._seenUrls.delete(url);
      const cached = this._lruCache.get(url);
      if (cached) {
        this._lruCache.delete(url);
        cached.texture?.dispose?.();
        cached.material?.dispose?.();
      }
    }

    if (removedCount > 0 || idSet.size > 0) {
      this.emit('catalog:purged', {
        deletedIds: [...idSet],
      });
      this.emit('catalog:updated', {
        addedCount: 0,
        removedCount: galleryRemoved,
        totalLoaded: this._galleryEntries.length,
        hasMore: this.hasMoreGalleryShards(),
        categories: this.getCategories(),
      });
    }

    return removedCount;
  }

  /**
   * Reload the catalog manifest and initial shard (e.g. after Admin deletion).
   * In hosted mode, `preferRawGitHub` reads directly from `raw.githubusercontent.com`
   * so jsDelivr edge caching cannot re-introduce deleted entries.
   * @param {object} [options]
   * @param {boolean} [options.preferRawGitHub=false]
   * @returns {Promise<void>}
   */
  async reloadCatalog({ preferRawGitHub = false } = {}) {
    if (this._destroyed) {
      return;
    }

    this._galleryFetchPromise = null;
    this._loadAllGalleryPromise = null;

    if (this._isLocalDevCatalog) {
      const localManifest = await this._fetchJsonWithTimeout(
        `${LOCAL_DEV_DATASET_BASE}/manifest.json`,
        { cache: 'no-store' }
      );
      if (
        !this._destroyed &&
        localManifest &&
        Array.isArray(localManifest.shards) &&
        localManifest.shards.length > 0
      ) {
        await this._activateManifest(localManifest, LOCAL_DEV_DATASET_BASE);
      }
      return;
    }

    const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};
    const cdnBaseUrl = stripTrailingSlash(env.VITE_CDN_BASE_URL || this._cdnBaseUrl);
    if (!cdnBaseUrl) {
      return;
    }

    if (preferRawGitHub) {
      const rawBase = toGitHubRawUrl(`${cdnBaseUrl}/manifest.json`)?.replace(
        /\/manifest\.json$/,
        ''
      );
      if (rawBase) {
        this._cdnBaseUrl = rawBase;
        await this._loadShardedManifest(rawBase);
        return;
      }
    }

    this._cdnBaseUrl = cdnBaseUrl;
    await this._loadShardedManifest(cdnBaseUrl);
  }

  /**
   * Fetch all remaining unloaded manifest shards so the gallery grid and category
   * filters reflect the entire catalog rather than just the initial random shard.
   * Deduplicates concurrent calls.
   * @returns {Promise<{ totalLoaded: number, hasMore: boolean }>}
   */
  async loadAllGalleryShards() {
    if (this._destroyed || !this.hasMoreGalleryShards()) {
      return {
        totalLoaded: this._galleryEntries.length,
        hasMore: false,
      };
    }

    if (this._loadAllGalleryPromise) {
      return this._loadAllGalleryPromise;
    }

    this._loadAllGalleryPromise = (async () => {
      while (!this._destroyed && this.hasMoreGalleryShards()) {
        const prevLoadedCount = this._loadedShardIndices.size;
        const result = await this.loadNextGalleryShard();
        if (!result?.hasMore || this._loadedShardIndices.size <= prevLoadedCount) {
          break;
        }
      }

      return {
        totalLoaded: this._galleryEntries.length,
        hasMore: this.hasMoreGalleryShards(),
      };
    })();

    try {
      return await this._loadAllGalleryPromise;
    } finally {
      this._loadAllGalleryPromise = null;
    }
  }

  /**
   * @param {string} apiKey
   * @private
   */
  async _loadPexels(apiKey) {
    const data = await this._fetchJsonWithTimeout(
      'https://api.pexels.com/v1/search?query=aqua+ocean&color=85CED1&per_page=20',
      { headers: { Authorization: apiKey } }
    );
    if (this._destroyed || !Array.isArray(data?.photos)) {
      return;
    }

    for (let i = 0; i < data.photos.length; i += 1) {
      const photo = data.photos[i];
      if (!isAquaSplashTone(photo.avg_color)) {
        continue;
      }
      this._addEntry({
        id: `pexels-${photo.id}`,
        title: photo.alt || 'Aqua Ocean Study',
        photographer: photo.photographer || 'Pexels Photographer',
        paletteIndex: i % 14,
        hueHex: photo.avg_color || DEFAULT_HUE_HEX,
        license: 'Pexels License',
        source: 'pexels',
        thumbUrl: photo.src?.medium || null,
        fullUrl: photo.src?.large2x || photo.src?.large || null,
      });
    }
  }

  /**
   * @param {string} accessKey
   * @private
   */
  async _loadUnsplash(accessKey) {
    const data = await this._fetchJsonWithTimeout(
      'https://api.unsplash.com/search/photos?query=aqua+ocean&color=teal&per_page=20',
      { headers: { Authorization: `Client-ID ${accessKey}` } }
    );
    if (this._destroyed || !Array.isArray(data?.results)) {
      return;
    }

    for (let i = 0; i < data.results.length; i += 1) {
      const photo = data.results[i];
      if (!isAquaSplashTone(photo.color)) {
        continue;
      }
      this._addEntry({
        id: `unsplash-${photo.id}`,
        title: photo.alt_description || photo.description || 'Aqua Horizon',
        photographer: photo.user?.name || 'Unsplash Photographer',
        paletteIndex: i % 14,
        hueHex: photo.color || ALT_HUE_HEX,
        license: 'Unsplash License',
        source: 'unsplash',
        thumbUrl: photo.urls?.small || null,
        fullUrl: photo.urls?.regular || null,
      });
    }
  }

  /**
   * @private
   */
  async _loadOpenverse() {
    const data = await this._fetchJsonWithTimeout(
      'https://api.openverse.org/v1/images/?q=aqua+ocean&license=cc0,pdm&page_size=20'
    );
    if (this._destroyed || !Array.isArray(data?.results)) {
      return;
    }

    for (let i = 0; i < data.results.length; i += 1) {
      const item = data.results[i];
      const thumbUrl = item.thumbnail || item.url || null;
      const fullUrl = item.url || item.thumbnail || null;
      if (!thumbUrl) {
        continue;
      }
      this._addEntry({
        id: `openverse-${item.id}`,
        title: item.title || 'Aqua Waters',
        photographer: item.creator || 'Openverse Contributor',
        paletteIndex: i % 14,
        hueHex: DEFAULT_HUE_HEX,
        license: (item.license || 'CC0').toUpperCase(),
        source: 'openverse',
        thumbUrl,
        fullUrl,
      });
    }
  }

  /**
   * Retrieve the next catalog entry from the active shuffled R2 shard deck,
   * or deterministically from the local fallback catalog when CDN is inactive.
   * Triggers background prefetch of the next shard at 80% shard consumption.
   * @param {number} index
   * @returns {object | null}
   */
  getEntry(index) {
    if (this._cdnActive && this._cdnDeck.length > 0) {
      if (this._deckCursor >= this._cdnDeck.length) {
        this._cdnDeck = stratifyByCategory(this._cdnDeck);
        this.entries = this._cdnDeck;
        this._deckCursor = 0;
      }

      const entry = this._cdnDeck[this._deckCursor];
      this._deckCursor += 1;
      this._currentShardServedCount += 1;

      if (
        this._currentShardSize > 0 &&
        this._currentShardServedCount >= Math.ceil(this._currentShardSize * SHARD_PREFETCH_THRESHOLD)
      ) {
        this._prefetchNextShard();
      }

      return entry;
    }

    const count = this.entries.length;
    if (count === 0) {
      return null;
    }

    const safeIndex = Math.abs(Math.floor(index || 0)) % count;
    return this.entries[safeIndex];
  }

  /**
   * Return total number of entries currently in the catalog.
   * @returns {number}
   */
  getEntryCount() {
    return this.entries.length;
  }

  /**
   * Return an immediately usable material (LRU cached or palette fallback) and
   * enqueue async remote texture fetching when `entry.thumbUrl` is present.
   * @param {object | null} entry
   * @param {THREE.Material[]} fallbackMaterials
   * @param {(material: THREE.Material) => void} [onReady]
   * @returns {THREE.Material}
   */
  getMaterialForEntry(entry, fallbackMaterials, onReady) {
    const fallbackIndex = entry?.paletteIndex ?? 0;
    const safeIdx =
      ((fallbackIndex % fallbackMaterials.length) + fallbackMaterials.length) %
      fallbackMaterials.length;
    const fallbackMaterial = fallbackMaterials[safeIdx];

    const url = entry?.thumbUrl;
    if (!url || typeof Image === 'undefined') {
      return fallbackMaterial;
    }

    const cached = this._lruCache.get(url);
    if (cached) {
      // Refresh LRU recency
      this._lruCache.delete(url);
      this._lruCache.set(url, cached);
      return cached.material;
    }

    if (typeof onReady === 'function') {
      if (!this._pendingListeners.has(url)) {
        this._pendingListeners.set(url, new Set());
        this._loadQueue.push({ url });
      }
      this._pendingListeners.get(url).add(onReady);
      this._pumpLoadQueue();
    }

    return fallbackMaterial;
  }

  /**
   * Return a cached material for a URL if already present in the LRU cache.
   * @param {string | null | undefined} url
   * @returns {THREE.MeshStandardMaterial | null}
   */
  getCachedMaterial(url) {
    if (!url) {
      return null;
    }
    const cached = this._lruCache.get(url);
    if (!cached) {
      return null;
    }
    this._lruCache.delete(url);
    this._lruCache.set(url, cached);
    return cached.material;
  }

  /**
   * Load any remote texture URL (such as `fullUrl` for the 3D card preview)
   * through the throttled LRU cache and invoke `onReady(material)` once uploaded.
   * @param {string | null | undefined} url
   * @param {(material: THREE.MeshStandardMaterial) => void} [onReady]
   * @returns {THREE.MeshStandardMaterial | null}
   */
  loadUrlMaterial(url, onReady) {
    if (!url || typeof Image === 'undefined') {
      return null;
    }

    const cached = this.getCachedMaterial(url);
    if (cached) {
      return cached;
    }

    if (typeof onReady === 'function') {
      if (!this._pendingListeners.has(url)) {
        this._pendingListeners.set(url, new Set());
        this._loadQueue.push({ url });
      }
      this._pendingListeners.get(url).add(onReady);
      this._pumpLoadQueue();
    }

    return null;
  }

  /**
   * Resolve a high-resolution image source URL or procedural data URL for the 2D modal.
   * @param {object | null} entry
   * @param {(paletteIndex: number) => string} renderHighResFn
   * @returns {string}
   */
  getModalImageSrc(entry, renderHighResFn) {
    return this.getModalImageSources(entry, renderHighResFn).fullSrc;
  }

  /**
   * Resolve both immediate `thumbSrc` (400px WebP) and `fullSrc` (1200px WebP or procedural fallback)
   * so the 2D modal displays the cached thumbnail immediately and swaps in the full image once loaded.
   * @param {object | null} entry
   * @param {(paletteIndex: number) => string} renderHighResFn
   * @returns {{ thumbSrc: string, fullSrc: string }}
   */
  getModalImageSources(entry, renderHighResFn) {
    if (entry?.fullUrl || entry?.thumbUrl) {
      const fullSrc = entry.fullUrl || entry.thumbUrl || '';
      const thumbSrc = entry.thumbUrl || fullSrc;
      return { thumbSrc, fullSrc };
    }

    const paletteIndex = entry?.paletteIndex ?? 0;
    const cacheKey = `local-${paletteIndex}`;
    if (this._modalSrcCache.has(cacheKey)) {
      const cached = this._modalSrcCache.get(cacheKey);
      return { thumbSrc: cached, fullSrc: cached };
    }

    const rendered = typeof renderHighResFn === 'function' ? renderHighResFn(paletteIndex) : '';
    if (rendered) {
      this._modalSrcCache.set(cacheKey, rendered);
    }
    return { thumbSrc: rendered, fullSrc: rendered };
  }

  /**
   * Start up to `MAX_CONCURRENT_LOADS` remote texture fetches via `THREE.TextureLoader`.
   * @private
   */
  _pumpLoadQueue() {
    if (this._destroyed || typeof Image === 'undefined') {
      return;
    }

    while (this._inFlightCount < MAX_CONCURRENT_LOADS && this._loadQueue.length > 0) {
      const { url } = this._loadQueue.shift();
      this._inFlightCount += 1;

      this._textureLoader.load(
        url,
        (texture) => {
          this._inFlightCount = Math.max(0, this._inFlightCount - 1);
          if (this._destroyed) {
            texture?.dispose?.();
            return;
          }
          this._readyQueue.push({ url, texture });
          this._pumpLoadQueue();
        },
        undefined,
        () => {
          this._inFlightCount = Math.max(0, this._inFlightCount - 1);
          this._pendingListeners.delete(url);
          if (!this._destroyed) {
            this._pumpLoadQueue();
          }
        }
      );
    }
  }

  /**
   * Evict oldest LRU entry if cache is at capacity (max 100 textures),
   * immediately calling `texture.dispose()` to prevent GPU VRAM leaks.
   * @private
   */
  _evictIfNeeded() {
    while (this._lruCache.size >= LRU_MAX_ENTRIES) {
      const oldestKey = this._lruCache.keys().next().value;
      const oldest = this._lruCache.get(oldestKey);
      this._lruCache.delete(oldestKey);
      oldest?.texture?.dispose?.();
      oldest?.material?.dispose?.();
    }
  }

  /**
   * Upload at most one completed remote texture per frame so rendering stays at 60 FPS.
   */
  update() {
    if (this._destroyed || this._readyQueue.length === 0) {
      return;
    }

    const { url, texture } = this._readyQueue.shift();
    if (!texture) {
      return;
    }

    this._evictIfNeeded();

    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    const maxAniso = this.renderer?.capabilities?.getMaxAnisotropy?.() || 4;
    texture.anisotropy = Math.min(4, maxAniso);
    texture.needsUpdate = true;

    const img = texture.image;
    const aspect =
      img && img.width > 0 && img.height > 0 ? img.width / img.height : 4 / 3;

    const material = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.48,
      metalness: 0.02,
    });
    material.userData.aspect = aspect;

    this._lruCache.set(url, { texture, material });

    const listeners = this._pendingListeners.get(url);
    this._pendingListeners.delete(url);
    if (listeners) {
      for (const callback of listeners) {
        callback(material);
      }
    }
  }

  /**
   * Abort active requests and dispose all cached GPU textures and materials.
   */
  destroy() {
    this._destroyed = true;
    this._markInitialCatalogSettled('destroyed');

    for (const controller of this._abortControllers) {
      controller.abort();
    }
    this._abortControllers.clear();

    for (const item of this._readyQueue) {
      item.texture?.dispose?.();
    }

    this._loadQueue.length = 0;
    this._readyQueue.length = 0;
    this._pendingListeners.clear();
    this._modalSrcCache.clear();
    this._cdnDeck.length = 0;
    this._galleryEntries.length = 0;
    this._gallerySeenIds.clear();
    this._loadedShardIndices.clear();
    this._inFlightShardIndices.clear();
    this._galleryFetchPromise = null;
    this._loadAllGalleryPromise = null;
    this._manifestShards.length = 0;
    this._unvisitedShardIndices.length = 0;

    for (const entry of this._lruCache.values()) {
      entry.texture?.dispose?.();
      entry.material?.dispose?.();
    }
    this._lruCache.clear();
    this.removeAllListeners();
  }
}
