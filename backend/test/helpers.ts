import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import argon2 from 'argon2';
import pg from 'pg';
import { migrate } from '../src/db/migrate';

export const TEST_DB_URL = process.env.TEST_DATABASE_URL ?? 'postgres://pg@localhost:5544/foodland_test';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = TEST_DB_URL;
process.env.JWT_SECRET = 'khoa-kiem-thu-khong-dung-o-production-1234567890';
process.env.CORS_ORIGINS = '';

/** Xóa sạch CSDL kiểm thử rồi chạy lại mọi migration. */
export async function resetDatabase() {
  const client = new pg.Client({ connectionString: TEST_DB_URL });
  await client.connect();
  await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await client.end();
  await migrate(TEST_DB_URL);
}

export async function createUser(email: string, password: string, roleCode: string, extra: { userCode?: string; fullName?: string; status?: number } = {}) {
  const client = new pg.Client({ connectionString: TEST_DB_URL });
  await client.connect();
  await client.query(
    'INSERT INTO app_user (user_code, email, password_hash, full_name, role_code, status) VALUES ($1,$2,$3,$4,$5,$6)',
    [extra.userCode ?? email.split('@')[0]!.toUpperCase(), email, await argon2.hash(password), extra.fullName ?? 'Người Thử', roleCode, extra.status ?? 1],
  );
  await client.end();
}

/** Gắn tài khoản với nhân viên trong danh mục: tài khoản tổ bán chỉ thấy khách do nhân viên này phụ trách. */
export async function linkEmployee(email: string, employeeId: string) {
  const client = new pg.Client({ connectionString: TEST_DB_URL });
  await client.connect();
  await client.query('UPDATE app_user SET employee_id = $1 WHERE email = $2', [employeeId, email]);
  await client.end();
}

/** Tạo (hoặc lấy lại) một nhân viên trong danh mục, trả về id. */
export async function ensureEmployee(code: string, name: string): Promise<string> {
  const client = new pg.Client({ connectionString: TEST_DB_URL });
  await client.connect();
  await client.query('INSERT INTO account_object (object_code, object_name, is_employee) VALUES ($1,$2,true) ON CONFLICT (object_code) DO NOTHING', [code, name]);
  const row = await client.query('SELECT account_object_id::text AS id FROM account_object WHERE object_code = $1', [code]);
  await client.end();
  return row.rows[0].id as string;
}

/** Tạo (hoặc lấy lại) một nhóm vật tư hàng hóa trong danh mục, trả về mã. */
export async function ensureItemCategory(code: string): Promise<string> {
  const client = new pg.Client({ connectionString: TEST_DB_URL });
  await client.connect();
  await client.query("INSERT INTO catalog_entry (kind, code, name) VALUES ('ITEM_CATEGORY', $1, $2) ON CONFLICT DO NOTHING", [code, 'Nhóm thử']);
  await client.end();
  return code;
}

