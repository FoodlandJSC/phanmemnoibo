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
  for (const [no, date] of [['NK021001', '2026-12-01'], ['NK021002', '2026-12-02']] as const) {
    await api.post('/purchase-vouchers', {
      type: 'stock', isPaid: false, paymentMethod: 'cash', invoiceMode: 'none', voucherNo: no, postingDate: date, voucherDate: date, supplierId, supplierName: 'NCC A', description: '', currencyCode: 'VND', exchangeRate: 1, shippingFee: 0,
      lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K1', debitAccount: '156', creditAccount: '331', quantity: 10, unitPrice: 100_000, vatRate: 10, lotNo: no }],
    });
  }
});
afterAll(async () => {
  await app?.close();
});
async function login() {
  const api = client(app);
  expect((await api.login('admin@example.com', 'Foodland@123')).status).toBe(204);
  return api;
}
type Source = { id: string; voucherNo: string; available: number; lotId: string | null; unitCost: number };
const ret = (src: Source, over: Record<string, unknown> = {}, line: Record<string, unknown> = {}) => ({
  settlement: 'offsetDebt', isStockOut: true, supplierId, supplierName: 'NCC A', postingDate: '2026-12-10', voucherDate: '2026-12-10', issueNo: 'XK065600', currencyCode: 'VND', exchangeRate: 1,
  lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K1', lotId: src.lotId, debitAccount: '331', creditAccount: '156', quantity: 3, unitPrice: 100_000, vatRate: 10, vatAccount: '1331', purchaseVoucherLineId: src.id, purchaseVoucherNo: src.voucherNo, ...line }],
  ...over,
});

