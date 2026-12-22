import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { client, createApp, createUser, resetDatabase } from './helpers';

let app: NestFastifyApplication;
let customerId = '';
const password = 'Foodland@123';
const params = { from: '2026-12-01', to: '2026-12-31', compare: 'previous' };

beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', password, 'ADMIN');
  app = await createApp();
  const admin = await login();
  await admin.post('/catalog/units', { name: 'kg', description: '', isActive: true });
  customerId = (await admin.post('/objects', { code: 'KH001', name: 'Khách A', isCustomer: true, province: 'Hà Nội' })).body.id;
  await admin.post('/warehouses', { code: 'K1', name: 'Kho 1' });
  await admin.post('/items', { code: 'VT1', name: 'Hàng 1', unit: 'kg', type: 'goods' });
});
afterAll(async () => {
  await app?.close();
});

async function login() {
  const api = client(app);
  expect((await api.login('admin@example.com', password)).status).toBe(204);
  return api;
}

describe('số liệu thống kê dùng lại bản đã nạp nhưng luôn thấy chứng từ mới lập', () => {
  it('lập chứng từ bán xong thì thống kê thấy ngay, không chờ hết hạn', async () => {
    const admin = await login();
    const before = await admin.post('/sales-stats/items', { params });
    expect(before.status).toBe(200);
    expect(before.body).toHaveLength(0);
    // Gọi lại lần nữa để bản nạp được giữ lại.
    expect((await admin.post('/sales-stats/items', { params })).body).toHaveLength(0);

    const line = { itemCode: 'VT1', itemName: 'Hàng 1', unit: 'kg', warehouseCode: 'K1', quantity: 5, unitPrice: 100_000, vatRate: 8, debitAccount: '131', revenueAccount: '5111', vatAccount: '33311', costAccount: '632', inventoryAccount: '156' };
    const made = await admin.post('/sales-vouchers', {
      type: 1, isPaid: false, paymentMethod: 'cash', isIssueStock: false, voucherNo: 'B063001', cashNo: '', postingDate: '2026-12-05', voucherDate: '2026-12-05',
      customerId, customerName: 'Khách A', lines: [line],
    });
    expect(made.status).toBe(201);
    const after = await admin.post('/sales-stats/items', { params });
    expect(after.body).toHaveLength(1);
    expect(after.body[0].code).toBe('VT1');
  });
});
