import { defineConfig, type Plugin, type ViteDevServer, type PreviewServer } from 'vite';
import react from '@vitejs/plugin-react';
import svgr from 'vite-plugin-svgr';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';

const CLIENT_PUBLIC_DIR = path.resolve(__dirname, 'public');
const CS2GO_ASSETS_DIR = path.resolve(__dirname, '../../packages/assets/public');
const CS2GO_ZIP_INDEX_PATH = path.resolve(__dirname, '../../packages/assets/cs2go-zip-index.json');
const CS2GO_INDEXER_MODULE = path.resolve(__dirname, '../../scripts/cs2go-zip-indexer.mjs');
const EXPORT_MANIFEST_PATH = path.resolve(__dirname, '../../EXPORT_MANIFEST.json');
const GITHUB_CLIENT_PUBLIC_RAW_BASE =
  process.env.GARAM_ASSET_RAW_BASE ||
  'https://raw.githubusercontent.com/EldarJamiyev/GARAM/main/packages/client/public';
const GITHUB_CLIENT_PUBLIC_MEDIA_BASE =
  process.env.GARAM_ASSET_MEDIA_BASE ||
  'https://media.githubusercontent.com/media/EldarJamiyev/GARAM/main/packages/client/public';

type ZipIndexEntry = [number, number, number, number, number];
interface ZipIndexFile {
  files: Record<string, ZipIndexEntry>;
}

let cachedClientPublicManifest: Map<string, number> | null | undefined;
function getClientPublicManifest(): Map<string, number> | null {
  if (cachedClientPublicManifest !== undefined) return cachedClientPublicManifest;
  try {
    if (fs.existsSync(EXPORT_MANIFEST_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(EXPORT_MANIFEST_PATH, 'utf8')) as {
        files?: Array<{ path?: string; sizeBytes?: number }>;
      };
      const map = new Map<string, number>();
      const prefix = 'packages/client/public/';
      for (const entry of parsed.files ?? []) {
        if (entry?.path && entry.path.startsWith(prefix)) {
          map.set(entry.path.slice(prefix.length), Number(entry.sizeBytes) || 0);
        }
      }
      cachedClientPublicManifest = map;
      return cachedClientPublicManifest;
    }
  } catch (err) {
    console.warn('[garam-assets] Failed to parse EXPORT_MANIFEST.json:', err);
  }
  cachedClientPublicManifest = null;
  return null;
}

const inflightClientFetches = new Map<string, Promise<Buffer>>();
async function fetchFromGitHubRawOrLfs(rel: string): Promise<Buffer> {
  const encodedRel = rel.split('/').map(encodeURIComponent).join('/');
  const rawUrl = `${GITHUB_CLIENT_PUBLIC_RAW_BASE}/${encodedRel}`;
  let resp = await fetch(rawUrl, { redirect: 'follow' });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} for ${rawUrl}`);
  }
  let buf = Buffer.from(await resp.arrayBuffer());
  if (
    buf.length < 512 &&
    buf.subarray(0, 40).toString('utf8').startsWith('version https://git-lfs.github.com/')
  ) {
    const mediaUrl = `${GITHUB_CLIENT_PUBLIC_MEDIA_BASE}/${encodedRel}`;
    resp = await fetch(mediaUrl, { redirect: 'follow' });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} for ${mediaUrl}`);
    }
    buf = Buffer.from(await resp.arrayBuffer());
  }
  return buf;
}

async function materializeClientPublicAsset(rel: string): Promise<Buffer> {
  const existing = inflightClientFetches.get(rel);
  if (existing) return existing;

  const task = (async () => {
    await acquireExtractionSlot();
    let data: Buffer;
    try {
      let lastErr: unknown;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          data = await fetchFromGitHubRawOrLfs(rel);
          lastErr = undefined;
          break;
        } catch (err) {
          lastErr = err;
          if (attempt === 0) await new Promise((r) => setTimeout(r, 250));
        }
      }
      if (lastErr !== undefined) throw lastErr;
    } finally {
      releaseExtractionSlot();
    }
    const abs = path.join(CLIENT_PUBLIC_DIR, rel);
    if (abs.startsWith(CLIENT_PUBLIC_DIR)) {
      try {
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        const tmp = `${abs}.${process.pid}.${Date.now()}.tmp`;
        fs.writeFileSync(tmp, data!);
        fs.renameSync(tmp, abs);
      } catch {
        // Non-fatal if disk write races; still serve from memory
      }
    }
    return data!;
  })().finally(() => {
    inflightClientFetches.delete(rel);
  });

  inflightClientFetches.set(rel, task);
  return task;
}

