import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_DATASET_PREFIX = '/__local-dataset';
const LOCAL_DATASET_DIR = path.resolve(__dirname, 'dataset-dist');

const CONTENT_TYPES = {
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

/**
 * Vite dev-only plugin that serves `./dataset-dist` under `/__local-dataset/`
 * so localhost immediately reflects newly harvested local images without waiting
 * for a git push or jsDelivr cache invalidation.
 */
function localDatasetDevPlugin() {
  return {
    name: 'local-dataset-dev',
    configureServer(server) {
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
