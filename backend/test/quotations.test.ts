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
const quote = (over: Record<string, unknown> = {}) => ({
  quoteNo: 'BG3001', quoteDate: '2026-12-01', validUntil: '2026-12-31', customerId, customerName: 'Khách A', note: 'Báo giá thử', salesPersonId: null, currencyCode: 'VND', exchangeRate: 1,
  lines: [
    { itemCode: 'VT1', itemName: 'Hàng 1', unit: 'kg', quantity: 10, unitPrice: 50_000, discountRate: 0, vatRate: 8 },
    { itemCode: 'VT1', itemName: 'Hàng 1 (khuyến mại)', unit: 'kg', quantity: 1, unitPrice: 50_000, isPromotion: true },
  ],
  ...over,
});

describe('báo giá', () => {
  it('thêm báo giá: hàng khuyến mại không tính tiền', async () => {
    const api = await login();
    expect((await api.get('/quotations/next-no')).body.quoteNo).toBe('BG3001');
    const created = await api.post('/quotations', quote());
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ quoteNo: 'BG3001', customerCode: 'KH001', validUntil: '2026-12-31' });
    expect(created.body.lines[0]).toMatchObject({ amount: 500_000, vatAmount: 40_000, isPromotion: false });
    expect(created.body.lines[1]).toMatchObject({ amount: 0, unitPrice: 0, isPromotion: true });
    expect((await api.get('/quotations/next-no')).body.quoteNo).toBe('BG3002');
  });

  it('danh sách theo ngày, kiểm tra số trùng, hiệu lực, khách hàng, mã hàng', async () => {
    const api = await login();
    expect((await api.get('/quotations?from=2026-12-01&to=2026-12-31')).body).toHaveLength(1);
    expect((await api.get('/quotations?from=2026-01-01&to=2026-11-30')).body).toHaveLength(0);
    expect((await api.post('/quotations', quote())).body.message).toBe('Số báo giá "BG3001" đã tồn tại.');
    expect((await api.post('/quotations', quote({ quoteNo: 'B2', validUntil: '2026-11-01' }))).body.message).toBe('Hiệu lực đến không được trước ngày báo giá.');
    expect((await api.post('/quotations', quote({ quoteNo: 'B3', customerId: '99999' }))).status).toBe(400);
    expect((await api.post('/quotations', quote({ quoteNo: 'B4', lines: [{ itemCode: 'XX', unit: 'kg', quantity: 1 }] }))).body.message).toContain('Mã hàng không còn tồn tại');
  });

  it('sửa, xóa; thủ kho chỉ xem', async () => {
    const api = await login();
    const id = ((await api.get('/quotations?from=2026-12-01&to=2026-12-31')).body as { id: string }[])[0]!.id;
    const edited = await api.put(`/quotations/${id}`, quote({ note: 'Đã sửa', lines: [{ itemCode: 'VT1', unit: 'kg', quantity: 2, unitPrice: 10_000 }] }));
    expect(edited.status).toBe(200);
    expect(edited.body.note).toBe('Đã sửa');
    expect(edited.body.lines).toHaveLength(1);
    const kho = await login('kho@example.com');
    expect((await kho.get(`/quotations/${id}`)).status).toBe(200);
    expect((await kho.del(`/quotations/${id}`)).status).toBe(403);
    expect((await api.del(`/quotations/${id}`)).status).toBe(204);
  });
});
