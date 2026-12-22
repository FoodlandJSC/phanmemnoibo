import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { client, createApp, createUser, linkEmployee, resetDatabase } from './helpers';

let app: NestFastifyApplication;
let customerId = '';

const password = 'Foodland@123';
const range = 'from=2026-12-01&to=2026-12-31';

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
  await admin.post('/items', { code: 'VT2', name: 'Hàng 2', unit: 'kg', type: 'goods' });
});
afterAll(async () => {
  await app?.close();
});

async function login(email: string) {
  const api = client(app);
  expect((await api.login(email, password)).status).toBe(204);
  return api;
}

const line = (code: string, quantity: number, over: Record<string, unknown> = {}) => ({ itemCode: code, itemName: code === 'VT1' ? 'Hàng 1' : 'Hàng 2', unit: 'kg', warehouseCode: 'K1', quantity, unitPrice: 100_000, vatRate: 8, ...over });

describe('lịch sử đơn đặt hàng và người lập', () => {
  it('ghi lại đơn lúc đầu đặt gì, mỗi lần sửa đổi gì, ai làm; người bán khác không xem được', async () => {
    const [ban1, ban2, admin] = await Promise.all([login('ban1@example.com'), login('ban2@example.com'), login('admin@example.com')]);
    const head = { orderNo: 'DDH0001', orderDate: '2026-12-02', customerId, customerName: 'Khách A' };
    const created = await ban1.post('/sales-orders', { ...head, lines: [line('VT1', 5)] });
    expect(created.status).toBe(201);
    const id = created.body.id as string;
    const first = created.body.lines[0];

    const edited = await ban1.put(`/sales-orders/${id}`, { ...head, lines: [{ ...line('VT1', 10, { id: first.id }) }, line('VT2', 3)] });
    expect(edited.status).toBe(200);

    const history = await ban1.get(`/sales-orders/${id}/history`);
    expect(history.status).toBe(200);
    expect(history.body).toHaveLength(2);
    // Mới nhất trước: lần sửa, rồi lần lập.
    expect(history.body[0].action).toBe('edit');
    expect(history.body[0].detail).toContain('số lượng 5 → 10');
    expect(history.body[0].detail).toContain('Thêm dòng: Hàng 2 (VT2)');
    expect(history.body[1].action).toBe('add');
    expect(history.body[1].detail).toContain('Hàng 1 (VT1): 5 kg');
    expect(history.body[0].userName).toBeTruthy();

    expect((await ban2.get(`/sales-orders/${id}/history`)).status).toBe(404);
    expect((await admin.get(`/sales-orders/${id}/history`)).body).toHaveLength(2);

    // Người lập hiện ở danh sách và chi tiết.
    const [row] = (await admin.get(`/sales-orders?${range}`)).body;
    expect(row.createdByName).toBeTruthy();
    expect(row.createdAt).toBeTruthy();
    expect((await admin.get(`/sales-orders/${id}`)).body.createdByName).toBe(row.createdByName);
  });
});
