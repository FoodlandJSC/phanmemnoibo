import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { client, createApp, createUser, resetDatabase } from './helpers';

let app: NestFastifyApplication;
beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN');
  app = await createApp();
  const api = await login();
  await api.post('/catalog/units', { name: 'kg', description: '', isActive: true });
  const supplierId = (await api.post('/objects', { code: 'NCC001', name: 'NCC A', isVendor: true })).body.id;
  await api.post('/warehouses', { code: 'K1', name: 'Kho 1' });
  await api.post('/items', { code: 'VT1', name: 'Hàng VT1', unit: 'kg' });
  await api.post('/purchase-vouchers', {
    type: 'stock', isPaid: false, paymentMethod: 'cash', invoiceMode: 'none', voucherNo: 'NK021001', postingDate: '2026-12-01', voucherDate: '2026-12-01', supplierId, supplierName: 'NCC A', description: '', currencyCode: 'VND', exchangeRate: 1, shippingFee: 0,
    lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K1', debitAccount: '156', creditAccount: '331', quantity: 10, unitPrice: 100_000, vatRate: 0, lotNo: 'L1' }],
  });
});
afterAll(async () => {
  await app?.close();
});
async function login() {
  const api = client(app);
  expect((await api.login('admin@example.com', 'Foodland@123')).status).toBe(204);
  return api;
}
const count = (over: Record<string, unknown> = {}) => ({
  countNo: 'BBKK00001', countDate: '2026-12-10', countTime: '08:30:00', toDate: '2026-12-10', warehouseCode: '', purpose: 'Định kỳ', conclusion: '', isProcessed: false,
  members: [{ id: 'm1', name: 'An', title: 'Thủ kho', represents: 'Kho' }],
  lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', warehouseCode: 'K1', unit: 'kg', bookQuantity: 10, countedQuantity: 9, goodQuantity: 9 }],
  ...over,
});

describe('kiểm kê vật tư, hàng hóa', () => {
  it('số tồn theo sổ, thêm, sửa, xóa, kiểm tra số trùng', async () => {
    const api = await login();
    expect((await api.get('/stock-counts/balances?toDate=2026-12-10&warehouses=K1')).body).toEqual({ 'VT1|K1': 10 });
    expect((await api.get('/stock-counts/balances?toDate=2026-11-30&warehouses=K1')).body).toEqual({});
    expect((await api.get('/stock-counts/next-no')).body.no).toBe('BBKK00001');
    const created = await api.post('/stock-counts', count());
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ countNo: 'BBKK00001', warehouseCode: '', isProcessed: false });
    expect(created.body.members[0].name).toBe('An');
    expect(created.body.lines[0]).toMatchObject({ itemCode: 'VT1', bookQuantity: 10, countedQuantity: 9 });
    expect((await api.post('/stock-counts', count())).status).toBe(409);
    expect((await api.post('/stock-counts', count({ countNo: 'X', toDate: '2026-12-11' }))).status).toBe(400);
    const edited = await api.put(`/stock-counts/${created.body.id}`, count({ isProcessed: true, conclusion: 'Đã xử lý' }));
    expect(edited.body).toMatchObject({ isProcessed: true, conclusion: 'Đã xử lý' });
    expect((await api.get('/stock-counts')).body).toHaveLength(1);
    expect((await api.del(`/stock-counts/${created.body.id}`)).status).toBe(204);
    expect((await api.get('/stock-counts')).body).toHaveLength(0);
  });
});