export async function createApp(): Promise<NestFastifyApplication> {
  const { AppModule } = await import('../src/app.module');
  const { configureApp } = await import('../src/app.setup');
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
  await configureApp(app);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

/** Gọi API kèm cookie phiên. */
export function client(app: NestFastifyApplication) {
  let cookie = '';
  let buyerId: string | null | undefined;
  /**
   * Chứng từ mua bắt buộc có NV mua hàng, người giao (nhập kho) và điều khoản thanh toán (ghi nợ). Phần lớn test không quan tâm,
   * nên helper điền sẵn các ô này khi thiếu; test kiểm tra chính các ô bắt buộc gọi `postRaw`.
   */
  let termReady = false;
  /** Điều khoản thanh toán dùng cho dữ liệu điền sẵn (tạo một lần, đã có thì bỏ qua). */
  const testTerm = async () => {
    if (!termReady) {
      await rawCall('POST', '/catalog/payment-terms', { code: 'DKTEST', name: '30 ngày (test)', creditDays: 30, discountDays: 0, discountRate: 0, isActive: true });
      termReady = true;
    }
    return 'DKTEST';
  };
  const withPurchaseDefaults = async (payload: unknown) => {
    const body = payload as Record<string, any> | undefined;
    if (!body || typeof body !== 'object' || !('lines' in body)) return payload;
    const isOrder = 'orderNo' in body;
    if (!body.buyerId) {
      if (buyerId === undefined) {
        const code = 'NVMUA-TEST';
        const made = await rawCall('POST', '/objects', { code, name: 'NV mua hàng (test)', isEmployee: true });
        buyerId = made.status === 201 ? (made.body.id as string) : ((await rawCall('GET', '/objects')).body as any[] | undefined)?.find?.((o) => o.code === code)?.id ?? null;
      }
      if (buyerId) body.buyerId = buyerId;
    }
    if (isOrder) {
      body.paymentTerm ||= await testTerm();
      body.creditDays ??= 30;
      body.supplierAddress ||= 'Hà Nội';
      body.supplierTaxCode ||= '0100000000';
      return body;
    }
    if (body.type === 'stock' && !body.deliverer) body.deliverer = 'Tài xế';
    if (!body.isPaid) {
      body.paymentTerm ??= await testTerm();
      body.creditDays ??= 30;
      body.dueDate ??= body.voucherDate ?? '2026-12-31';
    }
    return body;
  };
  /** Chứng từ bán bắt buộc có NV bán hàng, và điều khoản thanh toán khi ghi nợ; helper điền sẵn khi thiếu. */
  let seller: string | undefined;
  const withSalesDefaults = async (payload: unknown) => {
    const body = payload as Record<string, any> | undefined;
    if (!body || typeof body !== 'object' || !('lines' in body)) return payload;
    if (!body.salesPersonId) {
      // Ghi thẳng vào CSDL vì tài khoản tổ bán không có quyền thêm đối tượng.
      seller ??= await ensureEmployee('NVBAN-TEST', 'NV bán hàng (test)');
      body.salesPersonId = seller;
    }
    const credit = 'orderNo' in body || ('voucherDate' in body && 'isPaid' in body && !body.isPaid);
    if (credit) {
      body.paymentTerm ||= await testTerm();
      body.creditDays ??= 30;
      if ('voucherDate' in body) body.dueDate ??= body.voucherDate;
    }
    return body;
  };
  /** Phiếu kho và phiếu thu chi bắt buộc có diễn giải/lý do, người giao/nhận; helper điền sẵn khi thiếu. */
  const withStockCashDefaults = async (path: string, payload: unknown) => {
    const body = payload as Record<string, any> | undefined;
    if (!body || typeof body !== 'object') return payload;
    if (path === '/stock-vouchers' && 'receiptNo' in body) {
      body.description ||= 'Nhập kho (test)';
      if (body.type !== 'production') body.deliverer ||= 'Người giao';
      if (body.type === 'salesReturn') body.salesPersonId ||= await ensureEmployee('NVBAN-TEST', 'NV bán hàng (test)');
      if (body.type === 'salesReturn') body.salesReturnNo ||= 'THB-TEST';
      if (body.type === 'production') body.productionOrderNo ||= 'LSX-TEST';
    } else if (path === '/purchase-returns' && 'supplierId' in body) {
      body.buyerId ||= await ensureEmployee('NVMUA-TEST2', 'NV mua hàng (test)');
    } else if (path === '/stock-issues' && 'issueNo' in body) {
      body.receiver ||= 'Người nhận';
      body.reason ||= 'Xuất kho (test)';
    } else if (path === '/stock-transfers' && 'transferNo' in body) {
      body.description ||= 'Chuyển kho (test)';
    } else if (path === '/cash' && 'voucherNo' in body && 'kind' in body) {
      body.reasonText ||= 'Thu chi (test)';
    } else if (path === '/bank-transfers' && 'transferNo' in body) {
      body.reason ||= 'Chuyển tiền (test)';
    }
    return payload;
  };
  /** Khách hàng, nhà cung cấp bắt buộc có địa chỉ; hàng hóa bắt buộc có nhóm. Helper điền sẵn khi thiếu. */
  const withCatalogDefaults = async (path: string, payload: unknown) => {
    const body = payload as Record<string, any> | undefined;
    if (!body || typeof body !== 'object') return payload;
    if (path === '/objects' && (body.isCustomer || body.isVendor)) body.address ||= 'Số 1 đường Thử';
    if (path === '/items' && 'unit' in body && !(Array.isArray(body.categoryCodes) && body.categoryCodes.length)) body.categoryCodes = [await ensureItemCategory('NHOMTEST')];
    return payload;
  };
  const rawCall = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) => {
    return call(method, url, payload, true);
  };
  const call = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown, raw = false) => {
    if (!raw && (method === 'POST' || method === 'PUT') && ['/purchase-vouchers', '/purchase-orders'].includes(url.replace(/\/\d+$/, ''))) payload = await withPurchaseDefaults(payload);
    if (!raw && (method === 'POST' || method === 'PUT')) payload = await withCatalogDefaults(url.replace(/\/\d+$/, ''), payload);
    if (!raw && (method === 'POST' || method === 'PUT')) payload = await withStockCashDefaults(url.replace(/\/\d+$/, ''), payload);
    if (!raw && (method === 'POST' || method === 'PUT') && ['/quotations', '/sales-orders', '/sales-vouchers', '/sales-returns'].includes(url.replace(/\/\d+$/, ''))) payload = await withSalesDefaults(payload);
    const res = await app.inject({ method, url: `/api${url}`, payload: payload as object | undefined, headers: cookie ? { cookie } : {} });
    const set = res.headers['set-cookie'];
    if (set) {
      const first = (Array.isArray(set) ? set[0] : set)!.split(';')[0]!;
      cookie = first.endsWith('=') ? '' : first;
    }
    let body: unknown = undefined;
    try {
      body = res.body ? JSON.parse(res.body) : undefined;
    } catch {
      body = res.body;
    }
    return { status: res.statusCode, body: body as any, headers: res.headers };
  };
  return {
    get: (url: string) => call('GET', url),
    post: (url: string, payload?: unknown) => call('POST', url, payload),
    /** Gửi đúng như đã viết, không điền sẵn các ô bắt buộc của chứng từ mua. */
    postRaw: (url: string, payload?: unknown) => call('POST', url, payload, true),
    put: (url: string, payload?: unknown) => call('PUT', url, payload),
    del: (url: string) => call('DELETE', url),
    login: (email: string, password: string, extra: boolean | { remember?: boolean; code?: string } = false) =>
      call('POST', '/auth/login', { email, password, ...(typeof extra === 'boolean' ? { remember: extra } : { remember: false, ...extra }) }),
  };
}
