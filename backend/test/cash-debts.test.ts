import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { client, createApp, createUser, resetDatabase } from './helpers';

let app: NestFastifyApplication;
let customerId = '';
let supplierId = '';
beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN');
  await createUser('kho@example.com', 'Foodland@123', 'WAREHOUSE');
  app = await createApp();
  const api = await login();
  await api.post('/catalog/units', { name: 'kg', description: '', isActive: true });
  customerId = (await api.post('/objects', { code: 'KH001', name: 'Khách A', isCustomer: true, province: 'Hà Nội' })).body.id;
  supplierId = (await api.post('/objects', { code: 'NCC001', name: 'NCC A', isVendor: true })).body.id;
  await api.post('/warehouses', { code: 'K1', name: 'Kho 1' });
  await api.post('/items', { code: 'VT1', name: 'Hàng VT1', unit: 'kg' });
  await api.post('/purchase-vouchers', {
    type: 'stock', isPaid: false, paymentMethod: 'cash', invoiceMode: 'none', voucherNo: 'NK021001', postingDate: '2026-12-01', voucherDate: '2026-12-01', supplierId, supplierName: 'NCC A', description: '', currencyCode: 'VND', exchangeRate: 1, shippingFee: 0,
    lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K1', debitAccount: '156', creditAccount: '331', quantity: 20, unitPrice: 100_000, vatRate: 0, lotNo: 'L1' }],
  });
  await api.post('/sales-vouchers', {
    type: 1, isPaid: false, paymentMethod: 'cash', isIssueStock: false, voucherNo: 'B063001', postingDate: '2026-12-05', voucherDate: '2026-12-05', customerId, customerName: 'Khách A', currencyCode: 'VND', exchangeRate: 1,
    lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K1', quantity: 10, unitPrice: 150_000, vatRate: 0, debitAccount: '131', revenueAccount: '5111' }],
  });
});
afterAll(async () => {
  await app?.close();
});
async function login(email = 'admin@example.com') {
  const api = client(app);
  expect((await api.login(email, 'Foodland@123')).status).toBe(204);
  return api;
}

