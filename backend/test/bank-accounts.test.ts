import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { client, createApp, createUser, resetDatabase } from './helpers';

let app: NestFastifyApplication;
beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN');
  app = await createApp();
});
afterAll(async () => {
  await app?.close();
});
async function login() {
  const api = client(app);
  expect((await api.login('admin@example.com', 'Foodland@123')).status).toBe(204);
  return api;
}
const acc = (over: Record<string, unknown> = {}) => ({ accountNumber: '0011001', bankId: 'VCB', branch: 'Hà Nội', province: 'Hà Nội', branchAddress: '1 Phố A', holder: 'FoodlandJSC', defaultFor: 'both', description: '', isActive: true, ...over });

describe('tài khoản ngân hàng', () => {
  it('thêm, đọc, sửa, ngừng theo dõi, xóa; tên ngân hàng đi theo danh mục Ngân hàng', async () => {
    const api = await login();
    await api.post('/catalog/banks', { shortName: 'VCB', fullName: 'Ngân hàng Ngoại thương', isActive: true });
    expect((await api.post('/bank-accounts', acc({ bankId: 'XXX' }))).status).toBe(400);
    const created = await api.post('/bank-accounts', acc());
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ accountNumber: '0011001', bankId: 'VCB', bankName: 'Ngân hàng Ngoại thương', branch: 'Hà Nội', holder: 'FoodlandJSC', defaultFor: 'both' });
    expect((await api.post('/bank-accounts', acc({ accountNumber: '0011001' }))).status).toBe(409);

    await api.put('/catalog/banks/VCB', { shortName: 'VCB', fullName: 'Vietcombank', isActive: true });
    expect(((await api.get('/bank-accounts')).body as { bankName: string }[])[0]!.bankName).toBe('Vietcombank');
    // Ngân hàng đang có tài khoản: không xóa, không đổi tên viết tắt (mã).
    expect((await api.del('/catalog/banks/VCB')).status).toBe(409);
    expect((await api.put('/catalog/banks/VCB', { shortName: 'VCB2', fullName: 'Vietcombank', isActive: true })).status).toBe(400);

    expect((await api.put(`/bank-accounts/${created.body.id}`, acc({ branch: 'TP HCM' }))).body.branch).toBe('TP HCM');
    expect((await api.put(`/bank-accounts/${created.body.id}/active`, { isActive: false })).status).toBe(204);
    expect((await api.del(`/bank-accounts/${created.body.id}`)).status).toBe(204);
    expect((await api.del('/catalog/banks/VCB')).status).toBe(204);
  });
});
