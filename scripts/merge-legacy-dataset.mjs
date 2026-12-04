import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import { access, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { isDuplicateHash } from './lib/colorFilter.mjs';
import {
  createDatasetStorage,
  interleaveRecords,
  normalizeState,
} from './lib/datasetStorage.mjs';

const LEGACY_COMMIT = '5ba2c42';
const LEGACY_DEFAULT_CATEGORY = 'ocean-waterscapes';
const LEGACY_DEFAULT_COLOR_MODE = 'harmony';
const GIT_MAX_BUFFER_BYTES = 64 * 1024 * 1024;

/**
 * Check whether a file exists on disk.
 * @param {string} filePath
 * @returns {Promise<boolean>}
 */
async function fileExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Read a UTF-8 file from a specific git commit in the dataset repository.
 * @param {string} repoDir
 * @param {string} spec
 * @returns {string | null}
 */
function gitShowText(repoDir, spec) {
  try {
    return execFileSync('git', ['-C', repoDir, 'show', spec], {
      encoding: 'utf8',
      maxBuffer: GIT_MAX_BUFFER_BYTES,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch {
    return null;
  }
}

/**
 * Read a binary blob from a specific git commit in the dataset repository.
 * @param {string} repoDir
 * @param {string} spec
 * @returns {Buffer | null}
 */
function gitShowBuffer(repoDir, spec) {
  try {
    return execFileSync('git', ['-C', repoDir, 'show', spec], {
      maxBuffer: GIT_MAX_BUFFER_BYTES,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch {
    return null;
  }
}

/**
 * Load legacy catalog records from commit `5ba2c42` (`state/harvest-state.json`
 * first, falling back to `shards/shard-00.json`).
 * @param {string} repoDir
 * @returns {{ records: Array<object>, sourceSpec: string }}
 */
function loadLegacyRecords(repoDir) {
  const stateSpec = `${LEGACY_COMMIT}:state/harvest-state.json`;
  const rawState = gitShowText(repoDir, stateSpec);
  if (rawState) {
    const parsed = JSON.parse(rawState);
    const records = Object.values(parsed?.records || {}).filter(
      (item) => item && typeof item === 'object'
    );
    if (records.length > 0) {
      return { records, sourceSpec: stateSpec };
    }
  }

  const shardSpec = `${LEGACY_COMMIT}:shards/shard-00.json`;
  const rawShard = gitShowText(repoDir, shardSpec);
  if (rawShard) {
    const parsed = JSON.parse(rawShard);
    const records = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.records)
        ? parsed.records
        : [];
    if (records.length > 0) {
      return { records, sourceSpec: shardSpec };
    }
  }

  throw new Error(
    `Unable to read legacy records from ${LEGACY_COMMIT} in ${repoDir}.`
  );
}

/**
 * Extract relative `cards/(thumb|full)/<file>` paths referenced by a legacy record.
 * @param {object} record
 * @returns {string[]}
 */
function extractLegacyCardAssetPaths(record) {
  const assetPaths = new Set();
  for (const field of ['thumbUrl', 'fullUrl']) {
    const value = String(record?.[field] || '').trim();
    const match = value.match(/(?:^|\/)(cards\/(?:thumb|full)\/[^/?#]+\.webp)$/i);
    if (match) {
      assetPaths.add(match[1]);
    }
  }
  return [...assetPaths];
}

/**
 * Extract missing legacy WebP blobs from commit `5ba2c42` into `dataset-dist/`.
 * @param {string} outDir
 * @param {object} record
 * @returns {Promise<number>}
 */
async function ensureLegacyCardAssets(outDir, record) {
  const assetPaths = extractLegacyCardAssetPaths(record);
  let extractedCount = 0;

  for (const relPath of assetPaths) {
    const targetPath = path.join(outDir, relPath);
    if (await fileExists(targetPath)) {
      continue;
    }

    const blob = gitShowBuffer(outDir, `${LEGACY_COMMIT}:${relPath}`);
    if (!blob || blob.length === 0) {
      console.warn(
        `[merge-legacy] Missing legacy blob ${LEGACY_COMMIT}:${relPath} for ${record.id}`
      );
      continue;
    }

    await mkdir(path.dirname(targetPath), { recursive: true });
    await writeFile(targetPath, blob);
    extractedCount += 1;
  }

  return extractedCount;
}

/**
 * Merge legacy v1 records from commit `5ba2c42` into current `dataset-dist`,
 * preserving all existing v2 records, deduplicating by `id` and `thumbUrl`,
 * extracting missing WebP assets, and rebuilding interleaved shards + manifest.
 */
async function main() {
  const dataset = createDatasetStorage();
  const outDir = dataset.outDir;

  const [rawDatasetState, existingShardRecords, blocklist] = await Promise.all([
    dataset.loadDatasetState(),
    dataset.loadExistingRecords(),
    dataset.loadBlocklist(),
  ]);
  const blockedIds = new Set(blocklist.blockedIds);
  const blockedHashes = blocklist.blockedHashes;

  // Preserve all current state records and reconcile any record only in shards.
  const currentState = normalizeState(rawDatasetState);
  for (const shardRecord of existingShardRecords) {
    const id = String(shardRecord?.id || shardRecord?.sourceId || '').trim();
    if (!id || currentState.records[id]) {
      continue;
    }
    currentState.records[id] = shardRecord;
  }

  const normalizedCurrent = normalizeState(currentState);
  const existingRecords = Object.values(normalizedCurrent.records);

  const seenIds = new Set(normalizedCurrent.seenSourceIds);
  const seenThumbUrls = new Set();
  for (const record of existingRecords) {
    const id = String(record?.id || record?.sourceId || '').trim();
    if (id) seenIds.add(id);
    const thumb = String(record?.thumbUrl || '').trim();
    if (thumb) seenThumbUrls.add(thumb);
  }

  const { records: legacyRecords, sourceSpec } = loadLegacyRecords(outDir);

  let mergedCount = 0;
  let duplicateSkipped = 0;
  let extractedBlobs = 0;

  const mergedRecordsMap = { ...normalizedCurrent.records };
  const mergedSeenIds = new Set(normalizedCurrent.seenSourceIds);
  const mergedHashes = new Set(normalizedCurrent.dHashes);

  for (const rawLegacy of legacyRecords) {
    const id = String(rawLegacy?.id || rawLegacy?.sourceId || '').trim();
    if (!id) {
      duplicateSkipped += 1;
      continue;
    }

    const thumbUrl = String(rawLegacy?.thumbUrl || '').trim();
    const legacyHash = String(rawLegacy?.dHash || '').trim().toLowerCase();
    const isHashBlocked =
      Boolean(legacyHash) &&
      blockedHashes.some((blockedHash) => isDuplicateHash(legacyHash, blockedHash));

    if (
      blockedIds.has(id) ||
      isHashBlocked ||
      seenIds.has(id) ||
      (thumbUrl && seenThumbUrls.has(thumbUrl))
    ) {
      duplicateSkipped += 1;
      continue;
    }

    seenIds.add(id);
    if (thumbUrl) {
      seenThumbUrls.add(thumbUrl);
    }

    extractedBlobs += await ensureLegacyCardAssets(outDir, rawLegacy);

    const category =
      String(rawLegacy.category || '').trim() || LEGACY_DEFAULT_CATEGORY;
    const colorMode =
      String(rawLegacy.colorMode || '').trim() || LEGACY_DEFAULT_COLOR_MODE;

    const normalizedLegacy = {
      ...rawLegacy,
      id,
      sourceId: String(rawLegacy.sourceId || id).trim() || id,
      category,
      colorMode,
    };

    mergedRecordsMap[id] = normalizedLegacy;
    mergedSeenIds.add(id);
    if (normalizedLegacy.dHash) {
      mergedHashes.add(String(normalizedLegacy.dHash).trim().toLowerCase());
    }
    mergedCount += 1;
  }

  const combinedState = normalizeState({
    ...normalizedCurrent,
    updatedAt: new Date().toISOString(),
    seenSourceIds: [...mergedSeenIds],
    dHashes: [...mergedHashes],
    records: mergedRecordsMap,
  });

  await Promise.all([
    dataset.saveDatasetState(combinedState),
    dataset.saveLocalState(combinedState),
  ]);

  const allRecords = Object.values(combinedState.records);
  const orderedRecords = interleaveRecords(allRecords);
  const published = await dataset.publishCatalog(orderedRecords, {
    existingRecords: [],
    mergeExisting: false,
    interleave: false,
  });

  console.log('');
  console.log('=== Aqua Splash Legacy Merge Summary ===');
  console.log(`Legacy source:         ${sourceSpec}`);
  console.log(`Existing v2 records:   ${existingRecords.length}`);
  console.log(`Legacy records read:   ${legacyRecords.length}`);
  console.log(`Duplicates skipped:    ${duplicateSkipped}`);
  console.log(`Legacy records merged: ${mergedCount}`);
  console.log(`WebP blobs extracted:  ${extractedBlobs}`);
  console.log(`Total catalog records: ${published.totalRecords}`);
  console.log(
    `Shards generated:      ${published.shards.map((s) => `${s.key} (${s.count})`).join(', ')}`
  );
}

main().catch((error) => {
  console.error(`[merge-legacy] Fatal error: ${error.stack || error.message}`);
  process.exitCode = 1;
});
