/**
 * Kiểm dữ liệu đã nạp đúng format của phần mềm: (1) mọi bản ghi mà API trả về đều qua được schema của form nhập,
 * (2) một số bản ghi mỗi loại được "mở ra rồi Lưu" qua API và đọc lại không đổi.
 *
 * Bước (2) GHI vào CSDL: chỉ chạy với máy chủ trỏ vào một BẢN SAO (xem README.md).
 * Biến môi trường: CHECK_API (vd http://127.0.0.1:3201/api), CHECK_EMAIL, CHECK_PASSWORD.
 */
import type { z } from 'zod';
import { KIND_SPECS } from '@/modules/catalog/catalog.kinds';
import { bankAccountSchema } from '@/modules/masterdata/bank-accounts.service';
import { currencySchema } from '@/modules/masterdata/currencies.service';
import { itemSchema } from '@/modules/masterdata/items.service';
import { warehouseSchema } from '@/modules/masterdata/warehouses.service';
import { objectSchema } from '@/modules/objects/objects.mapper';
import { purchaseOrderSchema } from '@/modules/purchasing/purchase-orders.service';
import { quotationSchema } from '@/modules/sales/quotations.service';
import { salesOrderSchema } from '@/modules/sales/sales-orders.service';
import { salesVoucherSchema } from '@/modules/sales/sales-vouchers.service';
import { toolSchema } from '@/modules/tools/tools.service';

const api = process.env.CHECK_API;
const email = process.env.CHECK_EMAIL;
const password = process.env.CHECK_PASSWORD;
if (!api || !email || !password) throw new Error('Đặt CHECK_API, CHECK_EMAIL, CHECK_PASSWORD.');

type Row = Record<string, any>;
let cookie = '';

async function call(method: string, path: string, body?: unknown) {
  const res = await fetch(`${api}${path}`, { method, headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const set = res.headers.getSetCookie()[0];
  if (set) cookie = set.split(';')[0]!;
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : undefined };
}

/** Lấy rải đều trong danh sách, cộng thêm các dòng đặc biệt. */
function sample(rows: Row[], special: ((r: Row) => boolean)[] = [], size = 40) {
  const step = Math.max(Math.floor(rows.length / size), 1);
  const picked = new Set(rows.filter((_, i) => i % step === 0).slice(0, size));
  for (const test of special) for (const r of rows.filter(test).slice(0, 10)) picked.add(r);
  return [...picked];
}

/** Bỏ các trường đổi theo lần lưu (mã dòng, thời điểm sửa) trước khi so. */
const stable = (value: unknown): string =>
  JSON.stringify(value, (key, v) => (['id', 'modifiedAt', 'updatedAt', 'modifiedBy', 'postedAt'].includes(key) ? undefined : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v));

function changedKeys(a: Row, b: Row) {
  return Object.keys({ ...a, ...b }).filter((k) => stable(a[k]) !== stable(b[k]));
}

/** Chỗ khác nhau đầu tiên giữa hai bản ghi, để biết trường nào đổi từ gì sang gì. */
function diff(a: unknown, b: unknown, path = ''): string[] {
  if (stable(a) === stable(b)) return [];
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    return Object.keys({ ...a, ...b }).filter((k) => k !== 'id').flatMap((k) => diff((a as Row)[k], (b as Row)[k], `${path}.${k}`)).slice(0, 8);
  }
  return [`${path}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`];
}

let failed = 0;

interface Entity {
  label: string;
  rows: Row[];
  schema: z.ZodType;
  /** Đường dẫn đọc lại một bản ghi; không có thì đọc lại cả danh sách. */
  one?: (r: Row) => string;
  list: () => Promise<Row[]>;
  put: (r: Row) => string;
  special?: ((r: Row) => boolean)[];
}

