import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { client, createApp, createUser, linkEmployee, resetDatabase } from './helpers';

let app: NestFastifyApplication;
let customerId = '';
let voucherId = '';
let orderId = '';
let quoteId = '';

const range = 'from=2026-12-01&to=2026-12-31';
const password = 'Foodland@123';

beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', password, 'ADMIN');
  await createUser('ban1@example.com', password, 'SALES');
  await createUser('ban2@example.com', password, 'SALES');
  app = await createApp();
  const admin = await login('admin@example.com');
  await admin.post('/catalog/units', { name: 'kg', description: '', isActive: true });
  const nv1 = (await admin.post('/objects', { code: 'NV001', name: 'Nhân viên 1', isEmployee: true })).body.id;
  await linkEmployee('ban1@example.com', nv1);
  customerId = (await admin.post('/objects', { code: 'KH001', name: 'Khách A', isCustomer: true, province: 'Hà Nội', salesPersonId: nv1 })).body.id;
  await admin.post('/warehouses', { code: 'K1', name: 'Kho 1' });
  await admin.post('/items', { code: 'VT1', name: 'Hàng 1', unit: 'kg', type: 'goods' });
});
afterAll(async () => {
  await app?.close();
});

async function login(email: string) {
  const api = client(app);
  expect((await api.login(email, password)).status).toBe(204);
  return api;
}

const line = { itemCode: 'VT1', itemName: 'Hàng 1', unit: 'kg', warehouseCode: 'K1', quantity: 5, unitPrice: 100_000, vatRate: 8 };
const quote = { quoteNo: 'BG3001', quoteDate: '2026-12-01', customerId, customerName: 'Khách A', lines: [line] };
const order = { orderNo: 'DDH0001', orderDate: '2026-12-02', customerId: '', customerName: 'Khách A', lines: [line] };
const sale = (over: Record<string, unknown> = {}) => ({
  type: 1, isPaid: false, paymentMethod: 'cash', isIssueStock: true, voucherNo: 'B063001', cashNo: '', postingDate: '2026-12-05', voucherDate: '2026-12-05',
  issueNo: 'XK065501', issuePostingDate: '2026-12-05', issueDate: '2026-12-05', customerId, customerName: 'Khách A',
  lines: [{ ...line, waiting: true, debitAccount: '131', revenueAccount: '5111', vatAccount: '33311', costAccount: '632', inventoryAccount: '156' }],
  ...over,
});
const reportParams = { from: '2026-12-01', to: '2026-12-31', noticeDate: '2026-12-31' };

describe('tổ bán chỉ xem chứng từ bán do mình lập', () => {
  it('người lập và quản trị thấy; người cùng tổ bán khác không thấy', async () => {
    const [ban1, ban2, admin] = await Promise.all([login('ban1@example.com'), login('ban2@example.com'), login('admin@example.com')]);
    const q = await ban1.post('/quotations', { ...quote, customerId });
    expect(q.status).toBe(201);
    quoteId = q.body.id;
    const o = await ban1.post('/sales-orders', { ...order, customerId });
    expect(o.status).toBe(201);
    orderId = o.body.id;
    const v = await ban1.post('/sales-vouchers', sale());
    expect(v.status).toBe(201);
    voucherId = v.body.id;

    for (const [path, id] of [['/quotations', quoteId], ['/sales-orders', orderId], ['/sales-vouchers', voucherId]] as const) {
      expect((await ban1.get(`${path}?${range}`)).body).toHaveLength(1);
      expect((await admin.get(`${path}?${range}`)).body).toHaveLength(1);
      expect((await ban2.get(`${path}?${range}`)).body).toHaveLength(0);
      expect((await ban1.get(`${path}/${id}`)).status).toBe(200);
      expect((await ban2.get(`${path}/${id}`)).status).toBe(404);
      expect((await ban2.del(`${path}/${id}`)).status).toBe(404);
    }
    expect((await ban2.put(`/sales-vouchers/${voucherId}`, sale())).status).toBe(404);
  });

  it('các màn hình khác cũng không lộ: chọn đơn, chờ hàng, giao nhận, tham chiếu, kho, báo cáo', async () => {
    const [ban1, ban2] = await Promise.all([login('ban1@example.com'), login('ban2@example.com')]);
    const count = async (api: ReturnType<typeof client>, url: string, pick: (body: any) => unknown[] = (b) => b) => {
      const res = await api.get(url);
      expect(res.status, url).toBe(200);
      return pick(res.body).length;
    };
    for (const url of ['/sales-orders/open-lines', '/sales-orders/quote-lines']) {
      expect(await count(ban1, url), url).toBeGreaterThan(0);
      expect(await count(ban2, url), url).toBe(0);
    }
    expect(await count(ban1, '/waiting', (b) => b.lines)).toBe(1);
    expect(await count(ban2, '/waiting', (b) => b.lines)).toBe(0);
    expect(await count(ban1, '/references')).toBeGreaterThan(0);
    expect(await count(ban2, '/references')).toBe(0);
    expect(await count(ban1, `/stock-vouchers?${range}`)).toBe(1);
    expect(await count(ban2, `/stock-vouchers?${range}`)).toBe(0);

    const report = async (api: ReturnType<typeof client>) => {
      const res = await api.post('/reports/run', { id: 'salesDetail', params: reportParams });
      expect(res.status).toBe(200);
      return JSON.stringify(res.body);
    };
    expect(await report(ban1)).toContain('B063001');
    expect(await report(ban2)).not.toContain('B063001');
  });

  it('không lập chứng từ từ đơn đặt hàng của người khác', async () => {
    const [ban1, ban2] = await Promise.all([login('ban1@example.com'), login('ban2@example.com')]);
    const orderLine = (await ban1.get(`/sales-orders/${orderId}`)).body.lines[0].id;
    const base = sale({ voucherNo: 'B063002', issueNo: 'XK065502' });
    const other = await ban2.post('/sales-vouchers', { ...base, lines: [{ ...base.lines[0], salesOrderLineId: orderLine }] });
    expect(other.status).toBe(400);
    // Khách thuộc nhân viên khác nên bị chặn ngay ở khách hàng; vẫn không lập được từ đơn của người khác.
    expect(other.body.message).toMatch(/DDH0001|không thuộc danh sách khách/);
  });
  it('chứng từ lập từ đơn đặt hàng trả về số đơn ở dòng hàng', async () => {
    const ban1 = await login('ban1@example.com');
    const orderLine = (await ban1.get(`/sales-orders/${orderId}`)).body.lines[0].id;
    const base = sale({ voucherNo: 'B063003', issueNo: 'XK065503' });
    const created = await ban1.post('/sales-vouchers', { ...base, lines: [{ ...base.lines[0], salesOrderLineId: orderLine }] });
    expect(created.status).toBe(201);
    const got = await ban1.get(`/sales-vouchers/${created.body.id}`);
    expect(got.body.lines[0].salesOrder).toBe('DDH0001');
  });
});
