import { defineConfig } from 'tsup';

/** tsup tự dùng SWC khi tsconfig bật emitDecoratorMetadata (NestJS cần metadata này; esbuild thuần không có). */
export default defineConfig({
  entry: ['src/main.ts'],
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  clean: true,
  sourcemap: true,
  splitting: false,
  // Kiểu và hàm dùng chung viết bằng TS ở frontend/packages/shared: gộp thẳng vào bản build.
  noExternal: ['@foodland/shared'],
  banner: { js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);" },
});
