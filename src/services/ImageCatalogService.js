import * as THREE from 'three';
import localCatalog from '../assets/aquaCatalog.json' with { type: 'json' };

const DEFAULT_HUE_HEX = '#85CED1';
const ALT_HUE_HEX = '#83CFD2';
const FETCH_TIMEOUT_MS = 3500;
const LRU_MAX_ENTRIES = 32;
const MAX_CONCURRENT_LOADS = 2;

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
 * Catalog and throttled LRU texture loader for Aqua Splash floating cards.
 * Seeds immediately from `aquaCatalog.json` and optionally enriches from
 * Pexels, Unsplash, or Openverse when configured.
 */
export default class ImageCatalogService {
  /**
   * @param {object} [options]
   * @param {THREE.WebGLRenderer | null} [options.renderer]
   */
  constructor({ renderer = null } = {}) {
    this.renderer = renderer;
    this._destroyed = false;

    /** @type {Array<object>} */
    this.entries = [];
    this._seenIds = new Set();
    this._seenUrls = new Set();

    /** @type {Map<string, { texture: THREE.Texture, material: THREE.MeshStandardMaterial }>} */
    this._lruCache = new Map();

    /** @type {Map<string, Set<Function>>} */
    this._pendingListeners = new Map();
    /** @type {Array<{ url: string }>} */
    this._loadQueue = [];
    /** @type {Array<{ url: string, image: HTMLImageElement }>} */
    this._readyQueue = [];
    this._inFlightCount = 0;

    /** @type {Set<AbortController>} */
    this._abortControllers = new Set();

    /** @type {Map<string, string>} */
    this._modalSrcCache = new Map();

    this._seedLocalManifest();
    this._fetchOptionalRemoteCatalogs();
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

    for (let i = 0; i < localCatalog.length; i++) {
      this._addEntry(localCatalog[i]);
    }
  }

  /**
   * Deduplicate and append a normalized catalog entry.
   * @param {object} raw
   * @private
   */
  _addEntry(raw) {
    if (!raw || typeof raw !== 'object') {
      return;
    }

    const id = String(raw.id || `entry-${this.entries.length}`);
    const thumbUrl = raw.thumbUrl || null;
    const fullUrl = raw.fullUrl || null;

    if (this._seenIds.has(id)) {
      return;
    }
    if (thumbUrl && this._seenUrls.has(thumbUrl)) {
      return;
    }
    if (fullUrl && this._seenUrls.has(fullUrl)) {
      return;
    }

    this._seenIds.add(id);
    if (thumbUrl) {
      this._seenUrls.add(thumbUrl);
    }
    if (fullUrl) {
      this._seenUrls.add(fullUrl);
    }

    this.entries.push({
      id,
      title: raw.title || 'Aqua Splash Study',
      photographer: raw.photographer || 'Aqua Archive',
      paletteIndex: Number.isFinite(raw.paletteIndex) ? raw.paletteIndex : this.entries.length % 14,
      hueHex: raw.hueHex || (this.entries.length % 2 === 0 ? DEFAULT_HUE_HEX : ALT_HUE_HEX),
      license: raw.license || 'Curated Aqua Archive',
      source: raw.source || 'local',
      thumbUrl,
      fullUrl,
    });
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
   * Optionally query Pexels, Unsplash, or Openverse if enabled by environment variables.
   * Failures are silently swallowed so local fallback stays seamless.
   * @private
   */
  _fetchOptionalRemoteCatalogs() {
    const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};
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

    for (let i = 0; i < data.photos.length; i++) {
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

    for (let i = 0; i < data.results.length; i++) {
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

    for (let i = 0; i < data.results.length; i++) {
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
   * Deterministically retrieve a catalog entry by slot seed/index.
   * @param {number} index
   * @returns {object | null}
   */
  getEntry(index) {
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
   * Resolve a high-resolution image source URL or procedural data URL for the 2D modal.
   * @param {object | null} entry
   * @param {(paletteIndex: number) => string} renderHighResFn
   * @returns {string}
   */
  getModalImageSrc(entry, renderHighResFn) {
    if (entry?.fullUrl) {
      return entry.fullUrl;
    }

    const paletteIndex = entry?.paletteIndex ?? 0;
    const cacheKey = `local-${paletteIndex}`;
    if (this._modalSrcCache.has(cacheKey)) {
      return this._modalSrcCache.get(cacheKey);
    }

    const rendered = typeof renderHighResFn === 'function' ? renderHighResFn(paletteIndex) : '';
    if (rendered) {
      this._modalSrcCache.set(cacheKey, rendered);
    }
    return rendered;
  }

  /**
   * Start up to `MAX_CONCURRENT_LOADS` remote image fetches.
   * @private
   */
  _pumpLoadQueue() {
    if (this._destroyed || typeof Image === 'undefined') {
      return;
    }

    while (this._inFlightCount < MAX_CONCURRENT_LOADS && this._loadQueue.length > 0) {
      const { url } = this._loadQueue.shift();
      this._inFlightCount += 1;

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';

      img.onload = () => {
        this._inFlightCount = Math.max(0, this._inFlightCount - 1);
        if (!this._destroyed) {
          this._readyQueue.push({ url, image: img });
          this._pumpLoadQueue();
        }
      };

      img.onerror = () => {
        this._inFlightCount = Math.max(0, this._inFlightCount - 1);
        this._pendingListeners.delete(url);
        if (!this._destroyed) {
          this._pumpLoadQueue();
        }
      };

      img.src = url;
    }
  }

  /**
   * Evict oldest LRU entry if cache is at capacity.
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
   * Upload at most one completed remote texture per frame so rendering stays smooth.
   */
  update() {
    if (this._destroyed || this._readyQueue.length === 0) {
      return;
    }

    const { url, image } = this._readyQueue.shift();
    this._evictIfNeeded();

    const texture = new THREE.Texture(image);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    const maxAniso = this.renderer?.capabilities?.getMaxAnisotropy?.() || 4;
    texture.anisotropy = Math.min(4, maxAniso);
    texture.needsUpdate = true;

    const material = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.48,
      metalness: 0.02,
    });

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

    for (const controller of this._abortControllers) {
      controller.abort();
    }
    this._abortControllers.clear();

    this._loadQueue.length = 0;
    this._readyQueue.length = 0;
    this._pendingListeners.clear();
    this._modalSrcCache.clear();

    for (const entry of this._lruCache.values()) {
      entry.texture?.dispose?.();
      entry.material?.dispose?.();
    }
    this._lruCache.clear();
  }
}