describe('công nợ, phiếu thu, chi', () => {
  it('công nợ phải thu / phải trả từ chứng từ chưa thanh toán', async () => {
    const api = await login();
    const ar = (await api.get('/debts/receivable?asOf=2026-12-31')).body as { code: string; balance: number; docs: { id: string; outstanding: number; voucherNo: string }[] }[];
    expect(ar).toHaveLength(1);
    expect(ar[0]).toMatchObject({ code: 'KH001', balance: 1_500_000 });
    expect(ar[0]!.docs[0]).toMatchObject({ voucherNo: 'B063001', outstanding: 1_500_000 });
    const ap = (await api.get('/debts/payable?asOf=2026-12-31')).body as { balance: number }[];
    expect(ap[0]).toMatchObject({ balance: 2_000_000 });
    expect((await api.get('/debts/receivable?asOf=2026-12-01')).body).toEqual([]);
  });

  it('thu tiền khách hàng: trừ hóa đơn, thu trước, tồn quỹ', async () => {
    const api = await login();
    const docs = (await api.get(`/cash/settle-docs?kind=receipt&partnerId=${customerId}&asOf=2026-12-10`)).body as { docKind: string; docId: string; voucherNo: string; outstanding: number }[];
    expect(docs).toHaveLength(1);
    expect((await api.get('/cash/next-number?kind=receipt&method=cash')).body.no).toBe('PT03501');
    const res = await api.post('/cash/settle', { kind: 'receipt', method: 'cash', partnerId: customerId, date: '2026-12-10', total: 1_100_000, employeeId: null, items: [{ docKind: docs[0]!.docKind, docId: docs[0]!.docId, voucherNo: 'B063001', amount: 1_000_000, discount: 0 }] });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ voucherNo: 'PT03501', kind: 'receipt', method: 'cash' });
    expect(res.body.lines).toHaveLength(2);
    expect(res.body.settlements).toHaveLength(1);
    const ar = (await api.get('/debts/receivable?asOf=2026-12-31')).body[0];
    expect(ar).toMatchObject({ invoiceOutstanding: 500_000, other: 100_000, balance: 400_000 });
    expect((await api.get('/cash/balance?method=cash&asOf=2026-12-31')).body.balance).toBe(1_100_000);
    expect((await api.get('/cash?from=2026-12-01&to=2026-12-31&method=cash')).body).toMatchObject([{ voucherNo: 'PT03501', amount: 1_100_000, kind: 'receipt' }]);
    // Không trừ quá số còn nợ.
    const over = await api.post('/cash/settle', { kind: 'receipt', method: 'cash', partnerId: customerId, date: '2026-12-11', total: 600_000, employeeId: null, items: [{ docKind: docs[0]!.docKind, docId: docs[0]!.docId, voucherNo: 'B063001', amount: 600_000, discount: 0 }] });
    expect(over.status).toBe(400);
  });

  it('đối trừ phần thu trước vào hóa đơn, rồi bỏ đối trừ', async () => {
    const api = await login();
    const c = (await api.get(`/debt-offsets/receivable/candidates/${customerId}?asOf=2026-12-31`)).body as { payments: { id: string; other: number }[]; debts: { id: string; outstanding: number }[] };
    expect(c.payments[0]!.other).toBe(100_000);
    expect(((await api.get('/debt-offsets/receivable/partners?asOf=2026-12-31')).body as unknown[]).length).toBe(1);
    const made = await api.post('/debt-offsets', { kind: 'receivable', partnerId: customerId, date: '2026-12-12', payments: [{ docId: c.payments[0]!.id, amount: 100_000 }], debts: [{ docId: c.debts[0]!.id, amount: 100_000 }] });
    expect(made.status).toBe(201);
    expect((await api.get('/debts/receivable?asOf=2026-12-31')).body[0]).toMatchObject({ invoiceOutstanding: 400_000, other: 0, balance: 400_000 });
    const lines = (await api.get(`/debt-offsets/receivable/lines/${customerId}`)).body as { id: string }[];
    expect(lines).toHaveLength(1);
    expect((await api.post('/debt-offsets/receivable/remove', { lineIds: [lines[0]!.id] })).body.count).toBe(1);
    expect((await api.get('/debts/receivable?asOf=2026-12-31')).body[0]).toMatchObject({ invoiceOutstanding: 500_000, other: 100_000 });
  });

  it('phiếu chi trả nhà cung cấp, chi tiền gửi, chuyển tiền nội bộ, thủ kho không có quyền Quỹ', async () => {
    const api = await login();
    const docs = (await api.get(`/cash/settle-docs?kind=payment&partnerId=${supplierId}&asOf=2026-12-31`)).body as { docKind: string; docId: string }[];
    const pay = await api.post('/cash/settle', { kind: 'payment', method: 'cash', partnerId: supplierId, date: '2026-12-13', total: 2_000_000, employeeId: null, items: [{ docKind: docs[0]!.docKind, docId: docs[0]!.docId, voucherNo: 'NK021001', amount: 2_000_000, discount: 0 }] });
    expect(pay.status).toBe(201);
    expect(pay.body.voucherNo).toBe('PC03901');
    expect((await api.get('/debts/payable?asOf=2026-12-31')).body).toEqual([]);
    expect((await api.get('/cash/balance?method=cash&asOf=2026-12-31')).body.balance).toBe(1_100_000 - 2_000_000);
    // Chưa có tài khoản ngân hàng: chi tiền gửi báo lỗi.
    expect((await api.post('/cash', { kind: 'payment', method: 'bank', voucherNo: 'UNC11573', postingDate: '2026-12-14', voucherDate: '2026-12-14', lines: [{ debitAccount: '642', creditAccount: '1121', amount: 500_000 }] })).status).toBe(400);
    await api.post('/catalog/banks', { shortName: 'MB', fullName: 'Ngân hàng MB', isActive: true });
    const a = (await api.post('/bank-accounts', { accountNumber: '0001', bankId: 'MB', branch: '', province: '', branchAddress: '', holder: 'FoodlandJSC', defaultFor: '', description: '', isActive: true })).body;
    const b = (await api.post('/bank-accounts', { accountNumber: '0002', bankId: 'MB', branch: '', province: '', branchAddress: '', holder: 'FoodlandJSC', defaultFor: '', description: '', isActive: true })).body;
    expect(a.id && b.id).toBeTruthy();
    const unc = await api.post('/cash', { kind: 'payment', method: 'bank', bankAccountId: a.id, bankPayMethod: 'transfer', voucherNo: 'UNC11573', postingDate: '2026-12-14', voucherDate: '2026-12-14', reason: 'other', reasonText: 'Chi phí', lines: [{ description: 'Phí', debitAccount: '642', creditAccount: '1121', amount: 500_000, vatAccount: '1331', vatAmount: 50_000, vatRate: 10, preTaxAmount: 450_000 }] });
    expect(unc.status).toBe(201);
    expect(unc.body).toMatchObject({ voucherNo: 'UNC11573', bankPayMethod: 'transfer', bankAccountId: a.id });
    expect((await api.get(`/cash/balance?method=bank&bankAccountId=${a.id}&asOf=2026-12-31`)).body.balance).toBe(-500_000);
    const tr = await api.post('/bank-transfers', { transferNo: 'CTNB0774', postingDate: '2026-12-15', voucherDate: '2026-12-15', fromAccountId: b.id, toAccountId: a.id, reason: 'Điều chuyển', lines: [{ description: 'Điều chuyển', debitAccount: '1121', creditAccount: '1121', amount: 200_000 }] });
    expect(tr.status).toBe(201);
    expect((await api.get(`/cash/balance?method=bank&bankAccountId=${a.id}&asOf=2026-12-31`)).body.balance).toBe(-300_000);
    expect((await api.get(`/cash/balance?method=bank&bankAccountId=${b.id}&asOf=2026-12-31`)).body.balance).toBe(-200_000);
    const bankRows = (await api.get('/cash?from=2026-12-01&to=2026-12-31&method=bank')).body as { source: string; voucherNo: string }[];
    expect(bankRows.map((r) => r.source).sort()).toEqual(['bankTransfer', 'cash']);
    expect((await api.get(`/bank-transfers/${tr.body.id}`)).body).toMatchObject({ transferNo: 'CTNB0774', fromAccountId: b.id, toAccountId: a.id });
    expect((await api.del(`/bank-transfers/${tr.body.id}`)).status).toBe(204);
    expect((await api.del(`/cash/${unc.body.id}`)).status).toBe(204);

    const kho = await login('kho@example.com');
    expect((await kho.get('/cash?from=2026-12-01&to=2026-12-31&method=cash')).status).toBe(403);
  });

  it('kiểm kê quỹ: số dư, đối chiếu, gắn phiếu xử lý, không xóa được phiếu đã gắn', async () => {
    const api = await login();
    expect((await api.get('/cash-counts/next-no')).body.no).toBe('KKQ00001');
    const balance = (await api.get('/cash-counts/book-balance?toDate=2026-12-31')).body.balance as number;
    expect(balance).toBe(1_100_000 - 2_000_000);
    expect(((await api.get('/cash-counts/reconcile?toDate=2026-12-31')).body as unknown[]).length).toBe(2);
    const made = await api.post('/cash-counts', { countNo: 'KKQ00001', countDate: '2026-12-18', countTime: '17:00:00', toDate: '2026-12-18', bookBalance: balance, denominations: [{ id: 'a', denomination: 500_000, quantity: 2, note: '' }], members: [{ id: 'm', fullName: 'A', jobTitle: 'Thủ quỹ', representative: '' }] });
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({ countNo: 'KKQ00001', countTime: '17:00:00', adjustVoucherId: null });
    expect(made.body.denominations[0].amount).toBe(1_000_000);
    const voucher = (await api.get('/cash?from=2026-12-01&to=2026-12-31&method=cash')).body[0];
    const linked = await api.put(`/cash-counts/${made.body.id}/adjustment`, { voucherId: voucher.id });
    expect(linked.body.message ?? '', voucher.id).toBe('');
    expect(linked.body).toMatchObject({ isResolved: true, adjustVoucherId: voucher.id });
    expect((await api.get(`/cash-counts/${made.body.id}`)).body.adjustVoucherNo).toBe(voucher.voucherNo);
    expect((await api.del(`/cash/${voucher.id}`)).status).toBeGreaterThanOrEqual(400);
    expect((await api.del(`/cash-counts/${made.body.id}`)).status).toBe(204);
  });

  it('danh sách chứng từ tham chiếu theo quyền', async () => {
    const api = await login();
    const rows = (await api.get('/references')).body as { typeName: string; voucherNo: string; objectName: string }[];
    expect(rows.find((r) => r.voucherNo === 'NK021001')).toMatchObject({ typeName: 'Chứng từ mua hàng', objectName: 'NCC A' });
    expect(rows.find((r) => r.voucherNo === 'B063001')).toMatchObject({ typeName: 'Chứng từ bán hàng' });
    const kho = await login('kho@example.com');
    const ofKho = (await kho.get('/references')).body as { typeName: string }[];
    expect(ofKho.some((r) => r.typeName === 'Phiếu thu')).toBe(false);
  });

  it('bù trừ công nợ 131 với 331', async () => {
    const api = await login();
    // Khách A cũng là nhà cung cấp: bán chịu và mua chịu.
    const b2 = await api.post('/sales-vouchers', {
      type: 1, isPaid: false, paymentMethod: 'cash', isIssueStock: false, voucherNo: 'B063002', postingDate: '2026-12-16', voucherDate: '2026-12-16', customerId, customerName: 'Khách A', currencyCode: 'VND', exchangeRate: 1,
      lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K1', quantity: 1, unitPrice: 300_000, vatRate: 0, debitAccount: '131', revenueAccount: '5111' }],
    });
    expect(b2.status).toBe(201);
    const obj = ((await api.get('/objects')).body as { id: string }[]).find((o) => o.id === customerId)!;
    const up = await api.put(`/objects/${customerId}`, { ...obj, isVendor: true });
    expect(up.body).toMatchObject({ isVendor: true });
    const p2 = await api.post('/purchase-vouchers', {
      type: 'direct', isPaid: false, paymentMethod: 'cash', invoiceMode: 'none', voucherNo: 'NK021050', postingDate: '2026-12-16', voucherDate: '2026-12-16', supplierId: customerId, supplierName: 'Khách A', description: '', currencyCode: 'VND', exchangeRate: 1, shippingFee: 0,
      lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: '', debitAccount: '642', creditAccount: '331', quantity: 1, unitPrice: 200_000, vatRate: 0 }],
    });
    expect(p2.body.message ?? p2.body.voucherNo).toBe('NK021050');
    const partners = (await api.get('/debt-offsets/netting/partners?asOf=2026-12-31')).body as { id: string; receivable: number; payable: number }[];
    expect(partners.find((p) => p.id === customerId)).toMatchObject({ payable: 200_000 });
    const docs = (await api.get(`/debt-offsets/netting/docs/${customerId}?asOf=2026-12-31`)).body as { receivables: { id: string }[]; payables: { id: string }[] };
    const done = await api.post('/debt-offsets/netting', { partnerId: customerId, date: '2026-12-17', description: '', receivables: [{ docId: docs.receivables[0]!.id, amount: 200_000 }], payables: [{ docId: docs.payables[0]!.id, amount: 200_000 }] });
    expect(done.status).toBe(201);
    expect(done.body).toMatchObject({ voucherNo: 'BT00001', amount: 200_000 });
    expect((await api.get('/debts/payable?asOf=2026-12-31')).body).toEqual([]);
  });
});
