import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { client, createApp, createUser, resetDatabase } from './helpers';

let app: NestFastifyApplication;
let supplierId = '';
let customerId = '';
beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN');
  app = await createApp();
  const api = await login();
  await api.post('/catalog/units', { name: 'kg', description: '', isActive: true });
  supplierId = (await api.post('/objects', { code: 'NCC001', name: 'NCC A', isVendor: true })).body.id;
  customerId = (await api.post('/objects', { code: 'KH001', name: 'Khách A', isCustomer: true, province: 'Hà Nội' })).body.id;
  await api.post('/warehouses', { code: 'K1', name: 'Kho 1' });
  await api.post('/items', { code: 'VT1', name: 'Hàng VT1', unit: 'kg' });
  await api.post('/purchase-vouchers', {
    type: 'stock', isPaid: false, paymentMethod: 'cash', invoiceMode: 'none', voucherNo: 'NK021001', postingDate: '2026-12-01', voucherDate: '2026-12-01', supplierId, supplierName: 'NCC A', description: '', currencyCode: 'VND', exchangeRate: 1, shippingFee: 0,
    lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K1', debitAccount: '156', creditAccount: '331', quantity: 20, unitPrice: 100_000, vatRate: 0, lotNo: 'L1' }],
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
type Api = ReturnType<typeof client>;
async function sell(api: Api) {
  const lot = ((await api.get('/stock/lots?itemCode=VT1')).body as { id: string }[])[0]!;
  const res = await api.post('/sales-vouchers', {
    type: 1, isPaid: false, paymentMethod: 'cash', isIssueStock: true, voucherNo: 'B063001', postingDate: '2026-12-05', voucherDate: '2026-12-05', issueNo: 'XK065501', issuePostingDate: '2026-12-05', issueDate: '2026-12-05',
    customerId, customerName: 'Khách A', currencyCode: 'VND', exchangeRate: 1,
    lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K1', quantity: 10, unitPrice: 150_000, vatRate: 10, debitAccount: '131', revenueAccount: '5111', vatAccount: '33311', costAccount: '632', inventoryAccount: '156', lotId: lot.id }],
  });
  expect(res.status).toBe(201);
  return res.body;
}
const ret = (lineId: string, over: Record<string, unknown> = {}) => ({
  type: 1, settlement: 'offsetDebt', isStockIn: true, priceMode: 'fromIssue', customerId, customerName: 'Khách A', postingDate: '2026-12-08', voucherDate: '2026-12-08', debitNo: 'BTL0001', receiptNo: 'NK021100', currencyCode: 'VND', exchangeRate: 1,
  lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', quantity: 4, unitPrice: 150_000, vatRate: 10, returnAccount: '5213', settleAccount: '131', vatAccount: '33311', salesVoucherLineId: lineId, warehouseCode: 'K1', inventoryAccount: '156', costAccount: '632', unitCost: 100_000, lotNo: 'RL1' }],
  ...over,
});

describe('hàng bán bị trả lại', () => {
  it('trả lại kiêm nhập kho: sinh lô mới, giá vốn theo lần bán, giới hạn số còn nhận lại', async () => {
    const api = await login();
    const sv = await sell(api);
    const lineId = sv.lines[0].id as string;
    const sources = (await api.get('/sales-returns/sources?type=1')).body as { id: string; available: number; unitCost: number }[];
    expect(sources[0]).toMatchObject({ id: lineId, available: 10, unitCost: 100_000 });
    expect((await api.get('/sales-returns/next-numbers')).body).toMatchObject({ debitNo: 'BTL0001', receiptNo: 'NK021002' });

    const created = await api.post('/sales-returns', ret(lineId));
    expect(created.status).toBe(201);
    // 4 x 150.000 = 600.000; thuế 60.000; giá vốn nhập lại 400.000.
    expect(created.body).toMatchObject({ debitNo: 'BTL0001', receiptNo: 'NK021100', customerCode: 'KH001', settlement: 'offsetDebt' });
    expect(created.body.lines[0]).toMatchObject({ amount: 600_000, vatAmount: 60_000, warehouseCode: 'K1', unitCost: 100_000, costAmount: 400_000, lotNo: 'RL1', salesVoucherLineId: lineId });
    const lots = (await api.get('/stock/lots?itemCode=VT1')).body as { receiptNo: string; remaining: number }[];
    expect(lots.find((l) => l.receiptNo === 'NK021100')).toMatchObject({ remaining: 4 });
    expect((await api.get('/sales-returns/sources?type=1')).body[0]).toMatchObject({ available: 6 });
    expect((await api.get('/sales-returns/sold-issues')).body[0]).toMatchObject({ docNo: 'XK065501', itemCode: 'VT1', unitCost: 100_000 });

    // Quá số còn nhận lại, không có chứng từ gốc, trùng số, chứng từ bán bị khóa.
    expect((await api.post('/sales-returns', ret(lineId, { debitNo: 'BTL0002', receiptNo: 'NK021101', lines: [{ ...ret(lineId).lines[0], quantity: 7 }] }))).status).toBe(400);
    expect((await api.post('/sales-returns', ret(lineId, { debitNo: 'BTL0002', receiptNo: 'NK021101', lines: [{ ...ret(lineId).lines[0], salesVoucherLineId: null }] }))).status).toBe(400);
    expect((await api.post('/sales-returns', ret(lineId))).status).toBe(409);
    expect((await api.put(`/sales-vouchers/${sv.id}`, { ...sv, description: 'x' })).status).toBe(409);
  });

  it('trả lại tiền mặt, sửa, hàng nhập lại đã xuất thì khóa, xóa', async () => {
    const api = await login();
    const list = (await api.get('/sales-returns?from=2026-12-01&to=2026-12-31')).body as { id: string; lines: { salesVoucherLineId: string }[] }[];
    expect(list).toHaveLength(1);
    const lineId = list[0]!.lines[0]!.salesVoucherLineId;
    const cash = await api.post('/sales-returns', ret(lineId, { settlement: 'cash', cashNo: 'PC03897', debitNo: '', isStockIn: false, receiptNo: '', lines: [{ ...ret(lineId).lines[0], quantity: 2, settleAccount: '1111' }] }));
    expect(cash.status).toBe(201);
    expect(cash.body).toMatchObject({ cashNo: 'PC03897', settlement: 'cash', receiptNo: '' });
    expect((await api.get('/stock/lots?itemCode=VT1')).body).toHaveLength(2);
    const edited = await api.put(`/sales-returns/${cash.body.id}`, ret(lineId, { settlement: 'cash', cashNo: 'PC03897', debitNo: '', isStockIn: false, receiptNo: '', description: 'Khách trả', lines: [{ ...ret(lineId).lines[0], quantity: 3, settleAccount: '1111' }] }));
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({ description: 'Khách trả' });
    expect(edited.body.lines[0].quantity).toBe(3);

    // Bán lại chính lô trả về thì chứng từ trả không sửa, xóa được.
    const lot = ((await api.get('/stock/lots?itemCode=VT1')).body as { id: string; receiptNo: string }[]).find((l) => l.receiptNo === 'NK021100')!;
    const second = await api.post('/sales-vouchers', {
      type: 1, isPaid: false, paymentMethod: 'cash', isIssueStock: true, voucherNo: 'B063002', postingDate: '2026-12-09', voucherDate: '2026-12-09', issueNo: 'XK065502', issuePostingDate: '2026-12-09', issueDate: '2026-12-09',
      customerId, customerName: 'Khách A', currencyCode: 'VND', exchangeRate: 1,
      lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K1', quantity: 1, unitPrice: 1, vatRate: 0, debitAccount: '131', revenueAccount: '5111', costAccount: '632', inventoryAccount: '156', lotId: lot.id }],
    });
    expect(second.status).toBe(201);
    expect((await api.del(`/sales-returns/${list[0]!.id}`)).status).toBe(409);
    expect((await api.del(`/sales-returns/${cash.body.id}`)).status).toBe(204);
    expect((await api.get(`/sales-returns/${cash.body.id}`)).status).toBe(404);
  });
});
