import 'dotenv/config';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  analyzeImagePalette,
  computeDHash,
  isDuplicateHash,
} from './lib/colorFilter.mjs';
import { transcodeToWebP } from './lib/transcoder.mjs';
import {
  CATEGORY_QUERIES,
  DEFAULT_DOWNLOAD_TIMEOUT_MS,
  DEFAULT_PREVIEW_TIMEOUT_MS,
  DEFAULT_SOURCES,
  SOURCE_CONFIGS,
  downloadImageBuffer,
  fetchSourcePage,
  getQueriesForSource,
  isBlockedImageHost,
  isBlockedWaterCandidate,
} from './lib/sources.mjs';
import {
  addStateEntry,
  buildManifest,
  buildShards,
  createDatasetStorage,
  createEmptyState,
  interleaveRecords,
  loadLocalState,
} from './lib/datasetStorage.mjs';

const DEFAULT_TARGET = 1000;
const DEFAULT_BATCH_TIMEOUT_SEC = 300;
const DEFAULT_MAX_MINUTES = 15;
const DRY_RUN_DIR = path.resolve('.cache', 'dry-run');
const CHECKPOINT_INTERVAL = 25;
const MAX_PAGES_PER_QUERY = 5;
const SOURCE_BATCH_CAP_RATIO = 0.35;
const BATCH_CONCURRENCY = 6;
const NUM_CATEGORIES = Object.keys(CATEGORY_QUERIES).length || 64;

const SOURCE_LICENSES = Object.freeze({
  openverse: 'Openverse / CC',
  wikimedia: 'Wikimedia Commons',
  met: 'The Metropolitan Museum of Art (CC0)',
  nasa: 'NASA Public Domain',
  unsplash: 'Unsplash License',
  pexels: 'Pexels License',
  pixabay: 'Pixabay License',
});

/**
 * Print CLI usage and options.
 */
function printHelp() {
  console.log(`Aqua Splash Asset Harvester

Usage:
  node scripts/harvest-aqua.mjs [options]

Options:
  -h, --help                 Show this help message and exit
  --dry-run                  Save preview WebPs, manifest.json, and index.html to .cache/dry-run/
  --reset                    Delete old state, shards, cards, and manifest (or .cache/dry-run) before harvesting
  --clear-blocklist          Also delete state/blocked-ids.json when resetting or starting harvest
  --fill-missing             Keep up to maxPerClass per taxonomy class and harvest missing slots first
  --audit                    Print concise class distribution summary and source breakdown, then exit
  --limit=N                  Maximum number of source candidates to inspect (default: unlimited)
  --target=N                 Target total images (default: ${DEFAULT_TARGET})
  --per-class=N              Max images allowed per class (default: clamp(ceil(target/${NUM_CATEGORIES}), 5, 6))
  --batch-timeout=N          Max seconds per source batch (default: ${DEFAULT_BATCH_TIMEOUT_SEC})
  --max-minutes=N            Max minutes for the entire harvest run (default: ${DEFAULT_MAX_MINUTES})
  --sources=LIST             Comma-separated sources: openverse,wikimedia,met,nasa,unsplash (default: ${DEFAULT_SOURCES.join(',')})
  --out-dir=PATH             Override output dataset directory (default: DATASET_OUT_DIR or ./dataset-dist)
  --sync-only                Sync local .cache/harvest-state.json with dataset state/harvest-state.json and exit

Examples:
  npm run harvest:dry
  npm run audit:dataset
  node scripts/harvest-aqua.mjs --dry-run --reset --limit=64 --sources=openverse,wikimedia,met,nasa
  npm run harvest -- --target=640 --fill-missing --sources=openverse,wikimedia,met,nasa,unsplash
  npm run harvest:sync-state
`);
}

/**
 * Parse a non-negative integer CLI option value.
 * @param {string} flag
 * @param {string} rawValue
 * @param {number} minValue
 * @returns {number}
 */
function parseIntegerFlag(flag, rawValue, minValue = 1) {
  if (rawValue === undefined || rawValue === '') {
    throw new Error(`Missing value for ${flag}.`);
  }
  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed) || parsed < minValue) {
    throw new Error(`Invalid value "${rawValue}" for ${flag}. Expected an integer >= ${minValue}.`);
  }
  return parsed;
}

/**
 * Parse a finite numeric CLI option value.
 * @param {string} flag
 * @param {string} rawValue
 * @param {number} minValue
 * @returns {number}
 */
function parseNumberFlag(flag, rawValue, minValue = 0) {
  if (rawValue === undefined || rawValue === '') {
    throw new Error(`Missing value for ${flag}.`);
  }
  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed) || parsed < minValue) {
    throw new Error(`Invalid value "${rawValue}" for ${flag}. Expected a number >= ${minValue}.`);
  }
  return parsed;
}

/**
 * Parse CLI arguments into normalized options.
 * @param {string[]} argv
 * @returns {{
 *   help: boolean,
 *   dryRun: boolean,
 *   reset: boolean,
 *   syncOnly: boolean,
 *   limit: number,
 *   target: number,
 *   batchTimeout: number,
 *   maxMinutes: number,
 *   sources: string[],
 *   outDir: string | undefined,
 * }}
 */
export function parseArgs(argv = process.argv.slice(2)) {
  const options = {
    help: false,
    dryRun: false,
    reset: false,
    clearBlocklist: false,
    fillMissing: false,
    audit: false,
    syncOnly: false,
    limit: Infinity,
    target: DEFAULT_TARGET,
    targetProvided: false,
    perClass: null,
    batchTimeout: DEFAULT_BATCH_TIMEOUT_SEC,
    maxMinutes: DEFAULT_MAX_MINUTES,
    sources: [...DEFAULT_SOURCES],
    outDir: undefined,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === '--help' || arg === '-h') {
      options.help = true;
      continue;
    }
    if (arg === '--dry-run') {
      options.dryRun = true;
      continue;
    }
    if (arg === '--reset') {
      options.reset = true;
      continue;
    }
    if (arg === '--clear-blocklist') {
      options.clearBlocklist = true;
      continue;
    }
    if (arg === '--fill-missing') {
      options.fillMissing = true;
      continue;
    }
    if (arg === '--audit') {
      options.audit = true;
      continue;
    }
    if (arg === '--sync-only') {
      options.syncOnly = true;
      continue;
    }

    if (arg === '--limit' || arg.startsWith('--limit=')) {
      const value = arg.includes('=') ? arg.slice('--limit='.length) : argv[++i];
      options.limit = parseIntegerFlag('--limit', value, 0);
      continue;
    }

    if (arg === '--target' || arg.startsWith('--target=')) {
      const value = arg.includes('=') ? arg.slice('--target='.length) : argv[++i];
      options.target = parseIntegerFlag('--target', value, 1);
      options.targetProvided = true;
      continue;
    }

    if (arg === '--per-class' || arg.startsWith('--per-class=')) {
      const value = arg.includes('=') ? arg.slice('--per-class='.length) : argv[++i];
      options.perClass = parseIntegerFlag('--per-class', value, 1);
      continue;
    }

    if (arg === '--batch-timeout' || arg.startsWith('--batch-timeout=')) {
      const value = arg.includes('=') ? arg.slice('--batch-timeout='.length) : argv[++i];
      options.batchTimeout = parseNumberFlag('--batch-timeout', value, 0);
      continue;
    }

    if (arg === '--max-minutes' || arg.startsWith('--max-minutes=')) {
      const value = arg.includes('=') ? arg.slice('--max-minutes='.length) : argv[++i];
      options.maxMinutes = parseNumberFlag('--max-minutes', value, 0);
      continue;
    }

    if (arg === '--out-dir' || arg.startsWith('--out-dir=')) {
      const value = arg.includes('=') ? arg.slice('--out-dir='.length) : argv[++i];
      if (!value) {
        throw new Error('Missing value for --out-dir.');
      }
      options.outDir = value;
      continue;
    }

    if (arg === '--sources' || arg.startsWith('--sources=')) {
      const value = arg.includes('=') ? arg.slice('--sources='.length) : argv[++i];
      if (!value) {
        throw new Error('Missing value for --sources.');
      }
      const list = value
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean);
      if (list.length === 0) {
        throw new Error('At least one source must be provided to --sources.');
      }
      options.sources = [...new Set(list)];
      continue;
    }

    throw new Error(`Unknown option: ${arg}`);
  }

  return options;
}