let cachedZipIndex: ZipIndexFile | null | undefined;
function getZipIndex(): ZipIndexFile | null {
  if (cachedZipIndex !== undefined) return cachedZipIndex;
  try {
    if (fs.existsSync(CS2GO_ZIP_INDEX_PATH)) {
      cachedZipIndex = JSON.parse(fs.readFileSync(CS2GO_ZIP_INDEX_PATH, 'utf8')) as ZipIndexFile;
      return cachedZipIndex;
    }
  } catch (err) {
    console.warn('[cs2go-assets] Failed to parse cs2go-zip-index.json:', err);
  }
  cachedZipIndex = null;
  return null;
}

let indexerPromise: Promise<{ extractEntryFromRelease: (entry: ZipIndexEntry) => Promise<Buffer> }> | null = null;
function loadIndexer() {
  if (!indexerPromise) {
    indexerPromise = import(/* @vite-ignore */ pathToFileURL(CS2GO_INDEXER_MODULE).href) as Promise<{
      extractEntryFromRelease: (entry: ZipIndexEntry) => Promise<Buffer>;
    }>;
  }
  return indexerPromise;
}

const inflightExtractions = new Map<string, Promise<Buffer>>();
const MAX_CONCURRENT_EXTRACTIONS = 8;
let activeExtractions = 0;
const extractionWaitQueue: Array<() => void> = [];

function acquireExtractionSlot(): Promise<void> {
  if (activeExtractions < MAX_CONCURRENT_EXTRACTIONS) {
    activeExtractions++;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    extractionWaitQueue.push(() => {
      activeExtractions++;
      resolve();
    });
  });
}

function releaseExtractionSlot(): void {
  activeExtractions = Math.max(0, activeExtractions - 1);
  const next = extractionWaitQueue.shift();
  if (next) next();
}

async function extractWithRetry(entry: ZipIndexEntry): Promise<Buffer> {
  const { extractEntryFromRelease } = await loadIndexer();
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await extractEntryFromRelease(entry);
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 300));
      }
    }
  }
  throw lastErr;
}

async function materializeCs2goAsset(rel: string, entry: ZipIndexEntry): Promise<Buffer> {
  const existing = inflightExtractions.get(rel);
  if (existing) return existing;

  const task = (async () => {
    await acquireExtractionSlot();
    let data: Buffer;
    try {
      data = await extractWithRetry(entry);
    } finally {
      releaseExtractionSlot();
    }
    const abs = path.join(CS2GO_ASSETS_DIR, rel);
    if (abs.startsWith(CS2GO_ASSETS_DIR)) {
      try {
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        const tmp = `${abs}.${process.pid}.${Date.now()}.tmp`;
        fs.writeFileSync(tmp, data);
        fs.renameSync(tmp, abs);
      } catch {
        // Non-fatal if cache write races or disk is constrained; still serve from memory
      }
    }
    return data;
  })().finally(() => {
    inflightExtractions.delete(rel);
  });

  inflightExtractions.set(rel, task);
  return task;
}

const MIME_TYPES: Record<string, string> = {
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.gz': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.hdr': 'application/octet-stream',
  '.exr': 'application/octet-stream',
  '.json': 'application/json; charset=utf-8',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wgsl': 'text/plain; charset=utf-8',
};

