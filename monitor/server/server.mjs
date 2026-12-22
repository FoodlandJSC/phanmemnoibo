// Máy chủ của công cụ giám sát: phục vụ giao diện, lấy số đo từ cổng đo của backend, đọc thẳng CSDL, nhận kết quả robot,
// chạy ca làm của nhân viên ảo (thư mục staff/). Tùy chọn: --staff [--hours 8] [--speed 1] để vào ca ngay khi bật.
// Chỉ nghe ở 127.0.0.1: trang này không có đăng nhập, chỉ người ngồi ở máy này mở được.
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, sep } from 'node:path';
import pg from 'pg';
import { config, ROOT } from './config.mjs';
import { runChecks } from './checks.mjs';
import { databaseStatus } from './database.mjs';
import { Shift } from '../staff/shift.mjs';

const DIST = join(ROOT, 'dist');
const DATA = join(ROOT, 'data');
const RUNS_FILE = join(DATA, 'robot-runs.json');
const pool = config.databaseUrl ? new pg.Pool({ connectionString: config.databaseUrl, max: 3, connectionTimeoutMillis: 3000 }) : null;
pool?.on('error', (error) => console.error(`CSDL: ${error.message}`));

let runs = existsSync(RUNS_FILE) ? JSON.parse(readFileSync(RUNS_FILE, 'utf8')) : [];
const saveRun = (run) => {
  const saved = { ...run, id: (runs[0]?.id ?? 0) + 1 };
  runs = [saved, ...runs].slice(0, 50);
  mkdirSync(DATA, { recursive: true });
  writeFileSync(RUNS_FILE, JSON.stringify(runs));
  return saved;
};

const shift = new Shift({
  target: config.target,
  password: config.staffPassword,
  adminEmail: config.adminEmail,
  adminPassword: config.adminPassword,
  docsPerDay: config.staffDocsPerDay,
  extraSales: config.staffExtraSales,
  extraDocsPerDay: config.staffExtraDocsPerDay,
  dataFile: join(DATA, 'staff-shift.json'),
  reconcile: pool ? () => runChecks(pool) : null,
  log: (text) => console.log(`${new Date().toLocaleTimeString('vi-VN')}  ${text}`),
});

const send = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};

/** Gọi cổng đo của backend kèm mã bí mật (mã không bao giờ tới trình duyệt). */
async function probe(res, path, method = 'GET') {
  let upstream;
  try {
    upstream = await fetch(`${config.target}/api/monitor/${path}`, { method, headers: { 'x-monitor-token': config.token }, signal: AbortSignal.timeout(8000) });
  } catch {
    return send(res, 502, { message: `Không kết nối được backend ${config.target}. Backend đang tắt hoặc treo.` });
  }
  if (upstream.status === 404) return send(res, 502, { message: 'Backend chưa bật bộ đo: đặt MONITOR_TOKEN trong backend/.env (chạy `pnpm configure`) rồi khởi động lại backend.' });
  if (upstream.status === 401) return send(res, 502, { message: 'Sai mã giám sát: MONITOR_TOKEN của monitor/.env khác backend/.env.' });
  return send(res, upstream.status, await upstream.json());
}

const readBody = (req) =>
  new Promise((resolve, reject) => {
    let text = '';
    req.on('data', (chunk) => {
      text += chunk;
      if (text.length > 1_000_000) reject(new Error('quá lớn'));
    });
    req.on('end', () => resolve(text));
    req.on('error', reject);
  });

async function data(req, res, url) {
  const name = url.pathname.slice('/data/'.length);
  if (req.method === 'GET') {
    if (name === 'config') return send(res, 200, { target: config.target });
    if (name === 'staff') return send(res, 200, shift.status());
    if (['overview', 'requests', 'routes', 'slow-queries', 'clients'].includes(name)) return probe(res, `${name}${url.search}`);
    if (name === 'robot-runs') return send(res, 200, runs);
    if (name === 'db' || name === 'checks') {
      if (!pool) return send(res, 502, { message: 'Chưa đặt DATABASE_URL trong monitor/.env.' });
      try {
        await pool.query('SELECT 1');
        return send(res, 200, name === 'db' ? await databaseStatus(pool) : await runChecks(pool));
      } catch (error) {
        return send(res, 502, { message: `Không đọc được CSDL: ${error.message || error.code}` });
      }
    }
  }
  if (req.method === 'POST') {
    // Bắt buộc JSON: trang web khác không gửi chéo được mà không bị trình duyệt chặn.
    if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return send(res, 415, { message: 'Cần application/json.' });
    if (name === 'reset') return probe(res, 'reset', 'POST');
    if (name === 'staff/start' || name === 'staff/stop') {
      try {
        const options = JSON.parse((await readBody(req)) || '{}');
        return send(res, 200, name === 'staff/start' ? await shift.start(options) : await shift.stop());
      } catch (error) {
        return send(res, 409, { message: error.message });
      }
    }
    if (name === 'robot-runs') {
      const run = JSON.parse(await readBody(req));
      if (!['smoke', 'flow', 'load'].includes(run?.kind) || !Array.isArray(run.steps)) return send(res, 400, { message: 'Dữ liệu lần chạy không hợp lệ.' });
      return send(res, 201, saveRun(run));
    }
  }
  return send(res, 404, { message: 'Không tìm thấy.' });
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' };

createServer(async (req, res) => {
  try {
    // Chỉ nhận yêu cầu gửi tới đúng localhost (chặn trang lạ trỏ tên miền về 127.0.0.1).
    const host = String(req.headers.host ?? '').replace(/:\d+$/, '');
    if (host !== 'localhost' && host !== '127.0.0.1') return send(res, 403, { message: 'Chỉ mở bằng localhost.' });
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname.startsWith('/data/')) return await data(req, res, url);
    let file = join(DIST, url.pathname);
    if (!file.startsWith(DIST + sep) || !existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html');
    if (!existsSync(file)) return send(res, 503, { message: 'Chưa dựng giao diện: chạy `pnpm start`.' });
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  } catch (error) {
    console.error(error);
    if (!res.headersSent) send(res, 500, { message: 'Lỗi công cụ giám sát.' });
  }
}).listen(config.port, '127.0.0.1', () => {
  console.log(`Trang giám sát: http://localhost:${config.port}  (theo dõi ${config.target})`);
  if (!process.argv.includes('--staff')) return;
  const option = (name) => Number(process.argv[process.argv.indexOf(`--${name}`) + 1]) || undefined;
  shift
    .start({ hours: process.argv.includes('--hours') ? option('hours') : 8, speed: process.argv.includes('--speed') ? option('speed') : 1 })
    .catch((error) => console.error(`Không vào ca được: ${error.message}`));
});

// Tắt công cụ thì hai nhân viên ảo đăng xuất trước.
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => shift.stop().finally(() => process.exit(0)));
