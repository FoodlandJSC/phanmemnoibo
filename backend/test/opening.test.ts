import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { client, createApp, createUser, resetDatabase } from './helpers';

let app: NestFastifyApplication;
let customerId = '';
let employeeId = '';
beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN');
  app = await createApp();
  const api = await login();
  await api.post('/catalog/units', { name: 'kg', description: '', isActive: true });
  customerId = (await api.post('/objects', { code: 'KH001', name: 'Khách A', isCustomer: true, province: 'Hà Nội' })).body.id;
  employeeId = (await api.post('/objects', { code: 'NV001', name: 'An', isEmployee: true })).body.id;
  await api.post('/warehouses', { code: 'K1', name: 'Kho 1' });
  await api.post('/items', { code: 'VT1', name: 'Hàng VT1', unit: 'kg' });
});
afterAll(async () => {
  await app?.close();
});
async function login() {
  const api = client(app);
  expect((await api.login('admin@example.com', 'Foodland@123')).status).toBe(204);
  return api;
}

describe('số dư ban đầu', () => {
  it('tài khoản, công nợ theo hóa đơn, kiểm tra', async () => {
    const api = await login();
    expect((await api.put('/opening/accounts/1111', { debit: 100_000_000, credit: 0 })).status).toBe(204);
    expect((await api.put('/opening/accounts/1111', { debit: -1, credit: 0 })).status).toBe(400);
    const entries = (await api.get('/opening/partner-entries?kind=customer&accountNo=131')).body as { partnerId: string; code: string }[];
    expect(entries.map((e) => e.code)).toEqual(['KH001']);
    const detail = await api.put('/opening/partner-detail/customer/131', {
      id: 'x', partnerId: customerId, debit: 0, credit: 0, details: [],
      invoices: [{ id: 'i1', date: '2025-12-20', docNo: 'HD001', dueDate: '2026-01-20', amount: 5_000_000, outstanding: 3_500_000, prepaid: 0, employeeId }],
    });
    expect(detail.status).toBe(200);
    expect(detail.body).toMatchObject({ debit: 3_500_000, credit: 0, code: 'KH001' });
    const overview = (await api.get('/opening/overview')).body;
    expect(overview.accounts).toMatchObject([{ accountNo: '1111', debit: 100_000_000 }]);
    expect(overview.partners).toHaveLength(1);
    const check = (await api.get('/opening/check')).body;
    expect(check.debts).toEqual([]);
    // Số dư theo tài khoản 15x chưa khớp tồn kho đầu kỳ.
    await api.put('/opening/accounts/1561', { debit: 1_000_000, credit: 0 });
    expect((await api.get('/opening/check')).body.stock).toEqual([{ accountNo: '1561', ledger: 1_000_000, stock: 0 }]);
  });

  it('tồn kho đầu kỳ: lưu, đã xuất thì khóa', async () => {
    const api = await login();
    const item = (await api.get('/items')).body.find((i: { code: string }) => i.code === 'VT1');
    const line = { id: 'n1', receiptDate: '2025-12-31', receiptNo: 'OPN', itemId: item.id, warehouseCode: 'K1', unit: 'kg', quantity: 10, value: 1_000_000, lotNo: '', expiryDate: null };
    const saved = await api.put('/opening/stock-lines', { lines: [line, { ...line, id: 'n2', quantity: 5, value: 600_000 }], performerId: employeeId });
    expect(saved.body?.message ?? '').toBe('');
    expect(saved.status).toBe(204);
    const lines = (await api.get('/opening/stock-lines')).body as { id: string; receiptNo: string; quantity: number; value: number; performerId: string }[];
    expect(lines.map((l) => [l.receiptNo, l.quantity, l.value])).toEqual([['OPN', 10, 1_000_000], ['OPN-2', 5, 600_000]]);
    expect(lines[0]!.performerId).toBe(employeeId);
    expect((await api.get('/stock/overview')).body.find((r: { code: string }) => r.code === 'VT1').quantity).toBe(15);
    // Xuất kho khác từ lô đầu kỳ, rồi thử xóa lô.
    const out = await api.post('/stock-issues', { issueNo: 'XK000001', postingDate: '2026-01-05', voucherDate: '2026-01-05', reason: 'Xuất thử', lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K1', quantity: 3, lotId: lines[0]!.id, debitAccount: '642', creditAccount: '156' }] });
    if (out.status === 201) expect((await api.put('/opening/stock-lines', { lines: [lines[1]], performerId: employeeId })).status).toBe(409);
    expect((await api.put('/opening/stock-lines', { lines: [], performerId: '' })).status).toBe(400);
  });
});