function attachCs2goMiddleware(server: ViteDevServer | PreviewServer): void {
  server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const rawUrl = (req.url ?? '/').split('?')[0];
    if (!rawUrl || rawUrl === '/') {
      next();
      return;
    }

    let decoded: string;
    try {
      decoded = decodeURIComponent(rawUrl);
    } catch {
      next();
      return;
    }

    const normalized = path.posix.normalize(decoded);
    if (normalized.includes('..')) {
      next();
      return;
    }

    if (
      normalized === '/GARAM-ZERO-HOUR-FULL-EXPORT.tar.gz' ||
      normalized === '/GARAM-ZERO-HOUR-FULL-EXPORT.inventory.json'
    ) {
      const exportFileName = normalized.slice(1);
      const exportAbs = path.resolve(__dirname, '../..', exportFileName);
      if (fs.existsSync(exportAbs) && fs.statSync(exportAbs).isFile()) {
        const stat = fs.statSync(exportAbs);
        const isTarGz = exportFileName.endsWith('.tar.gz');
        res.statusCode = 200;
        res.setHeader('Content-Type', isTarGz ? 'application/gzip' : 'application/json; charset=utf-8');
        res.setHeader('Content-Length', String(stat.size));
        res.setHeader('Content-Disposition', `attachment; filename="${exportFileName}"`);
        res.setHeader('Cache-Control', 'no-store');
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        fs.createReadStream(exportAbs).pipe(res);
        return;
      }
    }

    const isExplicitCs2go = normalized.startsWith('/cs2go-assets/');
    const isCsgoRankIcons = normalized.startsWith('/csgo-rank-icons/');
    const isAssetNamespace = /^\/(models|audio|skins|ui|icons|fonts|maps|textures|effects|licenses|brand|basis)\//.test(
      normalized
    );
    let rel: string | null = null;
    let clientPublicRel: string | null = null;
    let candidate: string | null = null;
    let existsInClientPublic = false;

    if (isCsgoRankIcons) {
      const rankRel = normalized.slice(1); // starts with csgo-rank-icons/...
      const clientRankAbs = path.join(CLIENT_PUBLIC_DIR, rankRel);
      const repoRootRankDir = path.resolve(__dirname, '../../csgo-rank-icons');
      const repoRankAbs = path.resolve(__dirname, '../..', rankRel);
      if (
        clientRankAbs.startsWith(CLIENT_PUBLIC_DIR) &&
        fs.existsSync(clientRankAbs) &&
        fs.statSync(clientRankAbs).isFile()
      ) {
        candidate = clientRankAbs;
      } else if (
        repoRankAbs.startsWith(repoRootRankDir) &&
        fs.existsSync(repoRankAbs) &&
        fs.statSync(repoRankAbs).isFile()
      ) {
        candidate = repoRankAbs;
      } else {
        // On-demand fallback from EldarJamiyev/GARAM main branch
        const rawRankUrl = `https://raw.githubusercontent.com/EldarJamiyev/GARAM/main/${rankRel
          .split('/')
          .map(encodeURIComponent)
          .join('/')}`;
        const ext = path.extname(rankRel).toLowerCase();
        const mime = MIME_TYPES[ext] ?? 'application/octet-stream';
        void fetch(rawRankUrl, { redirect: 'follow' })
          .then(async (resp) => {
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            const buf = Buffer.from(await resp.arrayBuffer());
            if (repoRankAbs.startsWith(repoRootRankDir)) {
              try {
                fs.mkdirSync(path.dirname(repoRankAbs), { recursive: true });
                fs.writeFileSync(repoRankAbs, buf);
              } catch {
                // Ignore disk cache errors
              }
            }
            if (!res.writableEnded) {
              res.statusCode = 200;
              res.setHeader('Content-Type', mime);
              res.setHeader('Content-Length', String(buf.length));
              res.setHeader('Cache-Control', 'public, max-age=3600');
              res.end(buf);
            }
          })
          .catch(() => {
            if (!res.writableEnded) {
              res.statusCode = 404;
              res.end('Rank icon not found');
            }
          });
        return;
      }
    } else if (isExplicitCs2go) {
      rel = normalized.slice('/cs2go-assets/'.length).replace(/^\/+/, '');
      const abs = path.join(CS2GO_ASSETS_DIR, rel);
      if (abs.startsWith(CS2GO_ASSETS_DIR) && fs.existsSync(abs) && fs.statSync(abs).isFile()) {
        candidate = abs;
      }
    } else if (isAssetNamespace) {
      const bareRel = normalized.slice(1);
      const clientAbs = path.join(CLIENT_PUBLIC_DIR, bareRel);
      if (
        clientAbs.startsWith(CLIENT_PUBLIC_DIR) &&
        fs.existsSync(clientAbs) &&
        fs.statSync(clientAbs).isFile()
      ) {
        existsInClientPublic = true;
      } else {
        const assetAbs = path.join(CS2GO_ASSETS_DIR, bareRel);
        if (assetAbs.startsWith(CS2GO_ASSETS_DIR) && fs.existsSync(assetAbs) && fs.statSync(assetAbs).isFile()) {
          candidate = assetAbs;
        } else if (getClientPublicManifest()?.has(bareRel)) {
          clientPublicRel = bareRel;
        } else if (getZipIndex()?.files[bareRel]) {
          rel = bareRel;
        }
      }
    }

    if (candidate) {
      const ext = path.extname(candidate).toLowerCase();
      const mime = MIME_TYPES[ext] ?? 'application/octet-stream';
      const stat = fs.statSync(candidate);
      res.statusCode = 200;
      res.setHeader('Content-Type', mime);
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('Cache-Control', 'public, max-age=3600');
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(candidate).pipe(res);
      return;
    }

    if (clientPublicRel) {
      const ext = path.extname(clientPublicRel).toLowerCase();
      const mime = MIME_TYPES[ext] ?? 'application/octet-stream';
      const expectedSize = getClientPublicManifest()?.get(clientPublicRel) ?? 0;
      if (req.method === 'HEAD') {
        res.statusCode = 200;
        res.setHeader('Content-Type', mime);
        if (expectedSize > 0) res.setHeader('Content-Length', String(expectedSize));
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.end();
        return;
      }
      void materializeClientPublicAsset(clientPublicRel)
        .then((buf) => {
          if (res.writableEnded) return;
          res.statusCode = 200;
          res.setHeader('Content-Type', mime);
          res.setHeader('Content-Length', String(buf.length));
          res.setHeader('Cache-Control', 'public, max-age=3600');
          res.end(buf);
        })
        .catch((err) => {
          console.warn(
            `[garam-assets] Failed to fetch ${clientPublicRel}:`,
            err instanceof Error ? err.message : err
          );
          if (!res.writableEnded) {
            res.statusCode = 502;
            res.end('Upstream client asset fetch failed');
          }
        });
      return;
    }

    if (rel) {
      const entry = getZipIndex()?.files[rel];
      if (entry) {
        const ext = path.extname(rel).toLowerCase();
        const mime = MIME_TYPES[ext] ?? 'application/octet-stream';
        if (req.method === 'HEAD') {
          res.statusCode = 200;
          res.setHeader('Content-Type', mime);
          res.setHeader('Content-Length', String(entry[3]));
          res.setHeader('Cache-Control', 'public, max-age=3600');
          res.end();
          return;
        }
        void materializeCs2goAsset(rel, entry)
          .then((buf) => {
            if (res.writableEnded) return;
            res.statusCode = 200;
            res.setHeader('Content-Type', mime);
            res.setHeader('Content-Length', String(buf.length));
            res.setHeader('Cache-Control', 'public, max-age=3600');
            res.end(buf);
          })
          .catch((err) => {
            console.warn(`[cs2go-assets] Failed to stream ${rel}:`, err instanceof Error ? err.message : err);
            if (!res.writableEnded) {
              res.statusCode = 502;
              res.end('Upstream cs2go-assets-v1 fetch failed');
            }
          });
        return;
      }
    }

    if (isExplicitCs2go || (isAssetNamespace && !existsInClientPublic)) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Asset not found');
      return;
    }

    next();
  });
}

