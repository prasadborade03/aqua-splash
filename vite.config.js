import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import {
  createDatasetStorage,
  normalizeState,
} from './scripts/lib/datasetStorage.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_DATASET_PREFIX = '/__local-dataset';
const LOCAL_ADMIN_PREFIX = '/__local-admin';
const LOCAL_DATASET_DIR = path.resolve(__dirname, 'dataset-dist');
const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const MAX_ADMIN_BODY_BYTES = 2 * 1024 * 1024;

const CONTENT_TYPES = {
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

/**
 * Send a JSON response with `Cache-Control: no-store`.
 */
function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

/**
 * Read and parse a JSON request body up to `MAX_ADMIN_BODY_BYTES`.
 */
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let totalBytes = 0;
    const chunks = [];

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_ADMIN_BODY_BYTES) {
        reject(new Error('Request body too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON payload.'));
      }
    });

    req.on('error', reject);
  });
}

/**
 * Vite dev-only plugin that serves `./dataset-dist` under `/__local-dataset/`
 * and exposes loopback-restricted `/__local-admin/*` disk management routes
 * so localhost immediately reflects newly harvested or deleted local images.
 */
function localDatasetDevPlugin() {
  let adminMutationQueue = Promise.resolve();

  return {
    name: 'local-dataset-dev',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(LOCAL_ADMIN_PREFIX, (req, res, next) => {
        const remoteAddr = String(req.socket?.remoteAddress || '').trim();
        if (!LOOPBACK_ADDRESSES.has(remoteAddr)) {
          sendJson(res, 403, { error: 'Forbidden: loopback access only.' });
          return;
        }

        const route = (req.url || '/').split('?')[0];
        const dataset = createDatasetStorage({ outDir: LOCAL_DATASET_DIR });

        if (req.method === 'GET' && route === '/items') {
          Promise.all([
            dataset.loadDatasetState(),
            dataset.loadExistingRecords(),
            dataset.loadBlocklist(),
          ])
            .then(([rawState, shardRecords, blocklist]) => {
              const state = normalizeState(rawState);
              const itemsById = new Map();

              for (const record of shardRecords) {
                const id = String(record?.id || record?.sourceId || '').trim();
                if (!id) continue;
                itemsById.set(id, { ...state.records[id], ...record, id });
              }
              for (const [id, record] of Object.entries(state.records)) {
                if (id && !itemsById.has(id)) {
                  itemsById.set(id, { ...record, id });
                }
              }

              const items = [...itemsById.values()];
              sendJson(res, 200, {
                items,
                totalCount: items.length,
                blockedCount: blocklist.blockedIds.length,
              });
            })
            .catch((error) => {
              sendJson(res, 500, { error: error.message || 'Failed to read local dataset.' });
            });
          return;
        }

        if (req.method === 'POST' && route === '/delete') {
          readJsonBody(req)
            .then((body) => {
              if (!Array.isArray(body?.ids)) {
                sendJson(res, 400, { error: 'Expected { ids: string[] }.' });
                return null;
              }
              const runDelete = () => dataset.deleteAndBlockEntries(body.ids);
              const queued = adminMutationQueue.then(runDelete, runDelete);
              adminMutationQueue = queued.catch(() => {});
              return queued.then((result) => {
                sendJson(res, 200, result);
              });
            })
            .catch((error) => {
              const status = error.message === 'Invalid JSON payload.' ? 400 : 500;
              sendJson(res, status, { error: error.message || 'Failed to delete entries.' });
            });
          return;
        }

        next();
      });

      server.middlewares.use(LOCAL_DATASET_PREFIX, (req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          next();
          return;
        }

        const rawPath = (req.url || '/').split('?')[0];
        let decodedPath;
        try {
          decodedPath = decodeURIComponent(rawPath);
        } catch {
          res.statusCode = 400;
          res.end('Bad Request');
          return;
        }

        const relativePath = decodedPath.replace(/^\/+/, '');
        if (!relativePath) {
          next();
          return;
        }

        const resolvedPath = path.resolve(LOCAL_DATASET_DIR, relativePath);
        if (
          resolvedPath !== LOCAL_DATASET_DIR &&
          !resolvedPath.startsWith(`${LOCAL_DATASET_DIR}${path.sep}`)
        ) {
          res.statusCode = 403;
          res.end('Forbidden');
          return;
        }

        fs.stat(resolvedPath, (err, stats) => {
          if (err || !stats.isFile()) {
            next();
            return;
          }

          const ext = path.extname(resolvedPath).toLowerCase();
          res.setHeader('Content-Type', CONTENT_TYPES[ext] || 'application/octet-stream');
          res.setHeader('Cache-Control', 'no-store');
          if (req.method === 'HEAD') {
            res.setHeader('Content-Length', String(stats.size));
            res.statusCode = 200;
            res.end();
            return;
          }

          fs.createReadStream(resolvedPath).pipe(res);
        });
      });
    },
  };
}

export default defineConfig({
  root: '.',
  publicDir: 'public',
  plugins: [localDatasetDevPlugin()],
  server: {
    host: true,
    open: false,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
  },
});
