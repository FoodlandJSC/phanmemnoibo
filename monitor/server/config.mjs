import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
const envFile = fileURLToPath(new URL('../.env', import.meta.url));
// Biến đã đặt ở môi trường được ưu tiên hơn file .env.
if (existsSync(envFile)) process.loadEnvFile(envFile);

export const config = {
  target: (process.env.TARGET_URL || 'http://localhost:3000').replace(/\/$/, ''),
  databaseUrl: process.env.DATABASE_URL || '',
  token: process.env.MONITOR_TOKEN || '',
  port: Number(process.env.PORT || 5300),
  /** Mật khẩu hai tài khoản nhân viên ảo; tài khoản quản trị chỉ dùng một lần để tạo chúng. */
  staffDocsPerDay: Number(process.env.STAFF_DOCS_PER_DAY) || 50,
  staffExtraSales: Number(process.env.STAFF_EXTRA_SALES ?? 5) || 0,
  staffExtraDocsPerDay: Number(process.env.STAFF_EXTRA_DOCS_PER_DAY) || 50,
  staffPassword: process.env.STAFF_PASSWORD || 'Foodland@123',
  adminEmail: process.env.STAFF_ADMIN_EMAIL || 'admin@example.com',
  adminPassword: process.env.STAFF_ADMIN_PASSWORD || 'Foodland@123',
};