describe('trả lại hàng mua', () => {
  it('trả lại hàng trong kho: xuất đúng lô đã chọn, giảm tồn, giới hạn số còn trả', async () => {
    const api = await login();
    const sources = (await api.get('/purchase-returns/sources?stockOut=true')).body as Source[];
    expect(sources).toHaveLength(2);
    const src = sources.find((s) => s.voucherNo === 'NK021002')!;
    expect(src).toMatchObject({ available: 10, unitCost: 110_000 });
    expect((await api.get('/purchase-returns/next-numbers')).body).toMatchObject({ issueNo: 'XK065501', debitNo: 'MTL00001', cashNo: 'PT03501' });

    const created = await api.post('/purchase-returns', ret(src));
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ issueNo: 'XK065600', supplierCode: 'NCC001', isStockOut: true, debitNo: '' });
    expect(created.body.lines[0]).toMatchObject({ amount: 300_000, vatAmount: 30_000, warehouseCode: 'K1', lotId: src.lotId, receiptNo: 'NK021002', unitCost: 110_000 });
    const lot = ((await api.get('/stock/lots?itemCode=VT1')).body as { receiptNo: string; remaining: number }[]).find((l) => l.receiptNo === 'NK021002');
    expect(lot!.remaining).toBe(7);
    expect(((await api.get('/purchase-returns/sources?stockOut=true')).body as Source[]).find((s) => s.voucherNo === 'NK021002')).toMatchObject({ available: 7 });

    expect((await api.post('/purchase-returns', ret(src, { issueNo: 'XK065601' }, { quantity: 8 }))).status).toBe(400);
    expect((await api.post('/purchase-returns', ret(src))).status).toBe(409);
    expect((await api.post('/purchase-returns', ret(src, { issueNo: 'XK065601' }, { lotId: null }))).status).toBe(400);
  });

  it('hàng đã bán thì không trả được; không trả trong kho thì chỉ giảm công nợ; thu tiền mặt', async () => {
    const api = await login();
    const src1 = ((await api.get('/purchase-returns/sources?stockOut=true')).body as Source[]).find((s) => s.voucherNo === 'NK021001')!;
    // Bán hết lô NK021001 rồi trả lại.
    const sold = await api.post('/sales-vouchers', {
      type: 1, isPaid: false, paymentMethod: 'cash', isIssueStock: true, voucherNo: 'B063001', postingDate: '2026-12-05', voucherDate: '2026-12-05', issueNo: 'XK065501', issuePostingDate: '2026-12-05', issueDate: '2026-12-05',
      customerId, customerName: 'Khách A', currencyCode: 'VND', exchangeRate: 1,
      lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K1', quantity: 9, unitPrice: 1, vatRate: 0, debitAccount: '131', revenueAccount: '5111', costAccount: '632', inventoryAccount: '156', lotId: src1.lotId }],
    });
    expect(sold.status).toBe(201);
    expect((await api.post('/purchase-returns', ret(src1, { issueNo: 'XK065602' }, { quantity: 2 }))).body.message).toContain('hàng đã bán thì không trả được');

    // Không trả trong kho: giảm công nợ, không phiếu xuất, TK Có là chi phí/kho tùy chọn.
    const debit = await api.post('/purchase-returns', ret(src1, { isStockOut: false, issueNo: '', debitNo: 'MTL00001' }, { warehouseCode: '', lotId: null, quantity: 2, creditAccount: '156' }));
    expect(debit.status).toBe(201);
    expect(debit.body).toMatchObject({ debitNo: 'MTL00001', issueNo: '', isStockOut: false });
    expect((await api.get('/stock/lots?itemCode=VT1')).body).toHaveLength(2);
    const cash = await api.post('/purchase-returns', ret(src1, { settlement: 'cash', isStockOut: false, issueNo: '', cashNo: 'PT03501', payer: 'NCC A' }, { warehouseCode: '', lotId: null, quantity: 1, debitAccount: '1111', creditAccount: '156' }));
    expect(cash.status).toBe(201);
    expect(cash.body).toMatchObject({ cashNo: 'PT03501', settlement: 'cash', payer: 'NCC A' });
    // Chứng từ mua có trả lại thì không còn nhận trả quá.
    expect((await api.post('/purchase-returns', ret(src1, { isStockOut: false, issueNo: '', debitNo: 'MTL00002' }, { warehouseCode: '', lotId: null, quantity: 8, creditAccount: '156' }))).status).toBe(400);
  });

  it('sửa, xóa trả lại phiếu xuất về lô', async () => {
    const api = await login();
    const list = (await api.get('/purchase-returns?from=2026-12-01&to=2026-12-31')).body as { id: string; issueNo: string; lines: { lotId: string }[] }[];
    expect(list).toHaveLength(3);
    const stockOut = list.find((r) => r.issueNo === 'XK065600')!;
    const src = ((await api.get('/purchase-returns/sources?stockOut=true')).body as Source[]).find((s) => s.voucherNo === 'NK021002')!;
    const edited = await api.put(`/purchase-returns/${stockOut.id}`, ret({ ...src, id: (await api.get(`/purchase-returns/${stockOut.id}`)).body.lines[0].purchaseVoucherLineId }, {}, { quantity: 5 }));
    expect(edited.status).toBe(200);
    expect(edited.body.lines[0].quantity).toBe(5);
    expect((await api.del(`/purchase-returns/${stockOut.id}`)).status).toBe(204);
    const lot = ((await api.get('/stock/lots?itemCode=VT1')).body as { receiptNo: string; remaining: number }[]).find((l) => l.receiptNo === 'NK021002');
    expect(lot!.remaining).toBe(10);
  });
});

