import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { client, createApp, createUser, resetDatabase } from './helpers';

let app: NestFastifyApplication;
beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN');
  await createUser('kho@example.com', 'Foodland@123', 'WAREHOUSE');
  app = await createApp();
});
afterAll(async () => {
  await app?.close();
});
async function login(email = 'admin@example.com') {
  const api = client(app);
  expect((await api.login(email, 'Foodland@123')).status).toBe(204);
  return api;
}

const expense = (voucherNo: string, date: string) => ({
  kind: 'payment', method: 'cash', voucherNo, postingDate: date, voucherDate: date, reason: 'other', reasonText: 'Chi phí',
  lines: [{ description: 'Phí', debitAccount: '642', creditAccount: '1111', amount: 500_000 }],
});

describe('khóa sổ', () => {
  it('mặc định chưa khóa; chỉ quản trị viên đổi; không khóa tới ngày chưa tới', async () => {
    const api = await login();
    const period = (await api.get('/settings/period')).body;
    expect(period.lockDate).toBeNull();
    expect(period.openingDate).toMatch(/^\d{4}-12-31$/);

    const staff = await login('kho@example.com');
    expect((await staff.get('/settings/period')).status).toBe(200);
    expect((await staff.put('/settings/period/lock', { lockDate: '2025-12-31' })).status).toBe(403);
    expect((await api.put('/settings/period/lock', { lockDate: '2999-12-31' })).status).toBe(400);
    expect((await api.put('/settings/period/lock', { lockDate: 'abc' })).status).toBe(400);
  });

  it('chứng từ trong kỳ đã khóa không thêm, sửa, xóa được; kỳ sau vẫn làm được; mở khóa thì làm lại được', async () => {
    const api = await login();
    const first = await api.post('/cash', expense('PC-A', '2025-12-20'));
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    const open = await api.post('/cash', expense('PC-B', '2026-01-05'));
    expect(open.status).toBe(201);

    const locked = await api.put('/settings/period/lock', { lockDate: '2025-12-31' });
    expect(locked.body).toMatchObject({ lockDate: '2025-12-31' });
    const audit = (await api.get('/audit-log?from=2000-01-01&to=2999-12-31')).body as { object: string; detail: string }[];
    expect(audit.find((a) => a.object === 'Khóa sổ')?.detail).toContain('31/12/2025');

    // Thêm vào kỳ đã khóa: đúng ngày khóa cũng bị chặn.
    const add = await api.post('/cash', expense('PC-C', '2025-12-31'));
    expect(add.status).toBe(400);
    expect(add.body.message).toContain('Đã khóa sổ đến ngày 31/12/2025');
    // Sửa, xóa chứng từ cũ; chuyển chứng từ mới về kỳ đã khóa.
    expect((await api.put(`/cash/${first.body.id}`, expense('PC-A', '2025-12-21'))).status).toBe(400);
    expect((await api.del(`/cash/${first.body.id}`)).status).toBe(400);
    expect((await api.put(`/cash/${open.body.id}`, expense('PC-B', '2025-12-30'))).status).toBe(400);
    // Kỳ sau không ảnh hưởng.
    expect((await api.put(`/cash/${open.body.id}`, expense('PC-B', '2026-01-06'))).status).toBe(200);
    expect((await api.post('/cash', expense('PC-D', '2026-01-07'))).status).toBe(201);
    // Đã khóa thì không đổi ngày số dư đầu kỳ.
    expect((await api.put('/settings/period/opening-date', { openingDate: '2024-12-31' })).status).toBe(403);

    expect((await api.put('/settings/period/lock', { lockDate: null })).body).toMatchObject({ lockDate: null });
    expect((await api.put(`/cash/${first.body.id}`, expense('PC-A', '2025-12-21'))).status).toBe(200);
    expect((await api.put('/settings/period/opening-date', { openingDate: '2024-12-31' })).body).toMatchObject({ openingDate: '2024-12-31' });
  });

  it('tồn kho đầu kỳ nằm trong kỳ khóa cũng không sửa được', async () => {
    const api = await login();
    await api.post('/catalog/units', { name: 'kg', description: '', isActive: true });
    await api.post('/warehouses', { code: 'K1', name: 'Kho 1' });
    const employeeId = (await api.post('/objects', { code: 'NV001', name: 'An', isEmployee: true })).body.id;
    const item = (await api.post('/items', { code: 'VT1', name: 'Hàng VT1', unit: 'kg' })).body;
    const line = { id: 'n1', receiptDate: '2025-12-31', receiptNo: 'OPN', itemId: item.id, warehouseCode: 'K1', unit: 'kg', quantity: 10, value: 1_000_000, lotNo: '', expiryDate: null };
    expect((await api.put('/opening/stock-lines', { lines: [line], performerId: employeeId })).status).toBe(204);
    await api.put('/settings/period/lock', { lockDate: '2025-12-31' });
    const again = await api.put('/opening/stock-lines', { lines: [{ ...line, quantity: 11 }], performerId: employeeId });
    expect(again.status).toBe(400);
    expect(again.body.message).toContain('Đã khóa sổ');
    await api.put('/settings/period/lock', { lockDate: null });
  });
});