function serveCs2goAssetsPlugin(): Plugin {
  return {
    name: 'garam-serve-cs2go-assets',
    configureServer(server) {
      attachCs2goMiddleware(server);
    },
    configurePreviewServer(server) {
      attachCs2goMiddleware(server);
    },
  };
}

const API_TARGET = `http://127.0.0.1:${process.env.GARAM_SERVER_PORT || process.env.WS_PORT || 2567}`;
const EXPORT_ARCHIVE_ABS = path.resolve(__dirname, '../../GARAM-ZERO-HOUR-FULL-EXPORT.tar.gz');
const API_PROXY = {
  '/api': {
    target: API_TARGET,
    changeOrigin: false,
    timeout: 0,
    proxyTimeout: 0,
    configure(proxy: { on: (event: string, cb: (...args: unknown[]) => void) => void }) {
      proxy.on('error', (_err: unknown, reqArg: unknown, resArg: unknown) => {
        const req = reqArg as IncomingMessage;
        const res = resArg as ServerResponse;
        if (!res || res.headersSent || res.writableEnded) return;
        const reqPath = (req.url || '/').split('?')[0];
        if (
          reqPath === '/api/export/full' &&
          (req.method === 'GET' || req.method === 'HEAD') &&
          fs.existsSync(EXPORT_ARCHIVE_ABS) &&
          fs.statSync(EXPORT_ARCHIVE_ABS).isFile()
        ) {
          const stat = fs.statSync(EXPORT_ARCHIVE_ABS);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/gzip');
          res.setHeader(
            'Content-Disposition',
            'attachment; filename="GARAM-ZERO-HOUR-FULL-EXPORT.tar.gz"'
          );
          res.setHeader('Content-Length', String(stat.size));
          res.setHeader('Accept-Ranges', 'bytes');
          res.setHeader('Cache-Control', 'no-store');
          res.setHeader('X-Accel-Buffering', 'no');
          if (req.method === 'HEAD') {
            res.end();
            return;
          }
          const rs = fs.createReadStream(EXPORT_ARCHIVE_ABS, { highWaterMark: 256 * 1024 });
          rs.on('error', () => {
            if (!res.destroyed) res.destroy();
          });
          res.on('close', () => rs.destroy());
          rs.pipe(res);
          return;
        }
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'Upstream API server temporarily unavailable' }));
      });
    },
  },
  '/ws': {
    target: API_TARGET,
    ws: true,
    changeOrigin: true,
  },
  '/lobbies': {
    target: API_TARGET,
    changeOrigin: true,
  },
  '/health': {
    target: API_TARGET,
    changeOrigin: true,
  },
  '/healthz': {
    target: API_TARGET,
    changeOrigin: true,
  },
};

