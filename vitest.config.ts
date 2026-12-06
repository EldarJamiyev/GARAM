import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@garam/shared': path.resolve(__dirname, 'packages/shared/src'),
      'noclip-rust-support': path.resolve(
        __dirname,
        'packages/client/src/render/shims/noclip-rust-support.ts'
      ),
      'webm-muxer': path.resolve(__dirname, 'packages/client/src/render/shims/webm-muxer.ts'),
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
