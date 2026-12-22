// Robot kiểm thử tự động: đăng nhập như người dùng thật rồi thao tác qua API của backend đang chạy.
// Thuộc công cụ riêng (thư mục monitor/); đối soát số liệu và hiển thị kết quả đi qua máy chủ giám sát (`pnpm start`).
//
//   node robot/robot.mjs smoke                      đọc mọi danh sách, báo cáo, chạy đối soát số liệu (không ghi dữ liệu)
//   node robot/robot.mjs flow --allow-write         một vòng nghiệp vụ đầy đủ: mua, bán, trả hàng, thu, chi; kiểm số; rồi dọn
//   node robot/robot.mjs load --users 20 --seconds 60                kiểm tải đọc: nhiều người dùng đồng thời
//   node robot/robot.mjs load --users 20 --seconds 60 --allow-write  kiểm tải có ghi: thêm và xóa phiếu chi cùng lúc
//   node robot/robot.mjs all --allow-write          smoke, flow rồi load
//
// Tùy chọn: --url http://localhost:3000   --email ...   --password ...   --no-report (không gửi kết quả lên trang giám sát)
//           --max-ms 2000 (ngưỡng p95 coi là chậm)   --think 400 (thời gian nghỉ giữa các thao tác, ms)
// Biến môi trường: ROBOT_URL (mặc định TARGET_URL trong monitor/.env), ROBOT_EMAIL, ROBOT_PASSWORD.
//
// AN TOÀN: lệnh ghi dữ liệu (flow, load --allow-write) tạo dữ liệu mã "ROBOT-" rồi xóa đi, nhưng vẫn để lại dấu vết trong
// nhật ký và làm nhảy số chứng từ. Chạy trên CSDL thử hoặc bản sao, không chạy trên CSDL đang dùng thật.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../server/config.mjs';

const args = process.argv.slice(2);
const command = args[0] && !args[0].startsWith('--') ? args[0] : 'smoke';
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name) => args.includes(`--${name}`);

const URL_BASE = (opt('url', process.env.ROBOT_URL ?? config.target)).replace(/\/$/, '');
/** Máy chủ giám sát (công cụ này), không phải phần mềm. */
const MONITOR = `http://localhost:${config.port}`;
const BASE = `${URL_BASE}/api`;
const EMAIL = opt('email', process.env.ROBOT_EMAIL ?? 'admin@example.com');
const PASSWORD = opt('password', process.env.ROBOT_PASSWORD ?? 'Foodland@123');
const ALLOW_WRITE = flag('allow-write');
const MAX_MS = Number(opt('max-ms', '2000'));
const THINK = Number(opt('think', '400'));

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = iso(new Date());
const yearStart = `${new Date().getFullYear()}-01-01`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (n) => Math.floor(Math.random() * n);
const stamp = Date.now().toString(36).toUpperCase();

