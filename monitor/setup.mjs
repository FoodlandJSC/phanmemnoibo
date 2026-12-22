// Cấu hình một lần: sinh MONITOR_TOKEN, ghi vào monitor/.env và backend/.env. Chạy lại không đổi mã đã có.
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const at = (p) => new URL(p, import.meta.url);
const read = (p) => (existsSync(at(p)) ? parseEnv(readFileSync(at(p), 'utf8')) : {});
const backendPath = '../backend/.env';
if (!existsSync(at(backendPath))) {
  console.error('Chưa có backend/.env. Chạy ./dev.sh một lần trước.');
  process.exit(1);
}
const backend = read(backendPath);
const own = read('.env');
const token = backend.MONITOR_TOKEN || own.MONITOR_TOKEN || randomBytes(24).toString('hex');

if (!backend.MONITOR_TOKEN) {
  appendFileSync(at(backendPath), `\n# Công cụ giám sát (thư mục monitor/). Xóa dòng này để tắt hẳn việc đo.\nMONITOR_TOKEN=${token}\n`);
  console.log('Đã thêm MONITOR_TOKEN vào backend/.env. Khởi động lại backend để có hiệu lực.');
}
const values = {
  TARGET_URL: own.TARGET_URL || `http://localhost:${backend.PORT || 3000}`,
  DATABASE_URL: own.DATABASE_URL || backend.DATABASE_URL,
  MONITOR_TOKEN: token,
  PORT: own.PORT || '5300',
};
writeFileSync(at('.env'), `${Object.entries(values).map(([k, v]) => `${k}=${v}`).join('\n')}\n`, { mode: 0o600 });
console.log('Đã ghi monitor/.env. Mở trang giám sát: pnpm start → http://localhost:' + values.PORT);