/**
 * Escape HTML special characters for safe rendering in preview HTML.
 * @param {string | number | null | undefined} value
 * @returns {string}
 */
function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Format byte count as megabytes with two decimal places.
 * @param {number} bytes
 * @returns {string}
 */
function formatMegabytes(bytes) {
  return (Math.max(0, bytes) / (1024 * 1024)).toFixed(2);
}

/**
 * Pause execution for a given number of milliseconds.
 * @param {number} ms
 * @returns {Promise<void>}
 */
function sleep(ms) {
  if (!Number.isFinite(ms) || ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Return a Fisher-Yates shuffled shallow copy of an array.
 * @template T
 * @param {T[]} items
 * @returns {T[]}
 */
function shuffleArray(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Build a catalog record compatible with jsDelivr/GitHub sharded publishing,
 * Unsplash CDN hotlinking, and ImageCatalogService.
 * @param {object} params
 * @returns {object}
 */
function buildCatalogRecord({
  candidate,
  category,
  palette,
  dHash,
  width,
  height,
  thumbWidth,
  thumbHeight,
  thumbBytes,
  fullBytes,
  thumbUrl,
  fullUrl,
  paletteIndex,
  hotlink,
}) {
  return {
    id: candidate.sourceId,
    sourceId: candidate.sourceId,
    title: candidate.title,
    photographer: candidate.author,
    author: candidate.author,
    category: category || 'general',
    colorMode: palette.mode || 'harmony',
    paletteIndex: paletteIndex % 14,
    hueHex: palette.dominantHex,
    dominantHex: palette.dominantHex,
    matchScore: Number(palette.matchScore.toFixed(4)),
    avgLightness: Number(palette.avgLightness.toFixed(2)),
    lumaStdDev: Number(palette.lumaStdDev.toFixed(2)),
    dHash,
    license: SOURCE_LICENSES[candidate.source] || 'Curated Aqua Archive',
    source: candidate.source,
    sourceUrl: candidate.sourceUrl,
    hotlink: Boolean(hotlink),
    width,
    height,
    thumbWidth,
    thumbHeight,
    thumbBytes,
    fullBytes,
    thumbUrl,
    fullUrl,
  };
}

/**
 * Generate the HTML preview page for `--dry-run` visual color inspection.
 * @param {object} params
 * @returns {string}
 */
function renderDryRunHtml({ records, stats, sources, missingSources }) {
  const cardsHtml =
    records.length > 0
      ? records
          .map((item) => {
            const matchPct = `${(Number(item.matchScore || 0) * 100).toFixed(1)}%`;
            const lightness = Number(item.avgLightness || 0).toFixed(1);
            const categoryLabel = item.category || 'general';
            const colorModeLabel = item.colorMode || 'harmony';
            const modeClass = colorModeLabel === 'color-pop' ? 'badge-mode-pop' : 'badge-mode-harmony';
            const storageNote = item.hotlink
              ? 'Unsplash hotlink (0 B)'
              : `thumb ${((item.thumbBytes || 0) / 1024).toFixed(1)} KB · full ${((item.fullBytes || 0) / 1024).toFixed(1)} KB`;

            return `<article class="card">
      <a class="thumb-link" href="${escapeHtml(item.fullUrl)}" target="_blank" rel="noreferrer">
        <img src="${escapeHtml(item.thumbUrl)}" alt="${escapeHtml(item.title)}" loading="lazy" />
      </a>
      <div class="card-body">
        <div class="swatch-row">
          <span class="swatch" style="background:${escapeHtml(item.dominantHex)}"></span>
          <code>${escapeHtml(item.dominantHex)}</code>
          <span class="badge badge-source">${escapeHtml(item.source)}</span>
        </div>
        <div class="badge-row">
          <span class="badge badge-category">${escapeHtml(categoryLabel)}</span>
          <span class="badge ${modeClass}">${escapeHtml(colorModeLabel)}</span>
        </div>
        <h2>${escapeHtml(item.title)}</h2>
        <p class="meta">By ${escapeHtml(item.photographer)} &middot; Match ${matchPct} &middot; L* ${lightness}</p>
        <p class="meta">${item.width}&times;${item.height}px &middot; ${escapeHtml(storageNote)}</p>
      </div>
    </article>`;
          })
          .join('\n    ')
      : `<div class="empty-state">
      <h2>No images previewed in this dry run</h2>
      <p>${
        missingSources.length === sources.length
          ? 'No configured sources are available. Check UNSPLASH_ACCESS_KEY or use keyless openverse/wikimedia sources.'
          : 'No candidate images met the Pantone 14-4812 Aqua Splash color and anti-clipart filter criteria.'
      }</p>
    </div>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Aqua Splash Dry-Run Preview</title>
  <style>
    :root {
      color-scheme: light;
      --aqua-primary: #85CED1;
      --aqua-alt: #83CFD2;
      --bg: #f3fafb;
      --surface: #ffffff;
      --ink: #123136;
      --muted: #527378;
      --border: #d4ecee;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: var(--bg);
      color: var(--ink);
    }
    header {
      max-width: 1280px;
      margin: 0 auto 24px;
      padding: 20px 24px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
    }
    .title-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    h1 { margin: 0; font-size: 1.5rem; }
    .targets { display: flex; gap: 12px; align-items: center; font-size: 0.9rem; }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 6px 10px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: #f9fdfe;
    }
    .swatch {
      width: 16px;
      height: 16px;
      border-radius: 4px;
      border: 1px solid rgba(0, 0, 0, 0.14);
      display: inline-block;
    }
    .stats {
      margin-top: 16px;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 12px;
    }
    .stat {
      padding: 10px 12px;
      border-radius: 10px;
      background: #f6fbfc;
      border: 1px solid var(--border);
    }
    .stat strong { display: block; font-size: 1.25rem; }
    .stat span { font-size: 0.8rem; color: var(--muted); }
    .grid {
      max-width: 1280px;
      margin: 0 auto;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
      gap: 16px;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .thumb-link {
      display: block;
      aspect-ratio: 4 / 3;
      background: #e7f4f5;
      overflow: hidden;
    }
    .thumb-link img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .card-body { padding: 12px 14px; }
    .swatch-row {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 6px;
    }
    .badge-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      margin-bottom: 8px;
    }
    .badge {
      font-size: 0.72rem;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 999px;
      background: #e4f6f7;
      color: #165960;
    }
    .badge-source {
      margin-left: auto;
      text-transform: uppercase;
    }
    .badge-category {
      background: #eef4f5;
      color: #2c4a50;
    }
    .badge-mode-harmony {
      background: #d7f3f5;
      color: #0e5960;
    }
    .badge-mode-pop {
      background: #123136;
      color: #85CED1;
    }
    .card-body h2 {
      margin: 0 0 6px;
      font-size: 0.95rem;
      line-height: 1.3;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .meta {
      margin: 2px 0;
      font-size: 0.8rem;
      color: var(--muted);
    }
    .empty-state {
      grid-column: 1 / -1;
      padding: 40px 24px;
      text-align: center;
      background: var(--surface);
      border: 1px dashed var(--border);
      border-radius: 16px;
      color: var(--muted);
    }
  </style>
</head>
<body>
  <header>
    <div class="title-row">
      <h1>Aqua Splash Dry-Run Inspection</h1>
      <div class="targets">
        <span class="pill"><span class="swatch" style="background:#85CED1"></span>Pantone 14-4812 #85CED1</span>
        <span class="pill"><span class="swatch" style="background:#83CFD2"></span>Alt #83CFD2</span>
      </div>
    </div>
    <div class="stats">
      <div class="stat"><strong>${stats.fetched}</strong><span>Candidates Fetched</span></div>
      <div class="stat"><strong>${stats.saved}</strong><span>Accepted &amp; Saved</span></div>
      <div class="stat"><strong>${stats.colorRejected}</strong><span>Color/Clipart Rejected</span></div>
      <div class="stat"><strong>${stats.duplicateRejected}</strong><span>Duplicate Rejected</span></div>
      <div class="stat"><strong>${formatMegabytes(stats.totalBytes)} MB</strong><span>Local WebP Storage</span></div>
    </div>
  </header>
  <main class="grid">
    ${cardsHtml}
  </main>
</body>
</html>
`;
}

/**
 * Write dry-run WebP shards, manifest.json, and preview index.html into `.cache/dry-run/`.
 * @param {object} params
 */
async function writeDryRunOutputs({ records, stats, sources, missingSources }) {
  const thumbDir = path.join(DRY_RUN_DIR, 'cards', 'thumb');
  const fullDir = path.join(DRY_RUN_DIR, 'cards', 'full');
  const shardsDir = path.join(DRY_RUN_DIR, 'shards');

  await Promise.all([
    mkdir(thumbDir, { recursive: true }),
    mkdir(fullDir, { recursive: true }),
    mkdir(shardsDir, { recursive: true }),
  ]);

  const orderedRecords = interleaveRecords(records);
  const shards = buildShards(orderedRecords);
  await Promise.all(
    shards.map((shard) =>
      writeFile(
        path.join(DRY_RUN_DIR, shard.key),
        `${JSON.stringify(shard.records, null, 2)}\n`,
        'utf8',
      ),
    ),
  );

  const manifest = {
    ...buildManifest(shards, { totalImages: orderedRecords.length }),
    mode: 'dry-run',
    stats: {
      fetched: stats.fetched,
      colorRejected: stats.colorRejected,
      duplicateRejected: stats.duplicateRejected,
      downloadErrors: stats.downloadErrors,
      hotlinked: stats.hotlinked,
      transcoded: stats.transcoded,
      saved: stats.saved,
      estimatedStorageMb: Number(formatMegabytes(stats.totalBytes)),
    },
    items: orderedRecords,
  };

  await writeFile(
    path.join(DRY_RUN_DIR, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8',
  );

  const html = renderDryRunHtml({ records: orderedRecords, stats, sources, missingSources });
  await writeFile(path.join(DRY_RUN_DIR, 'index.html'), html, 'utf8');
}

/**
 * Log standardized harvest progress and final summary metrics.
 * @param {object} stats
 * @param {boolean} dryRun
 */
function logSummary(stats, dryRun) {
  const actionLabel = dryRun ? 'Dry-run saved' : 'Dataset saved';
  const estMb = formatMegabytes(stats.totalBytes);

  console.log('');
  console.log('=== Aqua Splash Harvest Summary ===');
  console.log(`Fetched candidates:    ${stats.fetched}`);
  console.log(`Color/clipart rejected:${stats.colorRejected}`);
  console.log(`Duplicate-rejected:    ${stats.duplicateRejected}`);
  if (stats.downloadErrors > 0) {
    console.log(`Download/decode errors:${stats.downloadErrors}`);
  }
  console.log(`Hotlinked (0 B):       ${stats.hotlinked}`);
  console.log(`Transcoded (WebP):     ${stats.transcoded}`);
  console.log(`${actionLabel}:${' '.repeat(Math.max(1, 23 - actionLabel.length))}${stats.saved}`);
  console.log(`Dataset WebP storage:  ${estMb} MB`);
}

/**
 * Find which requested sources lack an API key in environment variables.
 * @param {string[]} sources
 * @returns {{ configured: string[], missing: string[] }}
 */
function inspectSourceCredentials(sources) {
  const configured = [];
  const missing = [];

  for (const name of sources) {
    const config = SOURCE_CONFIGS[name];
    if (!config) {
      continue;
    }
    if (!config.envKey) {
      configured.push(name);
      continue;
    }
    const value = process.env[config.envKey]?.trim();
    if (value) {
      configured.push(name);
    } else {
      missing.push(config.envKey);
    }
  }

  return { configured, missing };
}

/**
 * Run `--audit` mode to inspect concise class balance, min/max/avg distribution, and source breakdown.
 * @param {ReturnType<typeof createDatasetStorage>} dataset
 */
export async function runAudit(dataset) {
  let records = await dataset.loadExistingRecords();
  if (records.length === 0) {
    const [datasetState, localState] = await Promise.all([
      dataset.loadDatasetState(),
      loadLocalState(),
    ]);
    const mergedRecords = {
      ...(localState?.records || {}),
      ...(datasetState?.records || {}),
    };
    records = Object.values(mergedRecords);
  }

  const knownCategories = Object.keys(CATEGORY_QUERIES);
  const categoryCounts = new Map(knownCategories.map((cat) => [cat, 0]));
  const categorySources = new Map(knownCategories.map((cat) => [cat, new Map()]));
  const extraCategories = new Map();
  const extraSources = new Map();
  const sourceTotals = new Map();

  for (const record of records) {
    const cat = String(record?.category || 'uncategorized').trim() || 'uncategorized';
    const src = String(record?.source || 'unknown').trim().toLowerCase() || 'unknown';
    sourceTotals.set(src, (sourceTotals.get(src) || 0) + 1);

    if (categoryCounts.has(cat)) {
      categoryCounts.set(cat, categoryCounts.get(cat) + 1);
      const srcMap = categorySources.get(cat);
      srcMap.set(src, (srcMap.get(src) || 0) + 1);
    } else {
      extraCategories.set(cat, (extraCategories.get(cat) || 0) + 1);
      if (!extraSources.has(cat)) {
        extraSources.set(cat, new Map());
      }
      const srcMap = extraSources.get(cat);
      srcMap.set(src, (srcMap.get(src) || 0) + 1);
    }
  }

  let minCount = Infinity;
  let maxCount = 0;
  let populatedCount = 0;
  let emptyCount = 0;
  let taxonomyRecordCount = 0;

  for (const cat of knownCategories) {
    const count = categoryCounts.get(cat) || 0;
    taxonomyRecordCount += count;
    if (count < minCount) minCount = count;
    if (count > maxCount) maxCount = count;
    if (count > 0) {
      populatedCount += 1;
    } else {
      emptyCount += 1;
    }
  }

  const allPopulated = [
    ...knownCategories
      .map((cat) => ({
        cat,
        count: categoryCounts.get(cat) || 0,
        sources: categorySources.get(cat),
        legacy: false,
      }))
      .filter((item) => item.count > 0),
    ...[...extraCategories.entries()].map(([cat, count]) => ({
      cat,
      count,
      sources: extraSources.get(cat) || new Map(),
      legacy: true,
    })),
  ].sort((a, b) => b.count - a.count || a.cat.localeCompare(b.cat));

  const topTen = allPopulated.slice(0, 10);

  console.log('');
  console.log(`=== Aqua Splash Dataset Audit (${dataset.outDir}) ===`);

  if (topTen.length > 0) {
    console.log('Top 10 populated classes:');
    console.log(' #  | Class                           | Count | Sources');
    console.log('----+---------------------------------+-------+------------------------------');
    topTen.forEach((item, idx) => {
      const srcSummary = [...item.sources.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([src, n]) => `${src}:${n}`)
        .join(', ');
      const numStr = String(idx + 1).padStart(2, ' ');
      const label = item.legacy ? `${item.cat} (legacy)` : item.cat;
      const catStr = label.slice(0, 31).padEnd(31, ' ');
      const cntStr = String(item.count).padStart(5, ' ');
      console.log(` ${numStr} | ${catStr} | ${cntStr} | ${srcSummary || '-'}`);
    });
  } else {
    console.log('No populated classes found.');
  }

  const avgCount = knownCategories.length > 0 ? taxonomyRecordCount / knownCategories.length : 0;
  const safeMin = Number.isFinite(minCount) ? minCount : 0;
  const legacyImageTotal = [...extraCategories.values()].reduce((sum, n) => sum + n, 0);
  const sourceLine =
    sourceTotals.size > 0
      ? [...sourceTotals.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([src, n]) => `${src}=${n}`)
          .join(', ')
      : 'none';

  console.log('');
  console.log(`Total images:        ${records.length}`);
  console.log(`Total classes:       ${knownCategories.length}`);
  console.log(`Populated / empty:   ${populatedCount} populated / ${emptyCount} empty`);
  if (extraCategories.size > 0) {
    console.log(`Legacy classes kept: ${extraCategories.size} (${legacyImageTotal} images)`);
  }
  console.log(`Class min / max:     ${safeMin} / ${maxCount} (gap=${maxCount - safeMin}, avg=${avgCount.toFixed(2)})`);
  console.log(`Source breakdown:    ${sourceLine}`);
}

/**
 * Keep existing valid records (including legacy class slugs), capping active taxonomy classes at
 * `perClassCap`, and rebuild state arrays from the kept records.
 * @param {Array<object>} records
 * @param {number} perClassCap
 */
export function normalizeBalancedRecords(records, perClassCap) {
  const knownSet = new Set(Object.keys(CATEGORY_QUERIES));
  const counts = new Map();
  const keptRecords = [];
  const trimmedRecords = [];

  for (const record of records) {
    const cat = String(record?.category || '').trim();
    const id = String(record?.id || record?.sourceId || '').trim();
    if (!id || !cat) {
      trimmedRecords.push(record);
      continue;
    }

    const current = counts.get(cat) || 0;
    if (knownSet.has(cat) && current >= perClassCap) {
      trimmedRecords.push(record);
      continue;
    }

    counts.set(cat, current + 1);
    keptRecords.push(record);
  }

  let rebuiltState = createEmptyState();
  for (const record of keptRecords) {
    const sourceId = String(record.sourceId || record.id);
    rebuiltState = addStateEntry(rebuiltState, {
      ...record,
      sourceId,
      ...(record.dHash ? { dHash: record.dHash } : {}),
    });
  }

  return {
    keptRecords,
    trimmedCount: trimmedRecords.length,
    categoryCounts: counts,
    rebuiltState,
  };
}

/**
 * Run `--sync-only` mode to synchronize `.cache/harvest-state.json` and dataset `state/harvest-state.json`.
 * @param {ReturnType<typeof createDatasetStorage>} dataset
 */
async function runSyncOnly(dataset) {
  console.log(
    `[harvest] Syncing local .cache/harvest-state.json with ${dataset.datasetStatePath}...`,
  );
  const merged = await dataset.syncState();
  console.log(
    `[harvest] State synced: ${merged.seenSourceIds.length} seen sourceIds, ${merged.dHashes.length} dHashes, ${Object.keys(merged.records).length} records.`,
  );
}

/**
 * Evaluate a single candidate (water/sky block, blocked host, deduplication, two-stage preview -> full
 * download, Aqua palette, WebP/hotlink), persist assets if accepted, and update shared harvest context.
 * @param {object} params
 * @returns {Promise<boolean>} True if accepted and saved.
 */
export async function evaluateAndSaveCandidate({
  candidate,
  category,
  batchTag,
  ctx,
  checkBatchTimeout,
  sourceCap = Infinity,
  remainingTarget = Infinity,
  maxPerClass = Infinity,
  getBatchSaved = () => 0,
  onCommitted,
  onUpstreamError,
  onInspectionSuccess,
  downloadImageImpl = ctx?.downloadImageImpl ?? downloadImageBuffer,
  analyzePaletteImpl = ctx?.analyzePaletteImpl ?? analyzeImagePalette,
  computeDHashImpl = ctx?.computeDHashImpl ?? computeDHash,
  transcodeImpl = ctx?.transcodeImpl ?? transcodeToWebP,
}) {
  const {
    args,
    dataset,
    existingCount,
    seenSourceIds,
    seenDHashes,
    blockedIds = new Set(),
    blockedHashes = [],
    categoryCounts,
    acceptedRecords,
    stats,
  } = ctx;

  if (isBlockedWaterCandidate(candidate)) {
    stats.colorRejected += 1;
    return false;
  }

  if (
    isBlockedImageHost(candidate?.downloadUrl) ||
    isBlockedImageHost(candidate?.sourceUrl) ||
    isBlockedImageHost(candidate?.previewUrl)
  ) {
    stats.colorRejected += 1;
    return false;
  }

  if (
    !candidate?.sourceId ||
    seenSourceIds.has(candidate.sourceId) ||
    blockedIds.has(candidate.sourceId)
  ) {
    stats.duplicateRejected += 1;
    return false;
  }

  const isLimitOrTimeoutReached = () =>
    Boolean(
      ctx.isInterrupted?.() ||
        ctx.checkGlobalTimeout?.() ||
        checkBatchTimeout?.() ||
        getBatchSaved() >= sourceCap ||
        stats.saved >= remainingTarget ||
        (categoryCounts.get(category) || 0) >= maxPerClass,
    );

  if (isLimitOrTimeoutReached()) {
    return false;
  }

  // Reserve sourceId synchronously before awaiting so concurrent workers never duplicate work.
  seenSourceIds.add(candidate.sourceId);
  let keepSourceIdReserved = true;

  try {
    const previewUrl =
      typeof candidate.previewUrl === 'string' ? candidate.previewUrl.trim() : '';
    const downloadUrl =
      typeof candidate.downloadUrl === 'string' ? candidate.downloadUrl.trim() : '';
    const hasDistinctPreview = Boolean(previewUrl && previewUrl !== downloadUrl);
    const isHotlink = Boolean(candidate.hotlink || candidate.source === 'unsplash');
    const canUseHotlink = Boolean(isHotlink && candidate.thumbUrl && candidate.fullUrl);

    let analysisBuffer;
    let fullImageBuffer = null;

    if (hasDistinctPreview) {
      try {
        analysisBuffer = await downloadImageImpl(previewUrl, {
          timeoutMs: DEFAULT_PREVIEW_TIMEOUT_MS,
        });
      } catch (error) {
        stats.downloadErrors += 1;
        onUpstreamError?.(error);
        console.warn(`${batchTag} Failed to download preview ${candidate.sourceId}: ${error.message}`);
        return false;
      }
    } else {
      if (!downloadUrl) {
        stats.downloadErrors += 1;
        onUpstreamError?.(new Error('Missing downloadUrl'));
        console.warn(`${batchTag} Missing downloadUrl for ${candidate.sourceId}`);
        return false;
      }
      try {
        analysisBuffer = await downloadImageImpl(downloadUrl, {
          timeoutMs: DEFAULT_DOWNLOAD_TIMEOUT_MS,
        });
        fullImageBuffer = analysisBuffer;
      } catch (error) {
        stats.downloadErrors += 1;
        onUpstreamError?.(error);
        console.warn(`${batchTag} Failed to download ${candidate.sourceId}: ${error.message}`);
        return false;
      }
    }

    if (isLimitOrTimeoutReached()) {
      keepSourceIdReserved = false;
      return false;
    }

    let palette;
    let dHash;
    try {
      palette = await analyzePaletteImpl(analysisBuffer);
      if (!palette.accepted) {
        stats.colorRejected += 1;
        onInspectionSuccess?.();
        return false;
      }

      dHash = await computeDHashImpl(analysisBuffer);
      const isDup =
        seenDHashes.some((existingHash) => isDuplicateHash(dHash, existingHash)) ||
        blockedHashes.some((blockedHash) => isDuplicateHash(dHash, blockedHash));
      if (isDup) {
        stats.duplicateRejected += 1;
        onInspectionSuccess?.();
        return false;
      }
    } catch (error) {
      stats.downloadErrors += 1;
      onUpstreamError?.(error);
      console.warn(`${batchTag} Failed to analyze ${candidate.sourceId}: ${error.message}`);
      return false;
    }

    if (isLimitOrTimeoutReached()) {
      keepSourceIdReserved = false;
      return false;
    }

    let width = candidate.width || 0;
    let height = candidate.height || 0;
    let thumbWidth = 400;
    let thumbHeight = height && width ? Math.round((400 * height) / width) : 300;
    let thumbBytes = 0;
    let fullBytes = 0;
    let thumbUrl;
    let fullUrl;

    if (canUseHotlink) {
      thumbUrl = candidate.thumbUrl;
      fullUrl = candidate.fullUrl;
    } else {
      if (!fullImageBuffer) {
        if (!downloadUrl) {
          stats.downloadErrors += 1;
          onUpstreamError?.(new Error('Missing downloadUrl'));
          console.warn(`${batchTag} Missing downloadUrl for ${candidate.sourceId}`);
          return false;
        }
        try {
          fullImageBuffer = await downloadImageImpl(downloadUrl, {
            timeoutMs: DEFAULT_DOWNLOAD_TIMEOUT_MS,
          });
        } catch (error) {
          stats.downloadErrors += 1;
          onUpstreamError?.(error);
          console.warn(`${batchTag} Failed to download ${candidate.sourceId}: ${error.message}`);
          return false;
        }
      }

      if (isLimitOrTimeoutReached()) {
        keepSourceIdReserved = false;
        return false;
      }

      let transcoded;
      try {
        transcoded = await transcodeImpl(fullImageBuffer);
      } catch (error) {
        stats.downloadErrors += 1;
        onUpstreamError?.(error);
        console.warn(`${batchTag} Failed to transcode ${candidate.sourceId}: ${error.message}`);
        return false;
      }

      if (isLimitOrTimeoutReached()) {
        keepSourceIdReserved = false;
        return false;
      }

      if (seenDHashes.some((existingHash) => isDuplicateHash(dHash, existingHash))) {
        stats.duplicateRejected += 1;
        onInspectionSuccess?.();
        return false;
      }

      const { thumb, full, thumbInfo, fullInfo } = transcoded;
      width = fullInfo.width;
      height = fullInfo.height;
      thumbWidth = thumbInfo.width;
      thumbHeight = thumbInfo.height;
      thumbBytes = thumbInfo.size;
      fullBytes = fullInfo.size;

      if (args.dryRun) {
        const thumbRel = `cards/thumb/${candidate.sourceId}.webp`;
        const fullRel = `cards/full/${candidate.sourceId}.webp`;
        await Promise.all([
          writeFile(path.join(DRY_RUN_DIR, thumbRel), thumb),
          writeFile(path.join(DRY_RUN_DIR, fullRel), full),
        ]);
        thumbUrl = `./${thumbRel}`;
        fullUrl = `./${fullRel}`;
      } else {
        const savedFiles = await dataset.writeCardWebPs(candidate.sourceId, { thumb, full });
        thumbUrl = savedFiles.thumbUrl;
        fullUrl = savedFiles.fullUrl;
      }
    }

    // Synchronous critical section: re-check caps and dHash right before committing.
    if (isLimitOrTimeoutReached()) {
      keepSourceIdReserved = false;
      return false;
    }

    if (seenDHashes.some((existingHash) => isDuplicateHash(dHash, existingHash))) {
      stats.duplicateRejected += 1;
      onInspectionSuccess?.();
      return false;
    }

    const record = buildCatalogRecord({
      candidate,
      category,
      palette,
      dHash,
      width,
      height,
      thumbWidth,
      thumbHeight,
      thumbBytes,
      fullBytes,
      thumbUrl,
      fullUrl,
      paletteIndex: existingCount + acceptedRecords.length,
      hotlink: canUseHotlink,
    });

    seenDHashes.push(dHash);
    acceptedRecords.push(record);
    categoryCounts.set(category, (categoryCounts.get(category) || 0) + 1);
    stats.saved += 1;
    if (canUseHotlink) {
      stats.hotlinked += 1;
    } else {
      stats.transcoded += 1;
      stats.totalBytes += thumbBytes + fullBytes;
    }

    if (!args.dryRun) {
      ctx.state = addStateEntry(ctx.state, {
        ...record,
        sourceId: candidate.sourceId,
        dHash,
      });
    }

    onCommitted?.();
    onInspectionSuccess?.();

    const shouldCheckpoint =
      stats.saved % CHECKPOINT_INTERVAL === 0 && typeof ctx.flushCheckpoint === 'function';
    const currentTotalBytes = stats.totalBytes;

    if (shouldCheckpoint) {
      await ctx.flushCheckpoint(`every ${CHECKPOINT_INTERVAL}`);
    }

    const modeTag = canUseHotlink ? 'hotlink' : 'webp';
    console.log(
      `${batchTag} + ${candidate.sourceId} [${modeTag}, ${category}, ${palette.mode}] (${palette.dominantHex}, match=${(palette.matchScore * 100).toFixed(0)}%, std=${palette.lumaStdDev.toFixed(1)}, ${formatMegabytes(currentTotalBytes)} MB)`,
    );

    return true;
  } finally {
    if (!keepSourceIdReserved) {
      seenSourceIds.delete(candidate.sourceId);
    }
  }
}

/**
 * Run a single concurrent source batch using a bounded worker pool over shuffled under-filled
 * categories in round-robin passes, with serialized API page fetches.
 * @param {object} params
 * @returns {Promise<{ batchFetched: number, batchSaved: number, timedOut: boolean }>}
 */
export async function runSourceBatch({
  sourceName,
  apiKey,
  batchTag,
  batchLimit,
  sourceCap,
  remainingTarget,
  maxPerClass,
  ctx,
  fetchPageImpl = fetchSourcePage,
  concurrency = BATCH_CONCURRENCY,
}) {
  const config = SOURCE_CONFIGS[sourceName];
  const delayMs = config?.rateLimitMs ?? 500;
  const { queriesByCategory } = getQueriesForSource(sourceName, CATEGORY_QUERIES);
  const categories = Object.keys(queriesByCategory);

  const categoryStates = new Map(
    categories.map((cat) => [
      cat,
      {
        queries: queriesByCategory[cat],
        queryIndex: 0,
        page: 1,
        buffer: [],
        exhausted: queriesByCategory[cat].length === 0,
        passAccepted: 0,
        passClaims: 0,
        fetchedInPass: false,
      },
    ]),
  );

  const batchStartTime = Date.now();
  const batchTimeoutSec = ctx.args?.batchTimeout ?? DEFAULT_BATCH_TIMEOUT_SEC;
  let batchTimedOut = false;

  const checkBatchTimeout = () => {
    if (batchTimedOut) {
      return true;
    }
    if ((Date.now() - batchStartTime) / 1000 >= batchTimeoutSec) {
      batchTimedOut = true;
      console.log(
        `${batchTag} Reached ${batchTimeoutSec}s batch timeout; moving cleanly to next source...`,
      );
      return true;
    }
    return false;
  };

  const checkTimeouts = () => Boolean(ctx.checkGlobalTimeout?.()) || checkBatchTimeout();

  let batchFetched = 0;
  let batchInspected = 0;
  let batchSaved = 0;
  let searchRequests = 0;
  let consecutiveEmptySearches = 0;
  let consecutiveErrors = 0;
  let errorCount = 0;
  let circuitBreakerTripped = false;
  let sourceExhausted = false;
  let hasMadeRequest = false;

  const isRetryableOrBlockedError = (error) => {
    if (!error) return false;
    const status = Number(error?.status);
    if (status === 403 || status === 429 || status >= 500) {
      return true;
    }
    const msg = String(error?.message || '');
    const name = String(error?.name || '');
    const code = String(error?.code || '');
    return (
      name === 'TimeoutError' ||
      name === 'AbortError' ||
      code === 'ETIMEDOUT' ||
      code === 'ECONNRESET' ||
      code === 'ECONNREFUSED' ||
      code === 'ENOTFOUND' ||
      code === 'EAI_AGAIN' ||
      /\bHTTP\s+(?:403|429|5\d\d)\b/i.test(msg) ||
      /timed?\s*out|aborted|fetch failed|network|socket|ECONN|ENOTFOUND/i.test(msg)
    );
  };

  const tripCircuitBreakerIfNeeded = () => {
    if (circuitBreakerTripped) {
      return true;
    }
    if (
      consecutiveErrors >= 8 ||
      (batchInspected >= 15 && batchSaved === 0 && errorCount / batchInspected >= 0.8)
    ) {
      circuitBreakerTripped = true;
      console.warn(
        `${batchTag} Circuit breaker tripped (upstream blocking/rate-limiting); skipping to next source...`,
      );
      return true;
    }
    return false;
  };

  const recordBatchError = (error) => {
    errorCount += 1;
    if (isRetryableOrBlockedError(error) || !error?.status) {
      consecutiveErrors += 1;
    }
    tripCircuitBreakerIfNeeded();
  };

  const maxSearchRequests = Number.isFinite(batchLimit)
    ? Math.max(batchLimit * 2, 16)
    : Infinity;
  const maxConsecutiveEmptySearches = Number.isFinite(batchLimit)
    ? Math.max(batchLimit, 12)
    : 128;

  const isBatchStopped = () =>
    circuitBreakerTripped ||
    ctx.isInterrupted?.() ||
    checkTimeouts() ||
    ctx.stats.saved >= remainingTarget ||
    batchSaved >= sourceCap ||
    batchFetched >= batchLimit ||
    searchRequests >= maxSearchRequests ||
    consecutiveEmptySearches >= maxConsecutiveEmptySearches ||
    sourceExhausted;

  const maxInspectPerPass = Number.isFinite(batchLimit)
    ? Math.max(4, Math.ceil(batchLimit / 4))
    : Infinity;
  const maxAcceptPerCategoryPass = 1;
  const workerCount = Math.max(1, concurrency);

  // Serialize API search page fetches and round-robin queue refills across workers.
  let searchLockChain = Promise.resolve();
  const withSearchLock = (fn) => {
    const next = searchLockChain.then(fn, fn);
    searchLockChain = next.catch(() => {});
    return next;
  };

  let passCategories = [];
  let passIndex = 0;
  let madeProgressInPass = false;

  const acquireNextCandidate = () =>
    withSearchLock(async () => {
      while (!isBatchStopped()) {
        if (passIndex >= passCategories.length) {
          if (passCategories.length > 0 && !madeProgressInPass) {
            return null;
          }

          const underfilled = categories.filter(
            (cat) =>
              (ctx.categoryCounts.get(cat) || 0) < maxPerClass &&
              !categoryStates.get(cat).exhausted,
          );

          // Priority under-filled scheduling: shuffle for tie-breaking, then target lowest count first.
          passCategories = shuffleArray(underfilled).sort(
            (a, b) => (ctx.categoryCounts.get(a) || 0) - (ctx.categoryCounts.get(b) || 0),
          );

          if (passCategories.length === 0) {
            return null;
          }

          passIndex = 0;
          madeProgressInPass = false;
          for (const cat of passCategories) {
            const st = categoryStates.get(cat);
            st.passAccepted = 0;
            st.passClaims = 0;
            st.fetchedInPass = false;
          }
        }

        const cat = passCategories[passIndex];
        const catState = categoryStates.get(cat);
        const currentCatCount = ctx.categoryCounts.get(cat) || 0;
        const slotsRemainingForClass = maxPerClass - currentCatCount;
        const passAcceptCap = Math.min(
          maxAcceptPerCategoryPass,
          slotsRemainingForClass,
          sourceCap - batchSaved,
          remainingTarget - ctx.stats.saved,
        );
        const maxClaimsThisPass = Math.min(
          maxInspectPerPass,
          BATCH_CONCURRENCY,
          Math.max(0, slotsRemainingForClass) * 3,
        );

        if (
          slotsRemainingForClass <= 0 ||
          passAcceptCap <= 0 ||
          catState.exhausted ||
          catState.passAccepted >= passAcceptCap ||
          catState.passClaims >= maxClaimsThisPass ||
          (catState.buffer.length === 0 && catState.fetchedInPass)
        ) {
          passIndex += 1;
          continue;
        }

        if (catState.buffer.length === 0) {
          if (catState.queryIndex >= catState.queries.length) {
            catState.exhausted = true;
            passIndex += 1;
            continue;
          }

          if (ctx.isInterrupted?.() || checkTimeouts()) {
            return null;
          }

          if (hasMadeRequest && delayMs > 0) {
            await sleep(delayMs);
            if (isBatchStopped()) {
              return null;
            }
          }

          const query = catState.queries[catState.queryIndex];
          hasMadeRequest = true;
          madeProgressInPass = true;
          catState.fetchedInPass = true;
          searchRequests += 1;

          let result;
          try {
            result = await fetchPageImpl({
              source: sourceName,
              apiKey,
              query,
              page: catState.page,
              perPage: config.perPage,
              ...(config.maxRetries !== undefined ? { maxRetries: config.maxRetries } : {}),
            });
          } catch (error) {
            consecutiveEmptySearches += 1;
            recordBatchError(error);
            console.warn(
              `${batchTag} Query "${query}" (page ${catState.page}) failed: ${error.message}`,
            );
            catState.queryIndex += 1;
            catState.page = 1;
            if (catState.queryIndex >= catState.queries.length) {
              catState.exhausted = true;
            }
            if (circuitBreakerTripped) {
              return null;
            }
            passIndex += 1;
            continue;
          }

          if (result.exhausted) {
            console.warn(
              `${batchTag} Rate limit exhausted (X-Ratelimit-Remaining=0); finishing batch cleanly.`,
            );
            sourceExhausted = true;
          }

          if (Array.isArray(result.items) && result.items.length > 0) {
            consecutiveEmptySearches = 0;
            catState.buffer.push(...result.items);
          } else {
            consecutiveEmptySearches += 1;
          }

          if (result.hasMore && catState.page < MAX_PAGES_PER_QUERY) {
            catState.page += 1;
          } else {
            catState.queryIndex += 1;
            catState.page = 1;
            if (catState.queryIndex >= catState.queries.length && catState.buffer.length === 0) {
              catState.exhausted = true;
            }
          }

          if (catState.buffer.length === 0) {
            passIndex += 1;
            continue;
          }
        }

        if (isBatchStopped()) {
          return null;
        }

        const candidate = catState.buffer.shift();
        madeProgressInPass = true;
        catState.passClaims += 1;
        batchFetched += 1;
        ctx.stats.fetched += 1;

        if (catState.buffer.length === 0 && catState.queryIndex >= catState.queries.length) {
          catState.exhausted = true;
        }

        return { candidate, category: cat, catState };
      }

      return null;
    });

  console.log(
    `${batchTag} Starting concurrent batch (concurrency=${workerCount}, cap=${sourceCap}, limit=${Number.isFinite(batchLimit) ? batchLimit : 'none'}, timeout=${batchTimeoutSec}s, maxPerClass=${maxPerClass})...`,
  );

  const runWorker = async () => {
    while (!isBatchStopped()) {
      const workItem = await acquireNextCandidate();
      if (!workItem) {
        break;
      }

      const { candidate, category, catState } = workItem;
      try {
        await evaluateAndSaveCandidate({
          candidate,
          category,
          batchTag,
          ctx,
          checkBatchTimeout,
          sourceCap,
          remainingTarget,
          maxPerClass,
          getBatchSaved: () => batchSaved,
          onUpstreamError: (error) => {
            recordBatchError(error);
          },
          onInspectionSuccess: () => {
            consecutiveErrors = 0;
          },
          onCommitted: () => {
            batchSaved += 1;
            catState.passAccepted += 1;
          },
        });
      } finally {
        batchInspected += 1;
        tripCircuitBreakerIfNeeded();
        if (batchInspected % 15 === 0) {
          const elapsedSec = ((Date.now() - batchStartTime) / 1000).toFixed(1);
          console.log(
            `${batchTag} Heartbeat: inspected=${batchInspected}, accepted=${batchSaved}, elapsed=${elapsedSec}s`,
          );
        }
      }
    }
  };

  try {
    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  } finally {
    if (typeof ctx.flushCheckpoint === 'function') {
      await ctx.flushCheckpoint('batch-end');
    }
  }

  console.log(
    `${batchTag} Complete: inspected=${batchFetched}, accepted=${batchSaved}, searches=${searchRequests}, elapsed=${((Date.now() - batchStartTime) / 1000).toFixed(1)}s.`,
  );
  return { batchFetched, batchSaved, timedOut: batchTimedOut, circuitBreakerTripped };
}

/**
 * Main harvest pipeline entrypoint.
 * @param {string[]} [argv]
 */
export async function main(argv = process.argv.slice(2)) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (error) {
    console.error(`[harvest] ${error.message}`);
    console.error('Run with --help to see supported options.');
    process.exitCode = 1;
    return;
  }

  if (args.help) {
    printHelp();
    return;
  }

  const dataset = createDatasetStorage(args.outDir ? { outDir: args.outDir } : {});

  if (args.syncOnly) {
    await runSyncOnly(dataset);
    return;
  }

  if (args.audit) {
    await runAudit(dataset);
    return;
  }

  if (args.reset) {
    if (args.dryRun) {
      console.log(`[harvest] --reset: deleting ${DRY_RUN_DIR}...`);
      await rm(DRY_RUN_DIR, { recursive: true, force: true });
      if (args.clearBlocklist) {
        console.log(`[harvest] --clear-blocklist: deleting ${dataset.blocklistPath}...`);
        await rm(dataset.blocklistPath, { force: true });
      }
    } else {
      console.log(
        `[harvest] --reset: deleting old dataset and state in ${dataset.outDir}${args.clearBlocklist ? ' (including blocklist)' : ' (preserving blocklist)'}...`,
      );
      await dataset.resetDataset({ clearBlocklist: args.clearBlocklist });
    }
  } else if (args.clearBlocklist) {
    console.log(`[harvest] --clear-blocklist: deleting ${dataset.blocklistPath}...`);
    await rm(dataset.blocklistPath, { force: true });
  }

  const { configured: configuredSources, missing: missingEnvKeys } = inspectSourceCredentials(args.sources);

  if (args.dryRun) {
    await mkdir(path.join(DRY_RUN_DIR, 'cards', 'thumb'), { recursive: true });
    await mkdir(path.join(DRY_RUN_DIR, 'cards', 'full'), { recursive: true });
  }

  const effectiveTarget =
    args.dryRun && !args.targetProvided && Number.isFinite(args.limit) && args.limit <= NUM_CATEGORIES
      ? Math.max(1, args.limit)
      : args.target;
  const maxPerClass =
    args.perClass ?? Math.max(5, Math.min(6, Math.ceil(effectiveTarget / NUM_CATEGORIES)));

  let state = args.dryRun
    ? args.reset
      ? createEmptyState()
      : await loadLocalState()
    : await dataset.syncState();
  let existingRecords = args.dryRun ? [] : await dataset.loadExistingRecords();
  if (!args.dryRun && existingRecords.length === 0 && Object.keys(state.records).length > 0) {
    existingRecords = Object.values(state.records);
  }

  const stats = {
    fetched: 0,
    colorRejected: 0,
    duplicateRejected: 0,
    downloadErrors: 0,
    hotlinked: 0,
    transcoded: 0,
    saved: 0,
    totalBytes: 0,
  };

  let categoryCounts = new Map();

  if (!args.dryRun && args.fillMissing) {
    const balanced = normalizeBalancedRecords(existingRecords, maxPerClass);
    existingRecords = balanced.keptRecords;
    state = balanced.rebuiltState;
    categoryCounts = balanced.categoryCounts;

    if (balanced.trimmedCount > 0) {
      console.log(
        `[harvest] --fill-missing: trimmed ${balanced.trimmedCount} invalid/excess record(s) to enforce maxPerClass=${maxPerClass}.`,
      );
      await dataset.publishCatalog([], { existingRecords });
      await Promise.all([dataset.saveLocalState(state), dataset.saveDatasetState(state)]);
    }
  } else {
    for (const existing of existingRecords) {
      const cat = String(existing?.category || '').trim();
      if (cat) {
        categoryCounts.set(cat, (categoryCounts.get(cat) || 0) + 1);
      }
    }
  }

  const existingCount = args.dryRun
    ? 0
    : Math.max(existingRecords.length, Object.keys(state.records).length);
  const missingSlots = Object.keys(CATEGORY_QUERIES).reduce(
    (sum, cat) => sum + Math.max(0, maxPerClass - (categoryCounts.get(cat) || 0)),
    0,
  );

  if (!args.dryRun && (args.fillMissing ? missingSlots === 0 : existingCount >= effectiveTarget)) {
    console.log(
      args.fillMissing
        ? `[harvest] --fill-missing: all ${NUM_CATEGORIES} classes have reached maxPerClass=${maxPerClass} (${existingRecords.length} records).`
        : `[harvest] Dataset already has ${existingCount} records (target: ${effectiveTarget}). Pass a higher --target=N or --fill-missing.`,
    );
    logSummary(stats, false);
    return;
  }

  if (configuredSources.length === 0) {
    console.warn(
      `[harvest] No source API keys configured (${missingEnvKeys.join(', ') || 'all requested sources'}). Exiting cleanly with 0 candidates fetched.`,
    );
    if (args.dryRun) {
      await writeDryRunOutputs({
        records: [],
        stats,
        sources: args.sources,
        missingSources: missingEnvKeys,
      });
      console.log(`[harvest] Wrote dry-run manifest and preview to ${DRY_RUN_DIR}`);
    }
    logSummary(stats, args.dryRun);
    return;
  }

  const blocklist = await dataset.loadBlocklist();
  const blockedIds = new Set(blocklist.blockedIds);
  const blockedHashes = [...blocklist.blockedHashes];
  if (blockedIds.size > 0 || blockedHashes.length > 0) {
    console.log(
      `[harvest] Loaded blocklist: ${blockedIds.size} blocked ID(s), ${blockedHashes.length} blocked dHash(es).`,
    );
  }

  const seenSourceIds = new Set(state.seenSourceIds);
  const seenDHashes = [...state.dHashes];
  const acceptedRecords = [];

  let interrupted = false;
  const onSignal = () => {
    interrupted = true;
    console.warn('\n[harvest] Interrupt received; finishing current item and saving state...');
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);

  const runStartTime = Date.now();
  const maxRunMs = args.maxMinutes * 60 * 1000;
  let globalTimedOut = false;

  const checkGlobalTimeout = () => {
    if (globalTimedOut) {
      return true;
    }
    if (Date.now() - runStartTime >= maxRunMs) {
      globalTimedOut = true;
      console.log(
        `[harvest] Reached ${args.maxMinutes}m global time cap; finalizing saved catalog...`,
      );
      return true;
    }
    return false;
  };

  let lastFlushedCount = 0;
  let lastPublishedResult = null;

  const remainingTarget = args.dryRun
    ? effectiveTarget
    : args.fillMissing
      ? missingSlots
      : Math.max(0, effectiveTarget - existingCount);
  const sourceCap =
    configuredSources.length <= 1
      ? remainingTarget
      : args.fillMissing
        ? Math.max(1, Math.ceil(remainingTarget * SOURCE_BATCH_CAP_RATIO))
        : Math.ceil(effectiveTarget * SOURCE_BATCH_CAP_RATIO);

  const ctx = {
    args,
    dataset,
    state,
    existingCount,
    seenSourceIds,
    seenDHashes,
    blockedIds,
    blockedHashes,
    categoryCounts,
    acceptedRecords,
    stats,
    runStartTime,
    isInterrupted: () => interrupted,
    isGlobalTimedOut: () => globalTimedOut,
    checkGlobalTimeout,
    flushCheckpoint: null,
  };

  let checkpointQueue = Promise.resolve();
  const flushCheckpoint = (reason = 'checkpoint') => {
    const runFlush = async () => {
      if (acceptedRecords.length <= lastFlushedCount) {
        return lastPublishedResult;
      }

      const targetFlushedCount = acceptedRecords.length;
      const interleavedAccepted = interleaveRecords([...acceptedRecords]);
      const stateSnapshot = ctx.state;

      if (args.dryRun) {
        await writeDryRunOutputs({
          records: interleavedAccepted,
          stats: { ...stats },
          sources: args.sources,
          missingSources: missingEnvKeys,
        });
        lastFlushedCount = targetFlushedCount;
        lastPublishedResult = { totalRecords: interleavedAccepted.length, shards: [] };
        console.log(
          `[harvest] Checkpoint (${reason}): saved ${targetFlushedCount} dry-run record(s) to ${DRY_RUN_DIR}.`,
        );
        return lastPublishedResult;
      }

      const published = await dataset.saveCheckpoint({
        newRecords: interleavedAccepted,
        state: stateSnapshot,
        existingRecords,
      });
      lastFlushedCount = targetFlushedCount;
      lastPublishedResult = published;
      console.log(
        `[harvest] Checkpoint (${reason}): flushed ${published?.totalRecords ?? interleavedAccepted.length} total record(s) and harvest state.`,
      );
      return published;
    };

    const queued = checkpointQueue.then(runFlush, runFlush);
    checkpointQueue = queued.catch(() => {});
    return queued;
  };

  ctx.flushCheckpoint = flushCheckpoint;

  console.log(
    `[harvest] Starting ${args.dryRun ? 'dry-run' : 'dataset'} harvest (sources=${args.sources.join(',')}, target=${args.target}, sourceCap=${sourceCap}, maxPerClass=${maxPerClass}, limit=${Number.isFinite(args.limit) ? args.limit : 'none'}, batchTimeout=${args.batchTimeout}s, maxMinutes=${args.maxMinutes}m${args.dryRun ? '' : `, outDir=${dataset.outDir}`})...`,
  );

  try {
    const hasFiniteLimit = Number.isFinite(args.limit);
    let remainingLimit = hasFiniteLimit ? args.limit : Infinity;

    for (let i = 0; i < args.sources.length; i += 1) {
      if (
        interrupted ||
        checkGlobalTimeout() ||
        stats.saved >= remainingTarget ||
        (hasFiniteLimit && remainingLimit <= 0)
      ) {
        break;
      }

      const sourceName = args.sources[i];
      const batchTag = `[Batch ${i + 1}/${args.sources.length}: ${sourceName}]`;
      const config = SOURCE_CONFIGS[sourceName];

      if (!config) {
        console.warn(`${batchTag} Skipping unknown source "${sourceName}".`);
        continue;
      }

      const apiKey = config.envKey ? process.env[config.envKey]?.trim() : null;
      if (config.envKey && !apiKey) {
        console.warn(`${batchTag} Skipping ${sourceName}: ${config.envKey} is unset.`);
        continue;
      }

      const remainingActiveBatches = args.sources.slice(i).filter((name) => {
        const cfg = SOURCE_CONFIGS[name];
        if (!cfg) {
          return false;
        }
        return !cfg.envKey || Boolean(process.env[cfg.envKey]?.trim());
      }).length;

      const batchLimit = hasFiniteLimit
        ? Math.ceil(remainingLimit / Math.max(1, remainingActiveBatches))
        : Infinity;

      const { batchFetched } = await runSourceBatch({
        sourceName,
        apiKey,
        batchTag,
        batchLimit,
        sourceCap,
        remainingTarget,
        maxPerClass,
        ctx,
      });

      if (hasFiniteLimit) {
        remainingLimit = Math.max(0, remainingLimit - batchFetched);
      }
    }

    state = ctx.state;
    const interleavedAccepted = interleaveRecords(acceptedRecords);

    if (args.dryRun) {
      await writeDryRunOutputs({
        records: interleavedAccepted,
        stats,
        sources: args.sources,
        missingSources: missingEnvKeys,
      });
      console.log(`[harvest] Wrote dry-run WebPs, manifest.json, and index.html to ${DRY_RUN_DIR}`);
    } else if (interleavedAccepted.length > 0) {
      const published =
        acceptedRecords.length > lastFlushedCount
          ? await flushCheckpoint('final')
          : lastPublishedResult;
      const totalRecords = published?.totalRecords ?? existingCount + interleavedAccepted.length;
      const shardCount = published?.shards?.length ?? Math.ceil(totalRecords / 500);
      console.log(
        `[harvest] Published ${totalRecords} total records across ${shardCount} shard(s) in ${dataset.outDir}.`,
      );
    } else {
      await dataset.saveLocalState(state);
      console.log('[harvest] No new images accepted; local state preserved.');
    }

    logSummary(stats, args.dryRun);
  } finally {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
  }
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectExecution) {
  main().catch((error) => {
    console.error(`[harvest] Fatal error: ${error.stack || error.message}`);
    process.exitCode = 1;
  });
}