/** Một phiên làm việc: giữ cookie, đo thời gian từng lời gọi. */
class Session {
  cookie = '';
  async call(method, path, body) {
    const started = performance.now();
    let status = 0;
    let text = '';
    try {
      const res = await fetch(`${BASE}${path}`, {
        method,
        headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(this.cookie ? { cookie: this.cookie } : {}), 'x-computer-name': 'Robot kiem thu' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      status = res.status;
      const set = res.headers.get('set-cookie');
      if (set) this.cookie = set.split(';')[0];
      text = await res.text();
    } catch (error) {
      text = `Không kết nối được: ${error.cause?.code ?? error.message}`;
    }
    const ms = Math.round((performance.now() - started) * 10) / 10;
    let data;
    try {
      data = text ? JSON.parse(text) : undefined;
    } catch {
      data = text;
    }
    return { ok: status >= 200 && status < 300, status, ms, data, error: status >= 200 && status < 300 ? '' : `HTTP ${status || '—'} ${(data?.message ?? text ?? '').toString().slice(0, 200)}` };
  }
  get = (p) => this.call('GET', p);
  post = (p, b) => this.call('POST', p, b);
  put = (p, b) => this.call('PUT', p, b);
  del = (p) => this.call('DELETE', p);
  async login() {
    const r = await this.post('/auth/login', { email: EMAIL, password: PASSWORD, remember: false });
    if (!r.ok) throw new Error(`Đăng nhập thất bại (${r.error})`);
    return r;
  }
}

/** Gọi máy chủ giám sát; trả null nếu chưa bật. */
async function monitor(path, method = 'GET', body) {
  try {
    const res = await fetch(`${MONITOR}/data/${path}`, { method, headers: method === 'GET' ? {} : { 'content-type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
    const data = await res.json().catch(() => undefined);
    return { ok: res.ok, data, message: data?.message ?? '' };
  } catch {
    return null;
  }
}

/** Máy chủ giám sát có đang theo dõi đúng backend mà robot đang thử không (nếu không thì số đối soát là của CSDL khác). */
let sameTarget;
async function monitoring() {
  if (sameTarget === undefined) {
    const r = await monitor('config');
    sameTarget = !r ? 'chưa bật trang giám sát (pnpm start)' : r.data?.target === URL_BASE ? '' : `trang giám sát đang theo dõi ${r.data?.target}, không phải ${URL_BASE}`;
  }
  return sameTarget;
}

/** Chạy đối soát số liệu; không chạy được thì tính là một bước lỗi (vì số chưa được xác nhận). */
async function reconcile(run, title) {
  const why = await monitoring();
  if (why) {
    run.add(title, false, 0, why);
    return null;
  }
  const started = performance.now();
  const r = await monitor('checks');
  const ms = performance.now() - started;
  run.add(title, !!r?.ok, ms, r?.ok ? '' : (r?.message ?? 'không gọi được'));
  return r?.ok ? r.data : null;
}

/** Ghi kết quả từng bước và in ra màn hình. */
class Run {
  steps = [];
  startedAt = new Date();
  constructor(kind) {
    this.kind = kind;
    console.log(`\n=== ${{ smoke: 'Kiểm tra đọc (smoke)', flow: 'Vòng nghiệp vụ', load: 'Kiểm tải' }[kind]} → ${URL_BASE} ===`);
  }
  add(name, ok, ms, detail = '') {
    this.steps.push({ name, ok, ms: Math.round(ms * 10) / 10, ...(detail ? { detail } : {}) });
    console.log(`${ok ? '  ✔' : '  ✘'} ${name.padEnd(58)} ${String(Math.round(ms)).padStart(6)} ms${detail ? `  ${detail}` : ''}`);
  }
  /** Bước kiểm tra một lời gọi API; chậm hơn ngưỡng thì ghi chú nhưng chưa tính là lỗi. */
  api(name, r, extra = '') {
    const slow = r.ms > MAX_MS ? `chậm (> ${MAX_MS} ms)` : '';
    this.add(name, r.ok, r.ms, [r.ok ? '' : r.error, slow, extra].filter(Boolean).join('; '));
    return r;
  }
  /** Bước so sánh số liệu. */
  expect(name, actual, expected) {
    const ok = typeof expected === 'number' ? Math.abs(actual - expected) < 0.5 : actual === expected;
    this.add(name, ok, 0, ok ? `= ${actual}` : `được ${actual}, cần ${expected}`);
    return ok;
  }
  async finish(summary = {}) {
    const passed = this.steps.filter((s) => s.ok).length;
    const failed = this.steps.length - passed;
    const result = { kind: this.kind, target: URL_BASE, startedAt: this.startedAt.toISOString(), durationMs: Date.now() - this.startedAt.getTime(), passed, failed, steps: this.steps.slice(0, 500), summary };
    console.log(`→ ${passed} đạt, ${failed} lỗi, ${(result.durationMs / 1000).toFixed(1)} giây`);
    if (!flag('no-report')) {
      const r = await monitor('robot-runs', 'POST', result);
      console.log(r?.ok ? `  (kết quả đã lên ${MONITOR}, tab Robot kiểm thử)` : `  (không gửi được kết quả lên trang giám sát: ${r?.message || 'chưa bật, chạy pnpm start'})`);
    }
    return result;
  }
}

/** Mã báo cáo lấy từ file phân quyền báo cáo nếu chạy trong mã nguồn; không có thì dùng danh sách ngắn. */
function reportIds() {
  try {
    const text = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../backend/src/modules/reports/reports.access.ts'), 'utf8');
    const ids = [...text.matchAll(/\[\s*(?:BOOKS|\[[^\]]*\]),\s*'([^']+)'\s*\]/g)].flatMap((m) => m[1].split(' '));
    if (ids.length > 20) return [...new Set(ids)];
  } catch {
    /* chạy ngoài mã nguồn */
  }
  return ['trialBalance', 'balanceSheet', 'incomeStatement', 'generalJournal', 'salesSummary', 'salesDetail', 'purchaseSummary', 'stockSummary', 'stockDetail', 'summary', 'aging', 'payableSummary', 'cashLedger', 'bankLedger'];
}

/** Tham số đủ như giao diện gửi lên; các trường còn lại backend tự lấy mặc định. */
const REPORT_PARAMS = { from: yearStart, to: today, noticeDate: today };

const LISTS = [
  '/auth/session', '/references', '/settings/period', '/roles', '/users', '/warehouses', '/items', '/objects', '/objects/partners', '/accounts', '/bank-accounts', '/currencies',
  '/catalog/units', '/catalog/departments', '/catalog/partner-groups', '/catalog/item-categories', '/catalog/banks', '/catalog/expense-items',
  `/sales-vouchers?from=${yearStart}&to=${today}`, `/purchase-vouchers?from=${yearStart}&to=${today}`, `/sales-orders?from=${yearStart}&to=${today}`, `/purchase-orders?from=${yearStart}&to=${today}`,
  `/quotations?from=${yearStart}&to=${today}`, `/sales-returns?from=${yearStart}&to=${today}`, `/purchase-returns?from=${yearStart}&to=${today}`,
  `/cash?method=cash&from=${yearStart}&to=${today}`, `/cash?method=bank&from=${yearStart}&to=${today}`, `/debts/receivable?asOf=${today}`, `/debts/payable?asOf=${today}`,
  '/stock-counts', '/cash-counts', '/tools', '/delivery/shipments', '/delivery/arrivals', '/opening/overview', '/opening/check', '/opening/stock-lines', '/reports/options',
];

async function smoke() {
  const run = new Run('smoke');
  const s = new Session();
  const login = await s.login().then((r) => r, (e) => ({ ok: false, ms: 0, error: e.message }));
  run.api('Đăng nhập', login);
  if (!login.ok) return run.finish();

  for (const path of LISTS) run.api(`GET ${path.split('?')[0]}`, await s.get(path));

  const ids = reportIds();
  const failures = [];
  const slow = [];
  let totalMs = 0;
  for (const id of ids) {
    const r = await s.post('/reports/run', { id, params: REPORT_PARAMS });
    totalMs += r.ms;
    if (!r.ok) failures.push([id, r]);
    else if (r.ms > MAX_MS) slow.push(`${id} ${Math.round(r.ms)} ms`);
  }
  for (const [id, r] of failures.slice(0, 10)) run.api(`Báo cáo ${id}`, r);
  run.add(`Chạy ${ids.length} báo cáo`, failures.length === 0, totalMs, [failures.length ? `${failures.length} lỗi${failures.length > 10 ? ' (chỉ hiện 10)' : ''}` : 'không lỗi', slow.length ? `chậm: ${slow.join(', ')}` : ''].filter(Boolean).join('; '));

  const checks = await reconcile(run, 'Đối soát số liệu');
  if (checks) {
    for (const c of checks) if (c.status !== 'info') run.add(`Khớp: ${c.title}`, c.status === 'ok' || c.status === 'warn', c.ms, c.status === 'ok' ? '' : c.summary);
  }
  return run.finish({ 'Số danh sách': LISTS.length, 'Số báo cáo': ids.length });
}

async function flow() {
  const run = new Run('flow');
  if (!ALLOW_WRITE) {
    console.log('  Lệnh này ghi dữ liệu. Thêm --allow-write để xác nhận đang chạy trên CSDL thử.');
    run.add('Cần --allow-write', false, 0);
    return run.finish();
  }
  const s = new Session();
  const login = await s.login().then((r) => r, (e) => ({ ok: false, ms: 0, error: e.message }));
  if (!run.api('Đăng nhập', login).ok) return run.finish();

  const cleanup = []; // làm sau cùng, theo thứ tự ngược
  const later = (name, path) => cleanup.unshift([name, path]);
  const code = (p) => `ROBOT-${p}-${stamp}`;
  try {
    // Danh mục
    const warehouses = (await s.get('/warehouses')).data ?? [];
    let warehouseCode = warehouses[0]?.code;
    if (!warehouseCode) {
      warehouseCode = code('KHO').slice(0, 20);
      const r = run.api('Tạo kho', await s.post('/warehouses', { code: warehouseCode, name: 'Kho robot' }));
      if (!r.ok) throw new Error('dừng');
      later('Xóa kho', `/warehouses/${r.data.id}`);
    }
    const units = (await s.get('/catalog/units')).data ?? [];
    const unit = units[0]?.name ?? 'kg';
    if (!units.length) await s.post('/catalog/units', { name: unit, description: '', isActive: true });

    // Danh mục của robot dùng lại giữa các lần chạy (không xóa được: bảng giá theo khách giữ lại sau khi xóa chứng từ).
    const ensure = async (label, path, wanted, body) => {
      const found = ((await s.get(path)).data ?? []).find((x) => x.code === wanted);
      if (found) return found;
      const r = run.api(`Tạo ${label}`, await s.post(path, body));
      if (!r.ok) throw new Error('dừng');
      return r.data;
    };
    const supplierData = await ensure('nhà cung cấp', '/objects', 'ROBOT-NCC', { code: 'ROBOT-NCC', name: 'Robot - nhà cung cấp', isVendor: true, groupCodes: [], address: 'Robot', creditDays: 30 });
    const customerData = await ensure('khách hàng', '/objects', 'ROBOT-KH', { code: 'ROBOT-KH', name: 'Robot - khách hàng', isCustomer: true, groupCodes: [], address: 'Robot', creditDays: 30 });
    const itemCode = 'ROBOT-HH';
    const itemData = await ensure('hàng hóa', '/items', itemCode, { code: itemCode, name: 'Robot - hàng thử', unit, type: 'goods', categoryCodes: [], warehouseCode, inventoryAccount: '156', revenueAccount: '5111', purchasePrice: 10_000, salePrice1: 15_000, vatRate: 8, minStock: 0 });
    const supplier = { data: supplierData };
    const customer = { data: customerData };
    const item = { data: { ...itemData, name: itemData.name ?? 'Robot - hàng thử' } };
    run.add('Danh mục robot (nhà cung cấp, khách hàng, hàng hóa)', true, 0, 'dùng lại giữa các lần chạy');

    // Mua 100 x 10.000, thuế 8%, chưa thanh toán
    const purchaseNumbers = (await s.get('/purchase-vouchers/next-numbers')).data;
    const purchase = run.api('Lập chứng từ mua 100 × 10.000 (thuế 8%)', await s.post('/purchase-vouchers', {
      type: 'stock', isPaid: false, paymentMethod: 'cash', invoiceMode: 'none', voucherNo: purchaseNumbers.voucherNo, postingDate: today, voucherDate: today,
      supplierId: supplier.data.id, supplierName: supplier.data.name, description: 'Robot mua hàng', currencyCode: 'VND', exchangeRate: 1, shippingFee: 0,
      lines: [{ itemCode, itemName: item.data.name, unit, warehouseCode, debitAccount: '156', creditAccount: '331', quantity: 100, unitPrice: 10_000, vatRate: 8, lotNo: `R${stamp}`, expiryDate: null }],
    }));
    if (!purchase.ok) throw new Error('dừng');
    later('Xóa chứng từ mua', `/purchase-vouchers/${purchase.data.id}`);

    const lotsOf = async () => ((await s.get(`/stock/lots?itemCode=${encodeURIComponent(itemCode)}`)).data ?? []);
    const lot = (await lotsOf())[0];
    run.expect('Tồn kho sau khi mua', lot?.remaining ?? 0, 100);
    if (!lot) throw new Error('dừng');
    const payable = (await s.get(`/debts/payable?asOf=${today}`)).data ?? [];
    const owed = payable.find((d) => String(d.partnerId ?? d.id) === String(supplier.data.id));
    run.expect('Công nợ phải trả nhà cung cấp (100 × 10.000 × 1,08)', owed ? Number(owed.balance ?? owed.outstanding ?? owed.closing ?? 0) : 0, 1_080_000);

    // Bán 30 x 15.000, thuế 8%, chưa thu tiền
    const saleNumbers = (await s.get('/sales-vouchers/next-numbers')).data;
    const sale = run.api('Lập chứng từ bán 30 × 15.000 (thuế 8%)', await s.post('/sales-vouchers', {
      type: 1, isPaid: false, paymentMethod: 'cash', isIssueStock: true, withInvoice: false, isInvoiced: false, voucherNo: saleNumbers.voucherNo, cashNo: '',
      postingDate: today, voucherDate: today, issueNo: saleNumbers.issueNo, issuePostingDate: today, issueDate: today, customerId: customer.data.id, customerName: customer.data.name,
      salesPersonId: null, address: 'Robot', description: 'Robot bán hàng', currencyCode: 'VND', exchangeRate: 1,
      lines: [{ itemCode, itemName: item.data.name, unit, quantity: 30, unitPrice: 15_000, vatRate: 8, warehouseCode, lotId: lot.id, debitAccount: '131', revenueAccount: '5111', vatAccount: '33311', costAccount: '632', inventoryAccount: '156' }],
    }));
    if (!sale.ok) throw new Error('dừng');
    later('Xóa chứng từ bán', `/sales-vouchers/${sale.data.id}`);
    run.expect('Tồn kho sau khi bán', (await lotsOf())[0]?.remaining ?? 0, 70);
    const receivable = (await s.get(`/debts/receivable?asOf=${today}`)).data ?? [];
    const due = receivable.find((d) => String(d.partnerId ?? d.id) === String(customer.data.id));
    run.expect('Công nợ phải thu khách hàng (30 × 15.000 × 1,08)', due ? Number(due.balance ?? due.outstanding ?? due.closing ?? 0) : 0, 486_000);

    // Khách trả lại 5 cái
    const returnNumbers = (await s.get('/sales-returns/next-numbers')).data;
    const line = sale.data.lines[0];
    const ret = run.api('Khách trả lại 5, trừ vào công nợ', await s.post('/sales-returns', {
      type: 1, settlement: 'offsetDebt', isStockIn: true, priceMode: 'fromIssue', customerId: customer.data.id, customerName: customer.data.name, postingDate: today, voucherDate: today,
      debitNo: returnNumbers.debitNo, receiptNo: returnNumbers.receiptNo, currencyCode: 'VND', exchangeRate: 1, description: 'Robot trả hàng',
      lines: [{ itemCode, itemName: item.data.name, unit, quantity: 5, unitPrice: 15_000, vatRate: 8, returnAccount: '5212', settleAccount: '131', vatAccount: '33311', salesVoucherLineId: line.id, warehouseCode, inventoryAccount: '156', costAccount: '632', unitCost: 10_800 }],
    }));
    if (ret.ok) {
      later('Xóa phiếu trả hàng', `/sales-returns/${ret.data.id}`);
      run.expect('Tồn kho sau khi nhận hàng trả lại', (await lotsOf()).reduce((t, l) => t + l.remaining, 0), 75);
    }

    // Thu nợ khách, trả nợ nhà cung cấp
    const docs = (await s.get(`/cash/settle-docs?kind=receipt&asOf=${today}&partnerId=${customer.data.id}`)).data ?? [];
    if (docs[0]) {
      const settled = run.api('Thu tiền khách theo chứng từ', await s.post('/cash/settle', { kind: 'receipt', method: 'cash', partnerId: customer.data.id, date: today, total: docs[0].outstanding, employeeId: null, items: [{ docKind: docs[0].docKind, docId: docs[0].docId, voucherNo: docs[0].voucherNo, amount: docs[0].outstanding, discount: 0 }] }));
      if (settled.ok && settled.data?.id) later('Xóa phiếu thu', `/cash/${settled.data.id}`);
    } else run.add('Thu tiền khách theo chứng từ', false, 0, 'không thấy chứng từ cần thu');
    const bills = (await s.get(`/cash/settle-docs?kind=payment&asOf=${today}&partnerId=${supplier.data.id}`)).data ?? [];
    if (bills[0]) {
      const paid = run.api('Chi tiền trả nhà cung cấp', await s.post('/cash/settle', { kind: 'payment', method: 'cash', partnerId: supplier.data.id, date: today, total: bills[0].outstanding, employeeId: null, items: [{ docKind: bills[0].docKind, docId: bills[0].docId, voucherNo: bills[0].voucherNo, amount: bills[0].outstanding, discount: 0 }] }));
      if (paid.ok && paid.data?.id) later('Xóa phiếu chi', `/cash/${paid.data.id}`);
    } else run.add('Chi tiền trả nhà cung cấp', false, 0, 'không thấy chứng từ cần trả');

    // Báo cáo và đối soát sau khi có phát sinh
    run.api('Báo cáo tổng hợp bán hàng', await s.post('/reports/run', { id: 'salesSummary', params: { from: today, to: today, noticeDate: today } }));
    run.api('Báo cáo tồn kho', await s.post('/reports/run', { id: 'stockSummary', params: { from: today, to: today, noticeDate: today } }));
    run.api('Báo cáo cân đối phát sinh', await s.post('/reports/run', { id: 'trialBalance', params: { from: today, to: today, noticeDate: today } }));
    const checks = await reconcile(run, 'Đối soát số liệu sau phát sinh');
    if (checks) {
      for (const c of checks) if (c.status === 'fail') run.add(`Khớp: ${c.title}`, false, c.ms, c.summary);
      run.add('Mọi phép đối soát số liệu', checks.every((c) => c.status !== 'fail'), 0, `${checks.filter((c) => c.status === 'ok').length}/${checks.filter((c) => c.status !== 'info').length} khớp`);
    }
  } catch (error) {
    if (error.message !== 'dừng') run.add(`Lỗi bất ngờ: ${error.message}`, false, 0);
  } finally {
    // Dọn dữ liệu đã tạo, theo thứ tự ngược
    for (const [name, path] of cleanup) {
      const r = await s.del(path);
      run.add(name, r.ok, r.ms, r.ok ? '' : r.error);
    }
  }
  return run.finish();
}

const percentile = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] : 0);

async function load() {
  const users = Number(opt('users', '20'));
  const seconds = Number(opt('seconds', '60'));
  const run = new Run('load');
  if (ALLOW_WRITE) console.log('  Có ghi: mỗi người dùng lập rồi xóa phiếu chi tiền mặt.');
  const reads = [
    ['Danh sách hàng hóa', '/items'], ['Danh sách đối tượng', '/objects'], ['Danh sách chứng từ bán', `/sales-vouchers?from=${yearStart}&to=${today}`], ['Danh sách chứng từ mua', `/purchase-vouchers?from=${yearStart}&to=${today}`],
    ['Công nợ phải thu', `/debts/receivable?asOf=${today}`], ['Công nợ phải trả', `/debts/payable?asOf=${today}`], ['Sổ quỹ tiền mặt', `/cash?method=cash&from=${yearStart}&to=${today}`], ['Tồn kho (số đầu kỳ)', '/opening/stock-lines'],
  ];
  const reportList = ['salesSummary', 'stockSummary', 'trialBalance', 'incomeStatement', 'aging', 'payableSummary', 'cashLedger', 'salesDetail'];
  const stats = new Map(); // tên → { ms: [], err: 0, errors: Map }
  const record = (name, r) => {
    const e = stats.get(name) ?? { ms: [], err: 0, why: new Map() };
    e.ms.push(r.ms);
    if (!r.ok) {
      e.err++;
      const why = r.error.slice(0, 120);
      e.why.set(why, (e.why.get(why) ?? 0) + 1);
    }
    stats.set(name, e);
  };

  const sessions = [];
  for (let i = 0; i < users; i++) {
    const s = new Session();
    try {
      await s.login();
      sessions.push(s);
    } catch (error) {
      run.add(`Đăng nhập người dùng ${i + 1}`, false, 0, error.message);
    }
  }
  console.log(`  ${sessions.length}/${users} người dùng đã đăng nhập, chạy ${seconds} giây...`);
  const watching = !(await monitoring());
  if (watching) await monitor('reset', 'POST');
  const endAt = Date.now() + seconds * 1000;
  const started = Date.now();

  await Promise.all(sessions.map(async (s, n) => {
    await sleep(rnd(THINK * 2)); // lệch nhịp để không bấm cùng lúc
    while (Date.now() < endAt) {
      const roll = Math.random();
      if (ALLOW_WRITE && roll < 0.25) {
        const num = await s.get('/cash/next-number?kind=payment&method=cash');
        record('Phiếu chi: lấy số', num);
        if (num.ok) {
          const made = await s.post('/cash', { kind: 'payment', method: 'cash', voucherNo: num.data.no, postingDate: today, voucherDate: today, reason: 'other', reasonText: `ROBOT ${n}`, lines: [{ description: 'Robot kiểm tải', debitAccount: '642', creditAccount: '1111', amount: 1000 }] });
          record('Phiếu chi: lưu', made.status === 409 ? { ...made, ok: false, error: 'Trùng số chứng từ (hai người lấy cùng một số)' } : made);
          if (made.ok) record('Phiếu chi: xóa', await s.del(`/cash/${made.data.id}`));
        }
      } else if (roll < 0.7) {
        const [name, path] = reads[rnd(reads.length)];
        record(name, await s.get(path));
      } else {
        const id = reportList[rnd(reportList.length)];
        record(`Báo cáo ${id}`, await s.post('/reports/run', { id, params: REPORT_PARAMS }));
      }
      await sleep(THINK / 2 + rnd(THINK));
    }
  }));

  const elapsed = (Date.now() - started) / 1000;
  const all = [...stats.values()].flatMap((e) => e.ms).sort((a, b) => a - b);
  const errors = [...stats.values()].reduce((t, e) => t + e.err, 0);
  for (const [name, e] of [...stats.entries()].sort((a, b) => b[1].ms.length - a[1].ms.length)) {
    const sorted = [...e.ms].sort((a, b) => a - b);
    const p95 = percentile(sorted, 95);
    const why = [...e.why.entries()].map(([k, v]) => `${v}× ${k}`).join(' | ');
    run.add(name, e.err === 0 && p95 <= MAX_MS, p95, `${sorted.length} lần, TB ${Math.round(sorted.reduce((t, v) => t + v, 0) / sorted.length)} ms, p95 ${Math.round(p95)} ms, lớn nhất ${Math.round(sorted[sorted.length - 1])} ms${e.err ? `, ${e.err} lỗi: ${why}` : ''}`);
  }
  const overview = watching ? await monitor('overview?window=5m') : null;
  const pool = overview?.data?.db?.pool;
  const summary = {
    'Người dùng đồng thời': sessions.length,
    'Thời gian (giây)': Math.round(elapsed),
    'Tổng yêu cầu': all.length,
    'Yêu cầu/giây': Math.round((all.length / elapsed) * 10) / 10,
    'Lỗi': errors,
    'p50 (ms)': Math.round(percentile(all, 50)),
    'p95 (ms)': Math.round(percentile(all, 95)),
    'p99 (ms)': Math.round(percentile(all, 99)),
    'Lớn nhất (ms)': Math.round(all[all.length - 1] ?? 0),
    ...(pool ? { 'Kết nối CSDL tối đa 10: đang chờ': pool.waiting } : {}),
    ...(overview?.ok ? { 'Độ trễ vòng lặp Node p99 (ms)': overview.data.samples.at(-1)?.loopP99Ms ?? 0 } : {}),
  };
  console.log('\n  Tổng kết:', JSON.stringify(summary));
  return run.finish(summary);
}

const runs = { smoke, flow, load };
const list = command === 'all' ? ['smoke', 'flow', 'load'] : [command];
if (list.some((c) => !runs[c])) {
  console.error(`Lệnh không có: ${command}. Dùng: smoke, flow, load, all.`);
  process.exit(2);
}
let failed = 0;
for (const c of list) {
  try {
    const result = await runs[c]();
    failed += result.failed;
  } catch (error) {
    console.error(`Robot dừng giữa chừng: ${error.message}`);
    failed++;
  }
}
process.exit(failed ? 1 : 0);
