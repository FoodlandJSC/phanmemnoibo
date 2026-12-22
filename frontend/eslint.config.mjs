import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

// Quy tắc kiến trúc FE (xem apps/web/CLAUDE.md):
// 1. Chỉ lớp apps/web/src/shared/ui được import trực tiếp từ 'antd'.
// 2. 'shared' không phụ thuộc 'features' hoặc 'app'.
// 3. Một feature chỉ import feature khác qua index.ts của feature đó (không import sâu).
// 4. 'features' không import 'app'.

const noAntdPath = {
  name: 'antd',
  message: 'Import từ "@/shared/ui" thay vì import trực tiếp "antd".',
};
const noAntdSubpath = {
  group: ['antd/*'],
  message: 'Import từ "@/shared/ui" thay vì import trực tiếp "antd".',
};
const noUpward = {
  group: ['@/features', '@/features/**', '@/app', '@/app/**'],
  message: '"shared" không được phụ thuộc "features" hoặc "app".',
};
const noDeepFeatureImport = {
  group: ['@/features/*/*/*'],
  message: 'Chỉ import feature khác qua index.ts của nó (ví dụ "@/features/catalog/items").',
};
const noAppFromFeature = {
  group: ['@/app', '@/app/**'],
  message: '"features" không được import "app".',
};

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', '**/.wrangler/**', 'apps/web/functions/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
    },
  },
  {
    // Toàn bộ mã web, trừ lớp shared/ui: cấm import trực tiếp antd.
    files: ['apps/web/src/**/*.{ts,tsx}'],
    ignores: ['apps/web/src/shared/ui/**'],
    rules: {
      'no-restricted-imports': ['error', { paths: [noAntdPath], patterns: [noAntdSubpath] }],
    },
  },
  {
    files: ['apps/web/src/shared/**/*.{ts,tsx}'],
    ignores: ['apps/web/src/shared/ui/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: [noAntdPath], patterns: [noAntdSubpath, noUpward] },
      ],
    },
  },
  {
    files: ['apps/web/src/shared/ui/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [noUpward] }],
    },
  },
  {
    files: ['apps/web/src/features/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [noAntdPath],
          patterns: [noAntdSubpath, noDeepFeatureImport, noAppFromFeature],
        },
      ],
    },
  },
);