export default defineConfig({
  root: '.',
  publicDir: 'public',
  envPrefix: 'VITE_',
  plugins: [react(), svgr(), serveCs2goAssetsPlugin()],
  server: {
    port: 3000,
    host: '0.0.0.0',
    allowedHosts: true,
    proxy: API_PROXY,
    fs: {
      allow: [path.resolve(__dirname, '../..')],
    },
  },
  preview: {
    port: 3000,
    host: '0.0.0.0',
    allowedHosts: true,
    proxy: API_PROXY,
  },
  resolve: {
    dedupe: ['three'],
    alias: {
      '@garam/shared': path.resolve(__dirname, '../shared/src'),
      '@lexogrine-hud': path.resolve(__dirname, '../../third_party/cs2-react-hud/src'),
      'noclip-rust-support': path.resolve(__dirname, 'src/render/shims/noclip-rust-support.ts'),
      'webm-muxer': path.resolve(__dirname, 'src/render/shims/webm-muxer.ts'),
      'uuid': path.resolve(__dirname, 'src/ui/shims/uuid-shim.ts'),
      'socket.io-client': path.resolve(__dirname, 'src/ui/shims/socket-io-shim.ts'),
      'simple-peer': path.resolve(__dirname, 'src/ui/shims/simple-peer-shim.ts'),
    },
  },
  build: {
    chunkSizeWarningLimit: 650,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const norm = id.replace(/\\/g, '/');
          if (norm.includes('node_modules/three/examples')) {
            return 'vendor-three-addons';
          }
          if (norm.includes('node_modules/three')) {
            return 'vendor-three';
          }
          if (norm.includes('node_modules/react') || norm.includes('node_modules/react-dom')) {
            return 'vendor-react';
          }
          if (norm.includes('third_party/cs2-react-hud') || norm.includes('node_modules/csgogsi')) {
            return 'lexogrine-hud';
          }
          if (norm.includes('/packages/shared/')) {
            return 'garam-shared';
          }
          return undefined;
        },
      },
    },
  },
});
