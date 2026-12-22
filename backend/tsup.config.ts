import { defineConfig } from 'tsup';

/** tsup tự dùng SWC khi tsconfig bật emitDecoratorMetadata (NestJS cần metadata này; esbuild thuần không có). */
export default defineConfig({
  // migrate, seed và fill-province (chạy một lần trên máy chủ: node dist/db/fill-province.js) cũng được build để máy chủ chạy không cần tsx.
  // reports.worker: luồng phụ tính báo cáo, phải là file riêng cạnh main.js.
  entry: { main: 'src/main.ts', 'db/migrate': 'src/db/migrate.ts', 'db/seed': 'src/db/seed.ts', 'db/fill-province': 'src/db/fill-province.ts', 'reports.worker': 'src/modules/reports/reports.worker.ts' },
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
