import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `pnpm dev` để sửa giao diện: cần `pnpm serve` chạy song song ở cổng 5300 để lấy số liệu.
export default defineConfig({
  plugins: [react()],
  server: { port: 5301, proxy: { '/data': { target: 'http://localhost:5300', changeOrigin: true } } },
});