async function check({ label, rows, schema, one, list, put, special }: Entity) {
  const problems = new Map<string, number>();
  const problem = (text: string) => problems.set(text, (problems.get(text) ?? 0) + 1);
  for (const r of rows) {
    const parsed = schema.safeParse(r);
    // Danh sách đơn mua không kèm dòng hàng: phần dòng chỉ kiểm được ở bản ghi lưu thử.
    const issues = parsed.success ? [] : parsed.error.issues.filter((i) => 'lines' in r || i.path[0] !== 'lines');
    for (const issue of issues.slice(0, 3)) problem(`form: ${issue.path.filter((p) => typeof p === 'string').join('.')}: ${issue.message}`);
  }
  // Danh sách đơn hàng, chứng từ trả đủ dòng nên dùng được luôn để gửi lại.
  const picked = sample(rows, special);
  const before = new Map<Row, Row>();
  for (const r of picked) before.set(r, one ? (await call('GET', one(r))).body : r);
  for (const r of picked) {
    const res = await call('PUT', put(r), before.get(r));
    if (res.status >= 300) problem(`lưu ${res.status}: ${res.body?.message ?? ''}`);
  }
  const after = one ? undefined : new Map((await list()).map((r) => [r.id, r]));
  for (const r of picked) {
    const now = one ? (await call('GET', one(r))).body : after!.get(r.id);
    const keys = now ? changedKeys(before.get(r)!, now) : ['(mất bản ghi)'];
    if (keys.length) {
      problem(`sau khi lưu đổi: ${keys.join(', ')}`);
      if (process.env.CHECK_VERBOSE && now) console.log('      ', r.orderNo ?? r.code ?? r.id, JSON.stringify(diff(before.get(r), now)).slice(0, 600));
    }
  }
  if (problems.size) failed++;
  console.log(`${problems.size ? 'LỖI ' : 'đạt '} ${label}: ${rows.length} bản ghi, lưu thử ${picked.length}`);
  for (const [text, count] of [...problems].slice(0, 8)) console.log(`       ${count} × ${text}`);
}

const get = async (path: string) => {
  const res = await call('GET', path);
  if (res.status !== 200) throw new Error(`GET ${path}: ${res.status} ${res.body?.message ?? ''}`);
  return res.body as Row[];
};

async function simple(label: string, path: string, schema: z.ZodType, key = 'id', special?: ((r: Row) => boolean)[]) {
  const list = () => get(path);
  await check({ label, rows: await list(), schema, list, put: (r) => `${path}/${encodeURIComponent(r[key])}`, special });
}

async function documents(label: string, path: string, schema: z.ZodType) {
  const list = () => get(`${path}?from=2000-01-01&to=2030-12-31`);
  await check({ label, rows: await list(), schema, list, one: (r) => `${path}/${r.id}`, put: (r) => `${path}/${r.id}` });
}

const login = await call('POST', '/auth/login', { email, password, remember: false });
if (login.status >= 300) throw new Error(`Đăng nhập không được: ${login.status} ${login.body?.message ?? ''}`);

{
  const list = () => get('/items');
  await check({
    label: 'Vật tư, hàng hóa', rows: await list(), schema: itemSchema, list, put: (r) => `/items/${r.id}`,
    special: [(r) => r.hasImage, (r) => r.trackSpec, (r) => r.hasDiscount, (r) => r.unitConversions.length > 0, (r) => r.features, (r) => r.otherPurchasePrices.length > 0, (r) => !r.isActive],
  });
}
await simple('Khách hàng, nhà cung cấp, nhân viên', '/objects', objectSchema, 'id', [
  (r) => r.isEmployee && r.birthDate, (r) => r.isEmployee && r.bankAccounts.length > 0, (r) => r.isCustomer && r.salesPersonId, (r) => r.isVendor && r.buyerId, (r) => r.isCustomer && r.isVendor, (r) => r.deliveryPlaces.length > 0, (r) => !r.isOrganization && r.idCardNo,
]);
await simple('Kho', '/warehouses', warehouseSchema);
await simple('Tài khoản ngân hàng', '/bank-accounts', bankAccountSchema);
await simple('Loại tiền', '/currencies', currencySchema, 'id', [(r) => r.rates.length > 0]);
for (const spec of KIND_SPECS) await simple(spec.label, `/catalog/${spec.slug}`, spec.schema);
await documents('Đơn mua hàng', '/purchase-orders', purchaseOrderSchema);
await documents('Đơn đặt hàng', '/sales-orders', salesOrderSchema);
await documents('Báo giá', '/quotations', quotationSchema);
await documents('Chứng từ bán hàng', '/sales-vouchers', salesVoucherSchema);
{
  const list = () => get('/tools');
  await check({ label: 'Công cụ dụng cụ', rows: await list(), schema: toolSchema, list, one: (r) => `/tools/${r.id}`, put: (r) => `/tools/${r.id}` });
}

console.log(failed ? `\n${failed} loại dữ liệu có lỗi.` : '\nTất cả đạt.');
process.exitCode = failed ? 1 : 0;