describe('giá trả lại khác giá mua', () => {
  const params = {
    from: '2026-12-01', to: '2026-12-31', partnerIds: [], groupCode: '', statBy: 'month', onlyActive: false, hideZero: false, merge: false, ranges: [30, 60, 90, 120], noticeDate: '2026-12-31',
    itemIds: [], categoryCode: '', employeeId: '', mergeTax: false, warehouseCodes: [], categoryPicks: [], docIds: [], currency: '', accountNo: '', accountCodes: [], bankAccountId: '',
    statements: [], director: '', timeStep: 'month', expenseLevel: 3, compareYears: 1, accountLevel: 3, docTypes: [], statCodes: [], expenseItemCodes: [], workCodes: [], departmentCodes: [],
  };
  type Api = Awaited<ReturnType<typeof login>>;

  /** Phát sinh ròng (Nợ trừ Có) của vài tài khoản. */
  async function net(api: Api) {
    const res = await api.post('/reports/run', { id: 'trialBalance', params });
    const rows = res.body.sheets[0].tables[0].rows as { id: string; cells: { debit?: number; credit?: number } }[];
    const of = (account: string) => {
      const cells = rows.find((r) => r.id === account)?.cells;
      return (cells?.debit ?? 0) - (cells?.credit ?? 0);
    };
    return { '156': of('156'), '632': of('632'), '331': of('331') };
  }
  const change = async (api: Api, act: () => Promise<unknown>) => {
    const before = await net(api);
    await act();
    const after = await net(api);
    return { '156': after['156'] - before['156'], '632': after['632'] - before['632'], '331': after['331'] - before['331'] };
  };
  /** Chênh giữa sổ cái và sổ kho theo từng kỳ. */
  const gaps = async (api: Api) => {
    const check = await api.post('/reports/run', { id: 'stockLedgerCheck', params });
    return (check.body.groups as { rows: { id: string; cells: { diffBalance: number } }[] }[]).flatMap((g) => g.rows.map((r) => [r.id, r.cells.diffBalance]));
  };

  it('TK kho giảm đúng giá mua, phần chênh và phí mua của hàng trả vào giá vốn', async () => {
    const api = await login();
    const bought = await api.post('/purchase-vouchers', {
      type: 'stock', isPaid: false, paymentMethod: 'cash', invoiceMode: 'none', voucherNo: 'NK021009', postingDate: '2026-12-03', voucherDate: '2026-12-03', supplierId, supplierName: 'NCC A', description: '', currencyCode: 'VND', exchangeRate: 1, shippingFee: 50_000,
      lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K1', debitAccount: '156', creditAccount: '331', quantity: 10, unitPrice: 100_000, vatRate: 10, lotNo: 'NK021009' }],
    });
    expect(bought.status, JSON.stringify(bought.body)).toBe(201);
    const src = ((await api.get('/purchase-returns/sources?stockOut=true')).body as Source[]).find((s) => s.voucherNo === 'NK021009')!;
    // Kiểm thử phía trên có ghi Có 156 cho phiếu trả không xuất kho nên sẵn chênh: chỉ cần chênh không đổi.
    const start = await gaps(api);

    // Trả 4 với giá thấp hơn: nợ nhà cung cấp giảm 320.000 + thuế, kho giảm 400.000 tiền hàng + 20.000 phí.
    let lowId = '';
    const low = await change(api, async () => {
      const res = await api.post('/purchase-returns', ret(src, { issueNo: 'XK065610' }, { quantity: 4, unitPrice: 80_000 }));
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      lowId = res.body.id;
    });
    expect(low).toEqual({ '156': -420_000, '632': 100_000, '331': 352_000 });
    expect(await gaps(api)).toEqual(start);

    // Sửa thành giá cao hơn: phần dư làm giảm giá vốn, kho vẫn giảm như cũ.
    const high = await change(api, async () => {
      const res = await api.put(`/purchase-returns/${lowId}`, ret(src, { issueNo: 'XK065610' }, { quantity: 4, unitPrice: 130_000 }));
      expect(res.status, JSON.stringify(res.body)).toBe(200);
    });
    expect(high).toEqual({ '156': 0, '632': -200_000, '331': 220_000 });
    expect(await gaps(api)).toEqual(start);

    // Đang sửa phiếu trả thì số nó giữ được tính là còn trong lô; giá mặc định là giá mua, chưa thuế, chưa phí.
    const itemId = (await api.get('/items')).body[0].id;
    const free = (await api.get(`/sales-vouchers/available-lots/${itemId}`)).body.find((l: { id: string }) => l.id === src.lotId);
    const editing = (await api.get(`/sales-vouchers/available-lots/${itemId}?exceptVoucherId=${lowId}&exceptKind=purchaseReturn`)).body.find((l: { id: string }) => l.id === src.lotId);
    expect([free.remaining, editing.remaining, free.price]).toEqual([6, 10, 100_000]);

    // Lô chuyển kho vẫn giữ giá mua của dòng mua gốc.
    await api.post('/warehouses', { code: 'K2', name: 'Kho 2' });
    const moved = await api.post('/stock-transfers', { transferNo: 'CK00009', postingDate: '2026-12-11', voucherDate: '2026-12-11', description: '', lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', fromWarehouse: 'K1', toWarehouse: 'K2', unit: 'kg', quantity: 3, lotId: src.lotId }] });
    expect(moved.status, JSON.stringify(moved.body)).toBe(201);
    const inK2 = (await api.get('/stock/lots?itemCode=VT1')).body.find((l: { warehouseCode: string; remaining: number }) => l.warehouseCode === 'K2' && l.remaining > 0);
    expect(inK2).toMatchObject({ receiptNo: 'NK021009', costBeforeTax: 100_000, costShipping: 5_000 });
  });
});
