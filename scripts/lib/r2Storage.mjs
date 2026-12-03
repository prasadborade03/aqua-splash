import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';

export const DEFAULT_SHARD_SIZE = 500;
export const CACHE_CONTROL_IMMUTABLE = 'public, max-age=31536000, immutable';
export const CACHE_CONTROL_JSON = 'public, max-age=300';
export const REMOTE_STATE_KEY = 'state/harvest-state.json';
export const MANIFEST_KEY = 'manifest.json';
export const DEFAULT_LOCAL_STATE_PATH = path.resolve('.cache', 'harvest-state.json');

/**
 * Remove trailing slashes from a base URL string.
 * @param {string | undefined | null} url
 * @returns {string}
 */
function stripTrailingSlash(url) {
  return String(url || '').trim().replace(/\/+$/, '');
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
 * Merge local and remote harvest states idempotently.
 * @param {object | null | undefined} localState
 * @param {object | null | undefined} remoteState
 * @returns {ReturnType<typeof createEmptyState>}
 */
export function mergeStates(localState, remoteState) {
  const local = normalizeState(localState);
  const remote = normalizeState(remoteState);

  const merged = normalizeState({
    version: Math.max(local.version, remote.version, 1),
    updatedAt: new Date().toISOString(),
    seenSourceIds: [...remote.seenSourceIds, ...local.seenSourceIds],
    dHashes: [...remote.dHashes, ...local.dHashes],
    records: {
      ...remote.records,
      ...local.records,
    },
  });

  return merged;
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
 * Load harvest state from a local JSON file, returning an empty state if absent.
 * @param {string} [filePath]
 * @returns {Promise<ReturnType<typeof createEmptyState>>}
 */
export async function loadLocalState(filePath = DEFAULT_LOCAL_STATE_PATH) {
  try {
    const raw = await readFile(filePath, 'utf8');
    return normalizeState(JSON.parse(raw));
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return createEmptyState();
    }
    throw error;
  }
}

/**
 * Save harvest state to a local JSON file, creating parent directories if needed.
 * @param {object} state
 * @param {string} [filePath]
 * @returns {Promise<ReturnType<typeof createEmptyState>>}
 */
export async function saveLocalState(state, filePath = DEFAULT_LOCAL_STATE_PATH) {
  const normalized = normalizeState({
    ...state,
    updatedAt: new Date().toISOString(),
  });

  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(normalized, null, 2)}\n`, 'utf8');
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
 * @param {number} [options.version]
 * @param {string} [options.updatedAt]
 * @param {number} [options.shardSize]
 * @param {number} [options.totalImages]
 * @param {string} [options.publicBaseUrl]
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
 * Read an AWS SDK v3 GetObject Body into a UTF-8 string.
 * @param {any} body
 * @returns {Promise<string>}
 */
async function readBodyAsString(body) {
  if (!body) {
    return '';
  }
  if (typeof body.transformToString === 'function') {
    return body.transformToString('utf8');
  }
  if (typeof body === 'string') {
    return body;
  }
  if (Buffer.isBuffer(body)) {
    return body.toString('utf8');
  }

  const chunks = [];
  for await (const chunk of body) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Determine if an S3 error represents a missing object (404 / NoSuchKey).
 * @param {any} error
 * @returns {boolean}
 */
function isNotFoundError(error) {
  return (
    error?.name === 'NoSuchKey' ||
    error?.Code === 'NoSuchKey' ||
    error?.name === 'NotFound' ||
    error?.$metadata?.httpStatusCode === 404
  );
}

/**
 * Create a Cloudflare R2 storage client wrapper for WebP assets, sharded JSON
 * catalog publishing, and incremental harvest state synchronization.
 * @param {object} [config]
 * @param {string} [config.R2_ACCOUNT_ID]
 * @param {string} [config.R2_ACCESS_KEY_ID]
 * @param {string} [config.R2_SECRET_ACCESS_KEY]
 * @param {string} [config.R2_BUCKET_NAME]
 * @param {string} [config.R2_PUBLIC_BASE_URL]
 * @param {string} [config.localStatePath]
 * @param {S3Client} [config.s3Client]
 */
export function createR2Storage(config = {}) {
  const accountId = String(
    config.R2_ACCOUNT_ID ?? config.accountId ?? process.env.R2_ACCOUNT_ID ?? ''
  ).trim();
  const accessKeyId = String(
    config.R2_ACCESS_KEY_ID ?? config.accessKeyId ?? process.env.R2_ACCESS_KEY_ID ?? ''
  ).trim();
  const secretAccessKey = String(
    config.R2_SECRET_ACCESS_KEY ?? config.secretAccessKey ?? process.env.R2_SECRET_ACCESS_KEY ?? ''
  ).trim();
  const bucketName = String(
    config.R2_BUCKET_NAME ?? config.bucketName ?? process.env.R2_BUCKET_NAME ?? 'aqua-splash-assets'
  ).trim();
  const publicBaseUrl = stripTrailingSlash(
    config.R2_PUBLIC_BASE_URL ?? config.publicBaseUrl ?? process.env.R2_PUBLIC_BASE_URL ?? ''
  );
  const localStatePath = config.localStatePath || DEFAULT_LOCAL_STATE_PATH;

  const endpoint = accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '';
  const hasCredentials = Boolean(accountId && accessKeyId && secretAccessKey && bucketName);

  const client =
    config.s3Client ||
    (hasCredentials
      ? new S3Client({
          region: 'auto',
          endpoint,
          credentials: {
            accessKeyId,
            secretAccessKey,
          },
        })
      : null);

  const isConfigured = Boolean(client && bucketName);

  function assertConfigured() {
    if (isConfigured) {
      return;
    }
    const missing = [];
    if (!accountId) missing.push('R2_ACCOUNT_ID');
    if (!accessKeyId) missing.push('R2_ACCESS_KEY_ID');
    if (!secretAccessKey) missing.push('R2_SECRET_ACCESS_KEY');
    if (!bucketName) missing.push('R2_BUCKET_NAME');
    throw new Error(
      `R2 storage is not configured. Missing: ${missing.join(', ') || 'S3 client credentials'}.`
    );
  }

  /**
   * Build R2 object keys and public URLs for a card's thumb and full WebP assets.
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
   * Upload thumb and full WebP buffers for a single card with immutable cache headers.
   * @param {string} sourceId
   * @param {{ thumb: Buffer, full: Buffer }} buffers
   */
  async function uploadCardWebPs(sourceId, { thumb, full }) {
    assertConfigured();
    if (!sourceId) {
      throw new Error('uploadCardWebPs requires a non-empty sourceId.');
    }
    if (!Buffer.isBuffer(thumb) || !Buffer.isBuffer(full)) {
      throw new Error('uploadCardWebPs requires Buffer values for both thumb and full.');
    }

    const { thumbKey, fullKey, thumbUrl, fullUrl } = getCardUrls(sourceId);

    await Promise.all([
      client.send(
        new PutObjectCommand({
          Bucket: bucketName,
          Key: thumbKey,
          Body: thumb,
          ContentType: 'image/webp',
          CacheControl: CACHE_CONTROL_IMMUTABLE,
        })
      ),
      client.send(
        new PutObjectCommand({
          Bucket: bucketName,
          Key: fullKey,
          Body: full,
          ContentType: 'image/webp',
          CacheControl: CACHE_CONTROL_IMMUTABLE,
        })
      ),
    ]);

    return { sourceId, thumbKey, fullKey, thumbUrl, fullUrl };
  }

  /**
   * Upload a JSON payload to R2 with configurable CacheControl (default 300s).
   * @param {string} key
   * @param {any} data
   * @param {{ cacheControl?: string, pretty?: boolean }} [options]
   */
  async function uploadJson(key, data, options = {}) {
    assertConfigured();
    const { cacheControl = CACHE_CONTROL_JSON, pretty = false } = options;
    const body = pretty ? `${JSON.stringify(data, null, 2)}\n` : JSON.stringify(data);

    await client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: Buffer.from(body, 'utf8'),
        ContentType: 'application/json',
        CacheControl: cacheControl,
      })
    );

    return {
      key,
      url: publicBaseUrl ? `${publicBaseUrl}/${key}` : key,
      bytes: Buffer.byteLength(body, 'utf8'),
    };
  }

  /**
   * Fetch and parse a JSON object from R2, returning `null` if the key does not exist.
   * @param {string} key
   * @returns {Promise<any | null>}
   */
  async function getJson(key) {
    assertConfigured();
    try {
      const response = await client.send(
        new GetObjectCommand({
          Bucket: bucketName,
          Key: key,
        })
      );
      const text = await readBodyAsString(response.Body);
      return text ? JSON.parse(text) : null;
    } catch (error) {
      if (isNotFoundError(error)) {
        return null;
      }
      throw error;
    }
  }

  /**
   * Load `manifest.json` from R2 if it exists.
   */
  async function loadRemoteManifest() {
    return getJson(MANIFEST_KEY);
  }

  /**
   * Load and concatenate all existing shard records referenced by R2 `manifest.json`.
   * @returns {Promise<Array<object>>}
   */
  async function loadExistingRecords() {
    const manifest = await loadRemoteManifest();
    if (!manifest || !Array.isArray(manifest.shards) || manifest.shards.length === 0) {
      return [];
    }

    const shardResults = await Promise.all(
      manifest.shards.map(async (shard) => {
        const key = shard?.key || shard?.path;
        if (!key) {
          return [];
        }
        const payload = await getJson(key);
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
   * Merge new records with existing R2 shards (unless `mergeExisting: false`),
   * upload `shards/shard-XX.json` (max 500 records/shard), and upload `manifest.json`.
   * @param {Array<object>} newRecords
   * @param {object} [options]
   * @param {boolean} [options.mergeExisting]
   * @param {Array<object>} [options.existingRecords]
   * @param {number} [options.shardSize]
   * @param {number} [options.version]
   */
  async function publishCatalog(newRecords = [], options = {}) {
    assertConfigured();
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
    const shards = buildShards(mergedRecords, shardSize);

    await Promise.all(
      shards.map((shard) =>
        uploadJson(shard.key, shard.records, {
          cacheControl: CACHE_CONTROL_JSON,
          pretty: false,
        })
      )
    );

    const manifest = buildManifest(shards, {
      version,
      shardSize,
      totalImages: mergedRecords.length,
      publicBaseUrl,
    });

    await uploadJson(MANIFEST_KEY, manifest, {
      cacheControl: CACHE_CONTROL_JSON,
      pretty: true,
    });

    return {
      manifest,
      shards,
      totalRecords: mergedRecords.length,
    };
  }

  /**
   * Load remote `state/harvest-state.json` from R2 (returns empty state if missing).
   */
  async function loadRemoteState() {
    const remote = await getJson(REMOTE_STATE_KEY);
    return normalizeState(remote);
  }

  /**
   * Save state to R2 at `state/harvest-state.json`.
   * @param {object} state
   */
  async function saveRemoteState(state) {
    const normalized = normalizeState({
      ...state,
      updatedAt: new Date().toISOString(),
    });
    await uploadJson(REMOTE_STATE_KEY, normalized, {
      cacheControl: CACHE_CONTROL_JSON,
      pretty: true,
    });
    return normalized;
  }

  /**
   * Synchronize local `.cache/harvest-state.json` and remote R2 `state/harvest-state.json`.
   * @param {object} [localStateOverride]
   */
  async function syncState(localStateOverride) {
    assertConfigured();
    const [localState, remoteState] = await Promise.all([
      localStateOverride ? Promise.resolve(normalizeState(localStateOverride)) : loadLocalState(localStatePath),
      loadRemoteState(),
    ]);

    const merged = mergeStates(localState, remoteState);
    await Promise.all([
      saveLocalState(merged, localStatePath),
      saveRemoteState(merged),
    ]);

    return merged;
  }

  return {
    client,
    endpoint,
    region: 'auto',
    bucketName,
    publicBaseUrl,
    localStatePath,
    isConfigured,
    getCardUrls,
    uploadCardWebPs,
    uploadJson,
    getJson,
    loadRemoteManifest,
    loadExistingRecords,
    publishCatalog,
    loadLocalState: (filePath = localStatePath) => loadLocalState(filePath),
    saveLocalState: (state, filePath = localStatePath) => saveLocalState(state, filePath),
    loadRemoteState,
    saveRemoteState,
    syncState,
    buildShards,
    buildManifest,
    mergeRecords,
  };
}
