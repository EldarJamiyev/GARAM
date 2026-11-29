import { defineConfig, type Plugin, type ViteDevServer, type PreviewServer } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

const CLIENT_PUBLIC_DIR = path.resolve(__dirname, 'public');
const CS2GO_ASSETS_DIR = path.resolve(__dirname, '../../packages/assets/public');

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

    let candidate: string | null = null;
    if (normalized.startsWith('/cs2go-assets/')) {
      const rel = normalized.slice('/cs2go-assets/'.length);
      const abs = path.join(CS2GO_ASSETS_DIR, rel);
      if (abs.startsWith(CS2GO_ASSETS_DIR) && fs.existsSync(abs) && fs.statSync(abs).isFile()) {
        candidate = abs;
      }
    } else if (
      /^\/(models|audio|skins|ui|icons|fonts|maps|textures|effects|licenses)\//.test(normalized)
    ) {
      const rel = normalized.slice(1);
      const clientAbs = path.join(CLIENT_PUBLIC_DIR, rel);
      if (!fs.existsSync(clientAbs)) {
        const assetAbs = path.join(CS2GO_ASSETS_DIR, rel);
        if (assetAbs.startsWith(CS2GO_ASSETS_DIR) && fs.existsSync(assetAbs) && fs.statSync(assetAbs).isFile()) {
          candidate = assetAbs;
        }
      }
    }

    if (!candidate) {
      next();
      return;
    }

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

export default defineConfig({
  root: '.',
  publicDir: 'public',
  envPrefix: 'VITE_',
  plugins: [serveCs2goAssetsPlugin()],
  server: {
    port: 3000,
    host: true,
    fs: {
      allow: [path.resolve(__dirname, '../..')],
    },
  },
  resolve: {
    dedupe: ['three'],
    alias: {
      '@garam/shared': path.resolve(__dirname, '../shared/src'),
    },
  },
  build: {
    chunkSizeWarningLimit: 650,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three/examples')) {
            return 'vendor-three-addons';
          }
          if (id.includes('node_modules/three')) {
            return 'vendor-three';
          }
          if (id.includes('/packages/shared/')) {
            return 'garam-shared';
          }
          return undefined;
        },
      },
    },
  },
});
