import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { TEST_DB_URL, client, createApp, createUser, resetDatabase } from './helpers';

/** Phần dư công nợ đầu kỳ có ID số trùng với ID chứng từ bán: cả hai khoản đều phải còn trên công nợ. */
let app: NestFastifyApplication;
let customerId = '';
let voucherId = '';

async function login() {
  const api = client(app);
  expect((await api.login('admin@example.com', 'Foodland@123')).status).toBe(204);
  return api;
}

beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN');
  app = await createApp();
  const api = await login();
  await api.post('/catalog/units', { name: 'kg', description: '', isActive: true });
  customerId = (await api.post('/objects', { code: 'KH001', name: 'Khách A', isCustomer: true, province: 'Hà Nội' })).body.id;
  await api.post('/warehouses', { code: 'K1', name: 'Kho 1' });
  await api.post('/items', { code: 'VT1', name: 'Hàng VT1', unit: 'kg' });
  voucherId = (await api.post('/sales-vouchers', {
    type: 1, isPaid: false, paymentMethod: 'cash', isIssueStock: false, voucherNo: 'B063001', postingDate: '2026-12-05', voucherDate: '2026-12-05', customerId, customerName: 'Khách A', currencyCode: 'VND', exchangeRate: 1,
    lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K1', quantity: 10, unitPrice: 150_000, vatRate: 0, debitAccount: '131', revenueAccount: '5111' }],
  })).body.id;
  const db = new pg.Client({ connectionString: TEST_DB_URL });
  await db.connect();
  await db.query("INSERT INTO opening_balance (opening_id, kind, account_no, account_object_id, debit) VALUES ($1, 'CUSTOMER', '131', $2, 700000)", [voucherId, customerId]);
  await db.end();
});
afterAll(async () => {
  await app?.close();
});

interface Debt { balance: number; docs: { id: string; docId: string; docKind: string; voucherNo: string; outstanding: number }[] }

describe('số dư đầu kỳ trùng ID với chứng từ', () => {
  it('liệt kê đủ cả hai khoản và thu đúng khoản đầu kỳ', async () => {
    const api = await login();
    const before = ((await api.get('/debts/receivable?asOf=2026-12-31')).body as Debt[])[0]!;
    expect(before.balance).toBe(2_200_000);
    expect(before.docs).toHaveLength(2);
    const opening = before.docs.find((d) => d.docKind === 'opening')!;
    expect(opening).toMatchObject({ docId: voucherId, voucherNo: 'OPN', outstanding: 700_000 });
    expect(opening.id).not.toBe(voucherId);

    const paid = await api.post('/cash/settle', { kind: 'receipt', method: 'cash', partnerId: customerId, date: '2026-12-10', total: 200_000, employeeId: null, items: [{ docKind: 'opening', docId: opening.docId, voucherNo: 'OPN', amount: 200_000, discount: 0 }] });
    expect(paid.status).toBe(201);
    const after = ((await api.get('/debts/receivable?asOf=2026-12-31')).body as Debt[])[0]!;
    expect(after.balance).toBe(2_000_000);
    expect(after.docs.find((d) => d.docKind === 'opening')!.outstanding).toBe(500_000);
    expect(after.docs.find((d) => d.docKind === 'salesVoucher')!.outstanding).toBe(1_500_000);
  });
});
