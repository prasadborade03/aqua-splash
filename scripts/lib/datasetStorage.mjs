import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_SHARD_SIZE = 500;
export const DEFAULT_DATASET_DIR = './dataset-dist';
export const DEFAULT_GITHUB_DATA_REPO = 'prasadborade03/aqua-splash-data';
export const DATASET_STATE_KEY = 'state/harvest-state.json';
export const MANIFEST_KEY = 'manifest.json';
export const DEFAULT_LOCAL_STATE_PATH = path.resolve('.cache', 'harvest-state.json');

/**
 * Strip trailing slashes from a URL string.
 * @param {string | undefined | null} url
 * @returns {string}
 */
function stripTrailingSlash(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

/**
 * Resolve the jsDelivr or custom CDN base URL from config / environment.
 * @param {object} [config]
 * @returns {string}
 */
export function resolvePublicBaseUrl(config = {}) {
  const explicit = stripTrailingSlash(
    config.publicBaseUrl ??
      config.VITE_CDN_BASE_URL ??
      process.env.VITE_CDN_BASE_URL ??
      ''
  );
  if (explicit) {
    return explicit;
  }

  const repo = String(
    config.githubDataRepo ??
      config.GITHUB_DATA_REPO ??
      process.env.GITHUB_DATA_REPO ??
      ''
  )
    .trim()
    .replace(/^\/+|\/+$/g, '');

  if (repo) {
    return `https://cdn.jsdelivr.net/gh/${repo}@main`;
  }

  return '';
}

/**
 * Format a shard key from a zero-based shard index.
 * @param {number} index
 * @returns {string}
 */
export function formatShardKey(index) {
  return `shards/shard-${String(index).padStart(2, '0')}.json`;
}

/**
 * Create a fresh empty harvest state object.
 * @returns {{
 *   version: number,
 *   updatedAt: string | null,
 *   seenSourceIds: string[],
 *   dHashes: string[],
 *   records: Record<string, object>,
 * }}
 */
export function createEmptyState() {
  return {
    version: 1,
    updatedAt: null,
    seenSourceIds: [],
    dHashes: [],
    records: {},
  };
}

/**
 * Normalize a loaded or partial harvest state object.
 * @param {object | null | undefined} raw
 * @returns {ReturnType<typeof createEmptyState>}
 */
export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') {
    return createEmptyState();
  }

  const seenSet = new Set(
    Array.isArray(raw.seenSourceIds)
      ? raw.seenSourceIds.map((id) => String(id).trim()).filter(Boolean)
      : []
  );

  const hashSet = new Set(
    Array.isArray(raw.dHashes)
      ? raw.dHashes.map((hash) => String(hash).trim().toLowerCase()).filter(Boolean)
      : []
  );

  const records = {};
  if (raw.records && typeof raw.records === 'object' && !Array.isArray(raw.records)) {
    for (const [key, value] of Object.entries(raw.records)) {
      if (!key || !value || typeof value !== 'object') {
        continue;
      }
      records[key] = value;
      seenSet.add(key);
      if (value.dHash) {
        hashSet.add(String(value.dHash).trim().toLowerCase());
      }
    }
  }

  return {
    version: Number.isFinite(raw.version) ? raw.version : 1,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
    seenSourceIds: [...seenSet],
    dHashes: [...hashSet],
    records,
  };
}

/**
 * Merge two harvest states idempotently.
 * @param {object | null | undefined} localState
 * @param {object | null | undefined} datasetState
 * @returns {ReturnType<typeof createEmptyState>}
 */
export function mergeStates(localState, datasetState) {
  const local = normalizeState(localState);
  const dataset = normalizeState(datasetState);

  return normalizeState({
    version: Math.max(local.version, dataset.version, 1),
    updatedAt: new Date().toISOString(),
    seenSourceIds: [...dataset.seenSourceIds, ...local.seenSourceIds],
    dHashes: [...dataset.dHashes, ...local.dHashes],
    records: {
      ...dataset.records,
      ...local.records,
    },
  });
}

/**
 * Record an accepted image entry into a harvest state object.
 * @param {ReturnType<typeof createEmptyState>} state
 * @param {{ sourceId: string, dHash?: string }} entry
 * @returns {ReturnType<typeof createEmptyState>}
 */
