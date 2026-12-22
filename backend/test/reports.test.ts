import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { client, createApp, createUser, resetDatabase } from './helpers';

let app: NestFastifyApplication;
let supplierId = '';
let customerId = '';
let employeeId = '';
const problems: string[] = [];

async function login(email = 'admin@example.com') {
  const api = client(app);
  expect((await api.login(email, 'Foodland@123')).status).toBe(204);
  return api;
}

const ok = async (res: Promise<{ status: number; body: unknown }>, what: string) => {
  const r = await res;
  if (r.status >= 300) problems.push(`${what}: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body as Record<string, any>;
};

const buy = (no: string, qty: number, price: number, date: string, over: Record<string, unknown> = {}) => ({
  type: 'stock', isPaid: false, paymentMethod: 'cash', invoiceMode: 'none', voucherNo: no, postingDate: date, voucherDate: date, supplierId, supplierName: 'NCC A', description: '',
  currencyCode: 'VND', exchangeRate: 1, shippingFee: 0,
  lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K1', debitAccount: '156', creditAccount: '331', quantity: qty, unitPrice: price, vatRate: 10, lotNo: no }], ...over,
});
const sline = (over: Record<string, unknown> = {}) => ({ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K1', quantity: 10, unitPrice: 150_000, vatRate: 10, debitAccount: '131', revenueAccount: '5111', vatAccount: '33311', costAccount: '632', inventoryAccount: '156', ...over });
const sale = (over: Record<string, unknown> = {}) => ({
  type: 1, isPaid: false, paymentMethod: 'cash', isIssueStock: true, withInvoice: false, isInvoiced: false, voucherNo: 'B063001', cashNo: '', postingDate: '2026-12-05', voucherDate: '2026-12-05',
  issueNo: 'XK065501', issuePostingDate: '2026-12-05', issueDate: '2026-12-05', customerId, customerName: 'Khách A', salesPersonId: employeeId, currencyCode: 'VND', exchangeRate: 1, lines: [sline()], ...over,
});

beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN');
  app = await createApp();
  const api = await login();
  await ok(api.post('/catalog/units', { name: 'kg', description: '', isActive: true }), 'unit');
  supplierId = (await ok(api.post('/objects', { code: 'NCC001', name: 'NCC A', isVendor: true }), 'vendor')).id;
  customerId = (await ok(api.post('/objects', { code: 'KH001', name: 'Khách A', isCustomer: true, province: 'Hà Nội' }), 'customer')).id;
  employeeId = (await ok(api.post('/objects', { code: 'NV001', name: 'Nhân viên A', isEmployee: true }), 'employee')).id;
  await ok(api.post('/warehouses', { code: 'K1', name: 'Kho 1' }), 'warehouse');
  await ok(api.post('/items', { code: 'VT1', name: 'Hàng VT1', unit: 'kg', type: 'goods' }), 'item');
  await ok(api.post('/purchase-vouchers', buy('NK021001', 40, 100_000, '2026-12-01')), 'purchase');
  await ok(api.post('/purchase-vouchers', buy('NK021002', 5, 100_000, '2026-12-02', { isPaid: true, cashNo: 'PC03901', cashDate: '2026-12-02', cashPostingDate: '2026-12-02' })), 'paid purchase');
  const lots = (await api.get('/stock/lots?itemCode=VT1')).body as { id: string; receiptNo: string }[];
  const lotId = lots.find((l) => l.receiptNo === 'NK021001')!.id;
  await ok(api.post('/sales-vouchers', sale({ lines: [sline({ lotId })] })), 'sale');
  await ok(api.post('/sales-vouchers', sale({ voucherNo: '', cashNo: 'PT03501', isPaid: true, issueNo: 'XK065502', lines: [sline({ lotId, quantity: 2, debitAccount: '1111' })] })), 'paid sale');
});
afterAll(async () => {
  await app?.close();
});

const params = {
  from: '2026-12-01', to: '2026-12-31', partnerIds: [], groupCode: '', statBy: '', onlyActive: false, hideZero: false, merge: false, ranges: [30, 60, 90, 120], noticeDate: '2026-12-31',
  itemIds: [], categoryCode: '', employeeId: '', mergeTax: false, warehouseCodes: [], categoryPicks: [], docIds: [], currency: '', accountNo: '', accountCodes: [], bankAccountId: '',
  statements: [], director: '', timeStep: 'month', expenseLevel: 3, compareYears: 1, accountLevel: 3, docTypes: [], statCodes: [], expenseItemCodes: [], workCodes: [], departmentCodes: [],
};

describe('báo cáo, thống kê, bàn làm việc trên dữ liệu thật', () => {
  it('dữ liệu thử lập được', () => {
    expect(problems).toEqual([]);
  });

  it('mọi báo cáo chạy được', async () => {
    const api = await login();
    const { isReportId } = await import('../src/modules/reports/reports.access');
    const source = await import('node:fs').then((fs) => fs.readFileSync('src/modules/reports/reports.access.ts', 'utf8'));
    const ids = [...new Set([...source.matchAll(/^ {2}\[[^\]]*\], '([^']+)'\]/gm), ...source.matchAll(/^ {2}\[BOOKS, '([^']+)'\]/gm)].flatMap((m) => m[1]!.split(' ')))].filter(isReportId);
    expect(ids.length).toBe(132);
    const failed: string[] = [];
    for (const id of ids) {
      const res = await api.post('/reports/run', { id, params: { ...params, accountNo: id.startsWith('bank') ? '112' : id === 'toolLedgerCheck' ? '242' : '' } });
      if (res.status !== 200) failed.push(`${id}: ${res.status} ${JSON.stringify(res.body).slice(0, 200)}`);
    }
    expect(failed.join('\n')).toBe('');
  });

  it('số trên báo cáo khớp chứng từ', async () => {
    const api = await login();
    // Doanh thu: 10 x 150.000 + 2 x 150.000.
    const dash = await api.post('/dashboard', { from: '2026-12-01', to: '2026-12-31' });
    expect(dash.status).toBe(200);
    expect(dash.body.revenue).toBe(1_800_000);
    // Giá vốn gồm VAT (quyết định 02/12/2026): 12 x 110.000.
    expect(dash.body.cogs).toBe(1_320_000);
    expect(dash.body.receivable.total).toBe(1_650_000);
    // Phiếu nhập 40 và 5, xuất 12, giá lô 110.000.
    expect(dash.body.stock.value).toBe(3_630_000);
    const overview = await api.post('/sales-stats/overview', { params: { from: '2026-12-01', to: '2026-12-31' } });
    expect(overview.body.current.revenue).toBe(1_800_000);
    const item = (await api.get('/items')).body[0];
    expect(item).toMatchObject({ stockQuantity: 33, stockValue: 3_630_000, lastPurchasePrice: 100_000, lastPurchase: { costBeforeTax: 100_000, costTax: 10_000, cost: 110_000 } });
    const options = await api.get('/reports/options');
    expect(options.status).toBe(200);
  });

  it('sổ cái ghi giá vốn chưa thuế, kho và phân tích lãi lỗ vẫn gồm thuế', async () => {
    const api = await login();
    const trial = await api.post('/reports/run', { id: 'trialBalance', params });
    const rows = (trial.body as any).sheets[0].tables[0].rows as { id: string; cells: Record<string, number> }[];
    const cells = (account: string) => rows.find((r) => r.id === account)!.cells;
    // Mua 45 x 100.000 (thuế vào 1331), xuất 12 x 100.000: còn 33 x 100.000.
    expect(cells('156').closeDebit).toBe(3_300_000);
    expect(cells('632').debit).toBe(1_200_000);

    // Đối chiếu kho với sổ cái (giá chưa thuế) không lệch.
    const check = await api.post('/reports/run', { id: 'stockLedgerCheck', params });
    const rowsOf = (body: unknown) => (body as { groups: { rows: { id: string; cells: Record<string, number> }[] }[] }).groups.flatMap((g) => g.rows);
    const periods = rowsOf(check.body);
    expect(periods.length).toBeGreaterThan(1);
    for (const p of periods) expect([p.id, p.cells.diffIn, p.cells.diffOut, p.cells.diffBalance]).toEqual([p.id, 0, 0, 0]);

    // Chuyển kho giữ phần thuế của lô: xuất từ kho đến vẫn ghi giá chưa thuế. Trả lại hàng bán đảo đúng giá đó.
    const lots = (await api.get('/stock/lots?itemCode=VT1')).body as { id: string; receiptNo: string; remaining: number; warehouseCode: string }[];
    await ok(api.post('/warehouses', { code: 'K2', name: 'Kho 2' }), 'warehouse 2');
    await ok(api.post('/stock-transfers', { transferNo: 'CK00001', postingDate: '2026-12-06', voucherDate: '2026-12-06', description: '', lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', fromWarehouse: 'K1', toWarehouse: 'K2', unit: 'kg', quantity: 5, lotId: lots.find((l) => l.receiptNo === 'NK021001')!.id }] }), 'transfer');
    const moved = ((await api.get('/stock/lots?itemCode=VT1')).body as typeof lots).find((l) => l.warehouseCode === 'K2')!;
    await ok(api.post('/stock-issues', { issueNo: 'XK065503', postingDate: '2026-12-07', voucherDate: '2026-12-07', reason: 'Hủy', lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K2', debitAccount: '642', creditAccount: '156', quantity: 2, unitPrice: 0, lotId: moved.id }] }), 'issue');
    const sold = (await ok(api.get('/sales-vouchers?from=2026-12-01&to=2026-12-31'), 'sales')) as unknown as { voucherNo: string; lines: any[] }[];
    const line = sold.find((v) => v.voucherNo === 'B063001')!.lines[0];
    await ok(api.post('/sales-returns', { type: 1, settlement: 'offsetDebt', isStockIn: true, priceMode: 'fromIssue', customerId, customerName: 'Khách A', postingDate: '2026-12-08', voucherDate: '2026-12-08', debitNo: 'BT00001', receiptNo: 'NK021003', currencyCode: 'VND', exchangeRate: 1, lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', quantity: 1, unitPrice: 150_000, vatRate: 10, returnAccount: '5212', settleAccount: '131', vatAccount: '33311', salesVoucherLineId: line.id, warehouseCode: 'K1', inventoryAccount: '156', costAccount: '632', unitCost: line.unitCost, lotNo: line.lotNo }] }), 'sales return');
    expect(problems).toEqual([]);

    const after = await api.post('/reports/run', { id: 'trialBalance', params });
    const afterRows = (after.body as any).sheets[0].tables[0].rows as typeof rows;
    // Còn 33 - 2 + 1 = 32 đơn vị, giá chưa thuế 100.000.
    expect(afterRows.find((r) => r.id === '156')!.cells.closeDebit).toBe(3_200_000);
    expect((await api.get('/items')).body[0]).toMatchObject({ stockQuantity: 32, stockValue: 3_520_000 });
    const recheck = await api.post('/reports/run', { id: 'stockLedgerCheck', params });
    for (const p of rowsOf(recheck.body)) expect([p.id, p.cells.diffBalance]).toEqual([p.id, 0]);

    // Trả lại hàng mua có phí vận chuyển: phần phí của hàng đã trả (10/30 x 90.000) vào giá vốn, kể cả lô đã chuyển kho.
    await ok(api.post('/purchase-vouchers', buy('NK021004', 30, 100_000, '2026-12-09', { shippingFee: 90_000 })), 'purchase with shipping');
    const shipped = ((await api.get('/stock/lots?itemCode=VT1')).body as typeof lots).find((l) => l.receiptNo === 'NK021004')!;
    await ok(api.post('/stock-transfers', { transferNo: 'CK00002', postingDate: '2026-12-09', voucherDate: '2026-12-09', description: '', lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', fromWarehouse: 'K1', toWarehouse: 'K2', unit: 'kg', quantity: 30, lotId: shipped.id }] }), 'transfer shipped lot');
    const forwarded = ((await api.get('/stock/lots?itemCode=VT1')).body as typeof lots).find((l) => l.receiptNo === 'NK021004' && l.warehouseCode === 'K2' && l.remaining > 0)!;
    const before632 = 1_100_000;
    const srcs = (await api.get('/purchase-returns/sources?stockOut=true')).body as { id: string; voucherNo: string; lotId: string }[];
    // Lô đã chuyển sang kho K2 không còn trong danh sách chọn; tham chiếu về chứng từ mua còn đủ số lượng.
    const source = srcs.find((x) => x.voucherNo === 'NK021001')!;
    await ok(api.post('/purchase-returns', { settlement: 'offsetDebt', isStockOut: true, supplierId, supplierName: 'NCC A', postingDate: '2026-12-10', voucherDate: '2026-12-10', issueNo: 'XK065504', currencyCode: 'VND', exchangeRate: 1, lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K2', lotId: forwarded.id, debitAccount: '331', creditAccount: '156', quantity: 10, unitPrice: 100_000, vatRate: 10, vatAccount: '1331', purchaseVoucherLineId: source.id, purchaseVoucherNo: source.voucherNo }] }), 'purchase return');
    expect(problems).toEqual([]);
    const final = (await api.post('/reports/run', { id: 'trialBalance', params })).body as any;
    expect(final.sheets[0].tables[0].rows.find((r: { id: string }) => r.id === '632').cells.debit - final.sheets[0].tables[0].rows.find((r: { id: string }) => r.id === '632').cells.credit).toBe(before632 + 30_000);
    const balanced = await api.post('/reports/run', { id: 'stockLedgerCheck', params });
    for (const p of rowsOf(balanced.body)) expect([p.id, p.cells.diffBalance]).toEqual([p.id, 0]);
  });

  it('chi tiết tồn của một mặt hàng', async () => {
    const api = await login();
    await ok(api.post('/quotations', { quoteNo: 'BG00001', quoteDate: '2026-12-03', validUntil: '2026-12-31', customerId, customerName: 'Khách A', note: '', salesPersonId: employeeId, currencyCode: 'VND', exchangeRate: 1, lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', quantity: 5, unitPrice: 150_000, vatRate: 10 }] }), 'quotation');
    expect(problems).toEqual([]);
    const item = (await api.get('/items')).body[0];
    const res = await api.get(`/stock/detail/${item.id}`);
    expect(res.status).toBe(200);
    expect(res.body.quotes).toMatchObject([{ quoteNo: 'BG00001', price: 150_000 }]);
    for (const key of ['purchases', 'sales', 'movements', 'lots', 'warehouses']) expect((res.body as any)[key].length, key).toBeGreaterThan(0);
  });

  it('sửa phiếu nhập, xuất, chuyển kho giữ nguyên mã phiếu', async () => {
    const api = await login();
    const line = { itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K1', debitAccount: '156', creditAccount: '711', quantity: 5, unitPrice: 100_000 };
    const receipt = { type: 'other', receiptNo: 'NK021900', postingDate: '2026-12-11', voucherDate: '2026-12-11', lines: [line] };
    const made = await ok(api.post('/stock-vouchers', receipt), 'receipt');
    const edited = await ok(api.put(`/stock-vouchers/${made.id}`, { ...receipt, lines: [{ ...line, quantity: 6 }] }), 'edit receipt');
    expect(edited.id).toBe(made.id);
    const lot = async (no: string) => ((await api.get('/stock/lots?itemCode=VT1')).body as { id: string; receiptNo: string; warehouseCode: string }[]).find((l) => l.receiptNo === no && l.warehouseCode === 'K1')!;
    const issue = { issueNo: 'XK065900', postingDate: '2026-12-11', voucherDate: '2026-12-11', reason: 'Thử', lines: [{ ...line, debitAccount: '642', creditAccount: '156', quantity: 1, unitPrice: 0, lotId: (await lot('NK021900')).id }] };
    const out = await ok(api.post('/stock-issues', issue), 'issue');
    expect((await ok(api.put(`/stock-issues/${out.id}`, { ...issue, reason: 'Thử lại', lines: [{ ...issue.lines[0], lotId: (await lot('NK021900')).id }] }), 'edit issue')).id).toBe(out.id);
    const transfer = { transferNo: 'CK00900', postingDate: '2026-12-11', voucherDate: '2026-12-11', description: '', lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', fromWarehouse: 'K1', toWarehouse: 'K2', unit: 'kg', quantity: 2, lotId: (await lot('NK021900')).id }] };
    const moved = await ok(api.post('/stock-transfers', transfer), 'transfer');
    expect((await ok(api.put(`/stock-transfers/${moved.id}`, { ...transfer, description: 'Sửa' }), 'edit transfer')).id).toBe(moved.id);
    expect((await api.get(`/stock-transfers/${moved.id}`)).status).toBe(200);
    expect(problems).toEqual([]);
  });

  it('thống kê chạy được', async () => {
    const api = await login();
    const body = { params: { from: '2026-12-01', to: '2026-12-31' }, by: 'region', includeAssigned: true };
    for (const method of ['items', 'customers', 'breakdown', 'matrix', 'staff', 'detail']) {
      const res = await api.post(`/sales-stats/${method}`, body);
      expect([method, res.status]).toEqual([method, 200]);
    }
    const history = await api.post(`/sales-stats/customer-history/${customerId}`, { from: '2026-12-01', to: '2026-12-31' });
    expect(history.status).toBe(200);
  });

  it('quyền: không có quyền thì không xem được báo cáo, bàn làm việc không lộ số', async () => {
    await createUser('kho@example.com', 'Foodland@123', 'WAREHOUSE');
    const api = await login('kho@example.com');
    expect((await api.post('/reports/run', { id: 'trialBalance', params })).status).toBe(403);
    expect((await api.post('/dashboard', { from: '2026-12-01', to: '2026-12-31' })).status).toBe(403);
  });
});
