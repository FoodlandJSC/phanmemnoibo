import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { client, createApp, createUser, resetDatabase } from './helpers';

let app: NestFastifyApplication;
let customerId = '';
beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN');
  await createUser('kho@example.com', 'Foodland@123', 'WAREHOUSE');
  app = await createApp();
  const api = await login();
  await api.post('/catalog/units', { name: 'kg', description: '', isActive: true });
  customerId = (await api.post('/objects', { code: 'KH001', name: 'Khách A', isCustomer: true, province: 'Hà Nội' })).body.id;
  await api.post('/items', { code: 'VT1', name: 'Hàng 1', unit: 'kg' });
});
afterAll(async () => {
  await app?.close();
});
async function login(email = 'admin@example.com') {
  const api = client(app);
  expect((await api.login(email, 'Foodland@123')).status).toBe(204);
  return api;
}
const order = (over: Record<string, unknown> = {}) => ({
  orderNo: 'DDH0001', orderDate: '2026-12-01', deliveryDate: '2026-12-05', customerId, customerName: 'Khách A', description: 'Đơn thử', currencyCode: 'VND', exchangeRate: 1,
  lines: [{ itemCode: 'VT1', itemName: 'Hàng 1', unit: 'kg', quantity: 10, unitPrice: 50_000, amount: 500_000, vatRate: 8, vatAmount: 40_000 }],
  ...over,
});

describe('đơn đặt hàng', () => {
  it('thêm đơn, số kế tiếp, trạng thái chờ giao', async () => {
    const api = await login();
    expect((await api.get('/sales-orders/next-no')).body.no).toBe('DDH0001');
    const created = await api.post('/sales-orders', order());
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ orderNo: 'DDH0001', customerCode: 'KH001', status: 'pending', totalAmount: 540_000 });
    expect(created.body.lines[0]).toMatchObject({ itemCode: 'VT1', quantity: 10, deliveredQuantity: 0 });
    expect((await api.get('/sales-orders/next-no')).body.no).toBe('DDH0002');
  });

  it('kiểm tra: số trùng, ngày giao, khách, mã hàng', async () => {
    const api = await login();
    expect((await api.post('/sales-orders', order())).status).toBe(409);
    expect((await api.post('/sales-orders', order({ orderNo: 'X', deliveryDate: '2026-11-01' }))).body.message).toBe('Ngày giao hàng không được trước ngày đơn hàng.');
    expect((await api.post('/sales-orders', order({ orderNo: 'X', customerId: '99999' }))).status).toBe(400);
    expect((await api.post('/sales-orders', order({ orderNo: 'X', lines: [{ itemCode: 'ZZ', unit: 'kg', quantity: 1 }] }))).body.message).toContain('Mã hàng không còn tồn tại');
  });

  it('danh sách theo ngày, dòng chưa giao, sửa, hủy, xóa', async () => {
    const api = await login();
    const list = (await api.get('/sales-orders?from=2026-12-01&to=2026-12-31')).body as { id: string }[];
    expect(list).toHaveLength(1);
    expect((await api.get('/sales-orders?from=2026-01-01&to=2026-11-30')).body).toHaveLength(0);
    expect((await api.get('/sales-orders/open-lines')).body[0]).toMatchObject({ orderNo: 'DDH0001', quantity: 10 });
    const id = list[0]!.id;
    const edited = await api.put(`/sales-orders/${id}`, order({ description: 'Đã sửa', lines: [{ itemCode: 'VT1', unit: 'kg', quantity: 4, unitPrice: 10_000, amount: 40_000 }] }));
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({ description: 'Đã sửa', totalAmount: 40_000 });
    const cancelled = await api.put(`/sales-orders/${id}`, order({ manualStatus: 'cancelled' }));
    expect(cancelled.body.status).toBe('cancelled');
    expect((await api.get('/sales-orders/open-lines')).body).toHaveLength(0);
    expect((await createdKho()).status).toBe(403);
    expect((await api.del(`/sales-orders/${id}`)).status).toBe(204);
    expect((await api.get(`/sales-orders/${id}`)).status).toBe(404);
  });
});

async function createdKho() {
  const kho = await login('kho@example.com');
  return kho.post('/sales-orders', order({ orderNo: 'K1' }));
}