export function addStateEntry(state, entry) {
  const normalized = normalizeState(state);
  const sourceId = String(entry?.sourceId || '').trim();
  if (!sourceId) {
    return normalized;
  }

  const dHash = entry?.dHash ? String(entry.dHash).trim().toLowerCase() : '';
  const seenSet = new Set(normalized.seenSourceIds);
  seenSet.add(sourceId);

  const hashSet = new Set(normalized.dHashes);
  if (dHash) {
    hashSet.add(dHash);
  }

  normalized.seenSourceIds = [...seenSet];
  normalized.dHashes = [...hashSet];
  normalized.records[sourceId] = {
    ...normalized.records[sourceId],
    ...entry,
    sourceId,
    ...(dHash ? { dHash } : {}),
  };
  normalized.updatedAt = new Date().toISOString();

  return normalized;
}

/**
 * Read JSON from disk, returning `null` when missing.
 * @param {string} filePath
 * @returns {Promise<any | null>}
 */
async function readJsonIfExists(filePath) {
  try {
    const raw = await readFile(filePath, 'utf8');
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

/**
 * Write JSON to disk, creating parent directories automatically.
 * @param {string} filePath
 * @param {any} data
 * @param {boolean} [pretty]
 * @returns {Promise<number>}
 */
async function writeJsonFile(filePath, data, pretty = false) {
  const content = pretty ? `${JSON.stringify(data, null, 2)}\n` : JSON.stringify(data);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, content, 'utf8');
  return Buffer.byteLength(content, 'utf8');
}

/**
 * Load harvest state from a local JSON file, returning an empty state if absent.
 * @param {string} [filePath]
 * @returns {Promise<ReturnType<typeof createEmptyState>>}
 */
export async function loadLocalState(filePath = DEFAULT_LOCAL_STATE_PATH) {
  const parsed = await readJsonIfExists(filePath);
  return parsed ? normalizeState(parsed) : createEmptyState();
}

/**
 * Save harvest state to a local JSON file.
 * @param {object} state
 * @param {string} [filePath]
 * @returns {Promise<ReturnType<typeof createEmptyState>>}
 */
export async function saveLocalState(state, filePath = DEFAULT_LOCAL_STATE_PATH) {
  const normalized = normalizeState({
    ...state,
    updatedAt: new Date().toISOString(),
  });
  await writeJsonFile(filePath, normalized, true);
  return normalized;
}

/**
 * Merge existing and new catalog records idempotently by `id` or `sourceId`.
 * @param {Array<object>} [existingRecords]
 * @param {Array<object>} [newRecords]
 * @returns {Array<object>}
 */
export function mergeRecords(existingRecords = [], newRecords = []) {
  const byId = new Map();

  for (const record of existingRecords) {
    const key = record?.id || record?.sourceId;
    if (key) {
      byId.set(String(key), record);
    }
  }

  for (const record of newRecords) {
    const key = record?.id || record?.sourceId;
    if (key) {
      const existing = byId.get(String(key));
      byId.set(String(key), existing ? { ...existing, ...record } : record);
    }
  }

  return [...byId.values()];
}

/**
 * Interleave catalog records in round-robin category + source order so consecutive
 * items and shards span diverse categories and sources without clustering.
 * @param {Array<object>} [records]
 * @returns {Array<object>}
 */
export function interleaveRecords(records = []) {
  if (!Array.isArray(records) || records.length === 0) {
    return [];
  }

  const byCategory = new Map();
  for (const record of records) {
    if (!record || typeof record !== 'object') {
      continue;
    }
    const category = String(record.category || 'general').trim() || 'general';
    const source = String(record.source || 'unknown').trim().toLowerCase() || 'unknown';
    let sourceMap = byCategory.get(category);
    if (!sourceMap) {
      sourceMap = new Map();
      byCategory.set(category, sourceMap);
    }
    let list = sourceMap.get(source);
    if (!list) {
      list = [];
      sourceMap.set(source, list);
    }
    list.push(record);
  }

  // Round-robin sources within each category, rotating the starting source per category
  // so consecutive categories also alternate sources.
  const categoryQueues = [];
  let categoryIndex = 0;
  for (const [, sourceMap] of byCategory) {
    const sources = [...sourceMap.keys()];
    const offset = sources.length > 0 ? categoryIndex % sources.length : 0;
    const rotatedSources = [...sources.slice(offset), ...sources.slice(0, offset)];
    const sourceQueues = rotatedSources.map((src) => sourceMap.get(src));
    const interleavedCategory = [];

    let hasRemaining = true;
    let cursor = 0;
    while (hasRemaining) {
      hasRemaining = false;
      for (const queue of sourceQueues) {
        if (cursor < queue.length) {
          interleavedCategory.push(queue[cursor]);
          hasRemaining = true;
        }
      }
      cursor += 1;
    }

    if (interleavedCategory.length > 0) {
      categoryQueues.push({ items: interleavedCategory, index: 0 });
    }
    categoryIndex += 1;
  }

  const result = [];
  let remaining = true;
  while (remaining) {
    remaining = false;
    for (const bucket of categoryQueues) {
      if (bucket.index < bucket.items.length) {
        result.push(bucket.items[bucket.index]);
        bucket.index += 1;
        remaining = true;
      }
    }
  }

  return result;
}

/**
 * Chunk catalog records into shards of at most `shardSize` records (default 500).
 * @param {Array<object>} [records]
 * @param {number} [shardSize]
 * @returns {Array<{ index: number, key: string, count: number, records: Array<object> }>}
 */
export function buildShards(records = [], shardSize = DEFAULT_SHARD_SIZE) {
  const size = Number.isInteger(shardSize) && shardSize > 0 ? shardSize : DEFAULT_SHARD_SIZE;
  if (!Array.isArray(records) || records.length === 0) {
    return [];
  }

  const shards = [];
  for (let offset = 0, index = 0; offset < records.length; offset += size, index += 1) {
    const chunk = records.slice(offset, offset + size);
    shards.push({
      index,
      key: formatShardKey(index),
      count: chunk.length,
      records: chunk,
    });
  }

  return shards;
}

/**
 * Build a `manifest.json` payload describing all published shards.
 * @param {Array<{ index?: number, key?: string, count?: number, records?: Array<object> }>} [shards]
 * @param {object} [options]
 * @returns {{
 *   version: number,
 *   updatedAt: string,
 *   totalImages: number,
 *   shardSize: number,
 *   shards: Array<{ index: number, key: string, url: string, count: number }>,
 * }}
 */
export function buildManifest(shards = [], options = {}) {
  const version = Number.isFinite(options.version) ? options.version : 1;
  const updatedAt = options.updatedAt || new Date().toISOString();
  const shardSize =
    Number.isInteger(options.shardSize) && options.shardSize > 0
      ? options.shardSize
      : DEFAULT_SHARD_SIZE;
  const baseUrl = stripTrailingSlash(options.publicBaseUrl);

  const normalizedShards = shards.map((shard, idx) => {
    const index = Number.isInteger(shard.index) ? shard.index : idx;
    const key = shard.key || formatShardKey(index);
    const count = Number.isFinite(shard.count)
      ? shard.count
      : Array.isArray(shard.records)
        ? shard.records.length
        : 0;

    return {
      index,
      key,
      url: baseUrl ? `${baseUrl}/${key}` : key,
      count,
    };
  });

  const computedTotal = normalizedShards.reduce((sum, shard) => sum + shard.count, 0);
  const totalImages = Number.isFinite(options.totalImages) ? options.totalImages : computedTotal;

  return {
    version,
    updatedAt,
    totalImages,
    shardSize,
    shards: normalizedShards,
  };
}

/**
 * Create a local/GitHub/jsDelivr dataset storage manager writing WebP assets,
 * 500-record JSON shards, `manifest.json`, and `state/harvest-state.json` into `DATASET_OUT_DIR`.
 * @param {object} [config]
 * @param {string} [config.outDir]
 * @param {string} [config.publicBaseUrl]
 * @param {string} [config.githubDataRepo]
 * @param {string} [config.localStatePath]
 */
export function createDatasetStorage(config = {}) {
  const outDir = path.resolve(
    config.outDir ??
      config.DATASET_OUT_DIR ??
      process.env.DATASET_OUT_DIR ??
      DEFAULT_DATASET_DIR
  );
  const publicBaseUrl = resolvePublicBaseUrl(config);
  const localStatePath = config.localStatePath || DEFAULT_LOCAL_STATE_PATH;
  const datasetStatePath = path.join(outDir, DATASET_STATE_KEY);

  /**
   * Build asset keys and public jsDelivr/relative URLs for a card's thumb and full WebP assets.
   * @param {string} sourceId
   */
  function getCardUrls(sourceId) {
    const thumbKey = `cards/thumb/${sourceId}.webp`;
    const fullKey = `cards/full/${sourceId}.webp`;
    return {
      thumbKey,
      fullKey,
      thumbUrl: publicBaseUrl ? `${publicBaseUrl}/${thumbKey}` : thumbKey,
      fullUrl: publicBaseUrl ? `${publicBaseUrl}/${fullKey}` : fullKey,
    };
  }

  /**
   * Write thumb (400px) and full (1000px) WebP buffers into `DATASET_OUT_DIR`.
   * @param {string} sourceId
   * @param {{ thumb: Buffer, full: Buffer }} buffers
   */
  async function writeCardWebPs(sourceId, { thumb, full }) {
    if (!sourceId) {
      throw new Error('writeCardWebPs requires a non-empty sourceId.');
    }
    if (!Buffer.isBuffer(thumb) || !Buffer.isBuffer(full)) {
      throw new Error('writeCardWebPs requires Buffer values for both thumb and full.');
    }

    const { thumbKey, fullKey, thumbUrl, fullUrl } = getCardUrls(sourceId);
    const thumbPath = path.join(outDir, thumbKey);
    const fullPath = path.join(outDir, fullKey);

    await Promise.all([
      mkdir(path.dirname(thumbPath), { recursive: true }),
      mkdir(path.dirname(fullPath), { recursive: true }),
    ]);

    await Promise.all([writeFile(thumbPath, thumb), writeFile(fullPath, full)]);

    return { sourceId, thumbKey, fullKey, thumbUrl, fullUrl };
  }

  /**
   * Load `manifest.json` from `DATASET_OUT_DIR` if it exists.
   */
  async function loadExistingManifest() {
    return readJsonIfExists(path.join(outDir, MANIFEST_KEY));
  }

  /**
   * Load and concatenate all existing shard records referenced by `DATASET_OUT_DIR/manifest.json`.
   * @returns {Promise<Array<object>>}
   */
  async function loadExistingRecords() {
    const manifest = await loadExistingManifest();
    if (!manifest || !Array.isArray(manifest.shards) || manifest.shards.length === 0) {
      return [];
    }

    const shardResults = await Promise.all(
      manifest.shards.map(async (shard) => {
        const key = shard?.key || shard?.path;
        if (!key) {
          return [];
        }
        const payload = await readJsonIfExists(path.join(outDir, key));
        if (Array.isArray(payload)) {
          return payload;
        }
        if (payload && Array.isArray(payload.records)) {
          return payload.records;
        }
        return [];
      })
    );

    return shardResults.flat();
  }

  /**
   * Merge new records with existing dataset shards, write `shards/shard-XX.json`
   * (max 500 records/shard), and write `manifest.json` inside `DATASET_OUT_DIR`.
   * @param {Array<object>} [newRecords]
   * @param {object} [options]
   */
  async function publishCatalog(newRecords = [], options = {}) {
    const {
      mergeExisting = true,
      existingRecords,
      shardSize = DEFAULT_SHARD_SIZE,
      version = 1,
    } = options;

    const baseRecords = Array.isArray(existingRecords)
      ? existingRecords
      : mergeExisting
        ? await loadExistingRecords()
        : [];

    const mergedRecords = mergeRecords(baseRecords, newRecords);
    const orderedRecords =
      options.interleave === false ? mergedRecords : interleaveRecords(mergedRecords);
    const shards = buildShards(orderedRecords, shardSize);

    await Promise.all(
      shards.map((shard) =>
        writeJsonFile(path.join(outDir, shard.key), shard.records, false)
      )
    );

    // Remove stale higher-index shard files if shard count shrank after trimming.
    const shardsDir = path.join(outDir, 'shards');
    const activeKeys = new Set(shards.map((s) => path.basename(s.key)));
    const existingShardFiles = await readdir(shardsDir).catch(() => []);
    await Promise.all(
      existingShardFiles
        .filter((name) => /^shard-\d+\.json$/i.test(name) && !activeKeys.has(name))
        .map((name) => rm(path.join(shardsDir, name), { force: true }))
    );

    const manifest = buildManifest(shards, {
      version,
      shardSize,
      totalImages: orderedRecords.length,
      publicBaseUrl,
    });

    await writeJsonFile(path.join(outDir, MANIFEST_KEY), manifest, true);

    return {
      outDir,
      manifest,
      shards,
      totalRecords: orderedRecords.length,
    };
  }

  /**
   * Delete existing dataset artifacts (`state/harvest-state.json`, `shards/`, `cards/`,
   * `manifest.json`, and local `.cache/harvest-state.json`) so `--reset` starts cleanly.
   * @returns {Promise<void>}
   */
  async function resetDataset() {
    const targets = [
      datasetStatePath,
      path.join(outDir, 'shards'),
      path.join(outDir, 'cards'),
      path.join(outDir, MANIFEST_KEY),
      localStatePath,
    ];
    await Promise.all(targets.map((target) => rm(target, { recursive: true, force: true })));
  }

  /**
   * Synchronize `.cache/harvest-state.json` and `${DATASET_OUT_DIR}/state/harvest-state.json`.
   * @param {object} [localStateOverride]
   */
  async function syncState(localStateOverride) {
    const [localState, datasetState] = await Promise.all([
      localStateOverride
        ? Promise.resolve(normalizeState(localStateOverride))
        : loadLocalState(localStatePath),
      loadLocalState(datasetStatePath),
    ]);

    const merged = mergeStates(localState, datasetState);
    await Promise.all([
      saveLocalState(merged, localStatePath),
      saveLocalState(merged, datasetStatePath),
    ]);

    return merged;
  }

  /**
   * Flush accepted catalog shards, `manifest.json`, `.cache/harvest-state.json`,
   * and `${DATASET_OUT_DIR}/state/harvest-state.json` to disk as an incremental checkpoint.
   * @param {object} [options]
   * @param {Array<object>} [options.newRecords]
   * @param {object} [options.state]
   * @param {Array<object>} [options.existingRecords]
   * @param {boolean} [options.mergeExisting]
   * @param {number} [options.shardSize]
   * @param {number} [options.version]
   * @param {boolean} [options.interleave]
   */
  async function saveCheckpoint(options = {}) {
    const {
      newRecords = [],
      state,
      existingRecords,
      mergeExisting = true,
      shardSize = DEFAULT_SHARD_SIZE,
      version = 1,
      interleave = true,
    } = options;

    let published = null;
    if (Array.isArray(newRecords) && newRecords.length > 0) {
      published = await publishCatalog(newRecords, {
        existingRecords,
        mergeExisting,
        shardSize,
        version,
        interleave,
      });
    }

    if (state) {
      await Promise.all([
        saveLocalState(state, localStatePath),
        saveLocalState(state, datasetStatePath),
      ]);
    }

    return published;
  }

  return {
    outDir,
    publicBaseUrl,
    localStatePath,
    datasetStatePath,
    getCardUrls,
    writeCardWebPs,
    loadExistingManifest,
    loadExistingRecords,
    publishCatalog,
    saveCheckpoint,
    loadLocalState: (filePath = localStatePath) => loadLocalState(filePath),
    saveLocalState: (state, filePath = localStatePath) => saveLocalState(state, filePath),
    loadDatasetState: () => loadLocalState(datasetStatePath),
    saveDatasetState: (state) => saveLocalState(state, datasetStatePath),
    syncState,
    resetDataset,
    buildShards,
    buildManifest,
    mergeRecords,
    interleaveRecords,
  };
}
