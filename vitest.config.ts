import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import svgr from 'vite-plugin-svgr';
import path from 'path';

export default defineConfig({
  plugins: [react(), svgr()],
  resolve: {
    alias: {
      '@garam/shared': path.resolve(__dirname, 'packages/shared/src'),
      '@lexogrine-hud': path.resolve(__dirname, 'third_party/cs2-react-hud/src'),
      'noclip-rust-support': path.resolve(
        __dirname,
        'packages/client/src/render/shims/noclip-rust-support.ts'
      ),
      'webm-muxer': path.resolve(__dirname, 'packages/client/src/render/shims/webm-muxer.ts'),
      'uuid': path.resolve(__dirname, 'packages/client/src/ui/shims/uuid-shim.ts'),
      'socket.io-client': path.resolve(
        __dirname,
        'packages/client/src/ui/shims/socket-io-shim.ts'
      ),
      'simple-peer': path.resolve(__dirname, 'packages/client/src/ui/shims/simple-peer-shim.ts'),
    },
  },
  test: {
    globals: true,
    testTimeout: 15000,
    maxWorkers: 4,
    include: ['packages/{shared,client,server}/**/*.{test,spec}.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
  },
});
