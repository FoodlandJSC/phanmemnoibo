import { defineConfig } from 'vitest/config';
import swc from 'unplugin-swc';
import path from 'node:path';

export default defineConfig({
  test: { include: ['test/**/*.test.ts'], globals: false, testTimeout: 20000, hookTimeout: 30000, fileParallelism: false },
  resolve: {
    alias: {
      '@foodland/shared': path.resolve('../frontend/packages/shared/src/index.ts'),
      '@': path.resolve('src'),
    },
  },
  plugins: [swc.vite({ jsc: { target: 'es2022', parser: { syntax: 'typescript', decorators: true }, transform: { legacyDecorator: true, decoratorMetadata: true } } })],
});
