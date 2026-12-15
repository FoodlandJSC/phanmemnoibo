import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { client, createApp, createUser, resetDatabase } from './helpers';

let app: NestFastifyApplication;
let supplierId = '';
beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN');
  app = await createApp();
  const api = await login();
  await api.post('/catalog/units', { name: 'kg', description: '', isActive: true });
  supplierId = (await api.post('/objects', { code: 'NCC001', name: 'NCC A', isVendor: true })).body.id;
  for (const code of ['K1', 'K2']) await api.post('/warehouses', { code, name: `Kho ${code}` });
  await api.post('/items', { code: 'VT1', name: 'Hàng VT1', unit: 'kg' });
  expect((await api.post('/purchase-vouchers', { type: 'stock', isPaid: false, paymentMethod: 'cash', invoiceMode: 'none', voucherNo: 'NK021001', postingDate: '2026-12-01', voucherDate: '2026-12-01', supplierId, supplierName: 'NCC A', currencyCode: 'VND', exchangeRate: 1, lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K1', debitAccount: '156', creditAccount: '331', quantity: 50, unitPrice: 100_000, vatRate: 0, lotNo: 'L1', expiryDate: '2027-01-31' }] })).status).toBe(201);
});
afterAll(async () => {
  await app?.close();
});
async function login() {
  const api = client(app);
  expect((await api.login('admin@example.com', 'Foodland@123')).status).toBe(204);
  return api;
}
const lotId = async (api: ReturnType<typeof client>, no: string) => ((await api.get('/stock/lots?itemCode=VT1')).body as { id: string; receiptNo: string }[]).find((l) => l.receiptNo === no)!.id;
const rline = (over: Record<string, unknown> = {}) => ({ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K1', debitAccount: '156', creditAccount: '3381', quantity: 5, unitPrice: 90_000, ...over });
const receipt = (over: Record<string, unknown> = {}) => ({ type: 'other', receiptNo: 'NK021100', postingDate: '2026-12-03', voucherDate: '2026-12-03', objectName: '', description: 'Nhập khác', lines: [rline()], ...over });
const iline = (lot: string, over: Record<string, unknown> = {}) => ({ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K1', debitAccount: '642', creditAccount: '156', quantity: 10, unitPrice: 0, lotId: lot, ...over });

describe('nhập, xuất, chuyển kho', () => {
  it('nhập khác: sinh lô, sửa khi chưa xuất, xóa', async () => {
    const api = await login();
    expect((await api.get('/stock-vouchers/next-no')).body.no).toBe('NK021002');
    const created = await api.post('/stock-vouchers', receipt());
    expect(created.status).toBe(201);
    expect(created.body.lines[0]).toMatchObject({ quantity: 5, unitPrice: 90_000, amount: 450_000, warehouseCode: 'K1' });
    expect((await api.post('/stock-vouchers', receipt())).status).toBe(409);
    const edited = await api.put(`/stock-vouchers/${created.body.id}`, { ...receipt(), lines: [rline({ quantity: 6 })] });
    expect(edited.body.lines[0].amount).toBe(540_000);
    const rows = (await api.get('/stock-vouchers?from=2026-12-01&to=2026-12-31')).body as { voucherNo: string; source: string; typeName: string }[];
    expect(rows.map((r) => [r.voucherNo, r.source])).toEqual([['NK021100', 'receipt'], ['NK021001', 'purchase']]);
  });

  it('xuất khác đích danh theo lô: giá vốn theo lô, vượt lô bị chặn, xóa trả lại tồn', async () => {
    const api = await login();
    const lot = await lotId(api, 'NK021001');
    const body = { issueNo: 'XK065600', postingDate: '2026-12-04', voucherDate: '2026-12-04', reason: 'Hủy hàng', lines: [iline(lot)] };
    const created = await api.post('/stock-issues', body);
    expect(created.status).toBe(201);
    expect(created.body.lines[0]).toMatchObject({ unitPrice: 100_000, amount: 1_000_000, receiptNo: 'NK021001', lotNo: 'L1' });
    expect((await api.post('/stock-issues', { ...body, issueNo: 'XK065601', lines: [iline(lot, { quantity: 41 })] })).status).toBe(400);
    expect((await api.post('/stock-issues', { ...body, issueNo: 'XK065601', lines: [iline(lot, { lotId: null })] })).status).toBe(400);
    // Phiếu nhập đã bị xuất thì không sửa được.
    const rows = (await api.get('/stock-vouchers?from=2026-12-01&to=2026-12-31')).body as { voucherNo: string; source: string }[];
    expect(rows.some((r) => r.voucherNo === 'XK065600' && r.source === 'issue')).toBe(true);
    expect((await api.del(`/stock-issues/${created.body.id}`)).status).toBe(204);
  });

  it('chuyển kho: lô giữ nguyên số phiếu nhập gốc, hạn dùng, giá vốn; tổng tồn không đổi', async () => {
    const api = await login();
    const lot = await lotId(api, 'NK021001');
    const body = { transferNo: 'CK000001', postingDate: '2026-12-05', voucherDate: '2026-12-05', description: 'Chuyển', lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', fromWarehouse: 'K1', toWarehouse: 'K2', unit: 'kg', quantity: 20, lotId: lot }] };
    expect((await api.get('/stock-transfers/next-no')).body.no).toBe('CK000001');
    expect((await api.post('/stock-transfers', { ...body, lines: [{ ...body.lines[0], toWarehouse: 'K1' }] })).status).toBe(400);
    const created = await api.post('/stock-transfers', body);
    expect(created.status).toBe(201);
    expect(created.body.lines[0]).toMatchObject({ toWarehouse: 'K2', fromWarehouse: 'K1', unitPrice: 100_000, amount: 2_000_000, receiptNo: 'NK021001' });
    const lots = (await api.get('/stock/lots?itemCode=VT1')).body as { warehouseCode: string; receiptNo: string; transferNo?: string; remaining: number; lotNo: string; expiryDate: string | null }[];
    const k2 = lots.find((l) => l.warehouseCode === 'K2')!;
    expect(k2).toMatchObject({ receiptNo: 'NK021001', transferNo: 'CK000001', remaining: 20, lotNo: 'L1', expiryDate: '2027-01-31' });
    const overview = ((await api.get('/stock/overview')).body as { code: string; quantity: number; value: number }[]).find((r) => r.code === 'VT1')!;
    expect(overview.quantity).toBe(56);
    expect((await api.del(`/stock-transfers/${created.body.id}`)).status).toBe(204);
    expect(((await api.get('/stock/lots?itemCode=VT1')).body as { warehouseCode: string }[]).some((l) => l.warehouseCode === 'K2')).toBe(false);
  });
});
