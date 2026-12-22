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
  for (const code of ['VT1', 'DV1']) await api.post('/items', { code, name: `Hàng ${code}`, unit: 'kg', type: code === 'DV1' ? 'service' : 'goods' });
});
afterAll(async () => {
  await app?.close();
});
async function login() {
  const api = client(app);
  expect((await api.login('admin@example.com', 'Foodland@123')).status).toBe(204);
  return api;
}
const buy = (no: string, qty: number, price: number, date: string) => ({
  type: 'stock', isPaid: false, paymentMethod: 'cash', invoiceMode: 'none', voucherNo: no, postingDate: date, voucherDate: date, supplierId, supplierName: 'NCC A', description: '',
  currencyCode: 'VND', exchangeRate: 1, shippingFee: 0,
  lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K1', debitAccount: '156', creditAccount: '331', quantity: qty, unitPrice: price, vatRate: 0, lotNo: no }],
});
const sline = (over: Record<string, unknown> = {}) => ({ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K1', quantity: 10, unitPrice: 150_000, vatRate: 10, debitAccount: '131', revenueAccount: '5111', vatAccount: '33311', costAccount: '632', inventoryAccount: '156', ...over });
const sale = (over: Record<string, unknown> = {}) => ({
  type: 1, isPaid: false, paymentMethod: 'cash', isIssueStock: true, withInvoice: false, isInvoiced: false, voucherNo: 'B063001', cashNo: '', postingDate: '2026-12-05', voucherDate: '2026-12-05',
  issueNo: 'XK065501', issuePostingDate: '2026-12-05', issueDate: '2026-12-05', customerId, customerName: 'Khách A', currencyCode: 'VND', exchangeRate: 1, lines: [sline()], ...over,
});
const lotOf = async (api: ReturnType<typeof client>, receiptNo: string) => ((await api.get('/stock/lots?itemCode=VT1')).body as { id: string; receiptNo: string; remaining: number }[]).find((l) => l.receiptNo === receiptNo)!;

describe('chứng từ bán hàng', () => {
  it('bán kiêm xuất kho chọn đúng lô: giá vốn theo lô, tồn giảm, nhớ giá bán cho khách', async () => {
    const api = await login();
    expect((await api.post('/purchase-vouchers', buy('NK021001', 20, 100_000, '2026-12-01'))).status).toBe(201);
    expect((await api.post('/purchase-vouchers', buy('NK021002', 20, 120_000, '2026-12-02'))).status).toBe(201);
    const lot = await lotOf(api, 'NK021002');
    const created = await api.post('/sales-vouchers', sale({ lines: [sline({ lotId: lot.id })] }));
    expect(created.status).toBe(201);
    // 10 x 150.000 = 1.500.000; thuế 10% = 150.000; giá vốn 10 x 120.000.
    expect(created.body.lines[0]).toMatchObject({ amount: 1_500_000, vatAmount: 150_000, lotId: lot.id, receiptNo: 'NK021002', unitCost: 120_000, costAmount: 1_200_000, waiting: false });
    expect(created.body).toMatchObject({ voucherNo: 'B063001', issueNo: 'XK065501', isIssueStock: true });
    expect((await lotOf(api, 'NK021002')).remaining).toBe(10);
    expect((await api.get(`/sales-vouchers/customer-prices/${customerId}`)).body).toEqual({ [created.body.lines[0].itemId]: 150_000 });
    expect((await api.get('/sales-vouchers/next-numbers')).body).toMatchObject({ voucherNo: 'B063002', issueNo: 'XK065502', cashNo: 'PT03501' });
    // Trùng số chứng từ, số phiếu xuất.
    expect((await api.post('/sales-vouchers', sale({ lines: [sline({ lotId: lot.id, quantity: 1 })] }))).status).toBe(409);
    // Quá số còn lại của lô.
    expect((await api.post('/sales-vouchers', sale({ voucherNo: 'B063002', issueNo: 'XK065502', lines: [sline({ lotId: lot.id, quantity: 11 })] }))).status).toBe(400);
    // Không chọn lô, không chờ hàng.
    expect((await api.post('/sales-vouchers', sale({ voucherNo: 'B063002', issueNo: 'XK065502' }))).status).toBe(400);
  });

  it('chờ hàng về: tồn âm, phân bổ phiếu nhập sau, bỏ phân bổ', async () => {
    const api = await login();
    const lot1 = await lotOf(api, 'NK021001');
    const over = await api.post('/sales-vouchers', sale({ voucherNo: 'B063002', issueNo: 'XK065502', postingDate: '2026-12-06', voucherDate: '2026-12-06', issuePostingDate: '2026-12-06', issueDate: '2026-12-06', lines: [sline({ lotId: lot1.id, quantity: 20 }), sline({ waiting: true, quantity: 5 })] }));
    expect(over.status).toBe(201);
    const stockRow = ((await api.get('/stock/overview')).body as { code: string; quantity: number; waitingQuantity: number }[]).find((r) => r.code === 'VT1')!;
    expect(stockRow).toMatchObject({ quantity: 5, waitingQuantity: 5 });
    const waiting = (await api.get('/waiting')).body;
    expect(waiting.lines).toHaveLength(1);
    expect(waiting.lines[0]).toMatchObject({ voucherNo: 'B063002', quantity: 5, itemCode: 'VT1' });

    // Hàng về: nhập thêm, phân bổ cho dòng chờ.
    await api.post('/purchase-vouchers', buy('NK021003', 30, 110_000, '2026-12-08'));
    const lot3 = await lotOf(api, 'NK021003');
    const allocate = await api.post('/waiting/allocate', { allocations: [{ voucherId: over.body.id, lineId: waiting.lines[0].id, lotId: lot3.id, quantity: 5 }] });
    expect(allocate.status).toBe(204);
    expect((await api.get('/waiting')).body.lines).toHaveLength(0);
    const after = (await api.get(`/sales-vouchers/${over.body.id}`)).body;
    expect(after.lines.map((l: { quantity: number; receiptNo: string; waiting: boolean }) => [l.quantity, l.receiptNo, l.waiting])).toEqual([[20, 'NK021001', false], [5, 'NK021003', false]]);
    expect((await api.get('/waiting/allocated-from/NK021003')).body).toHaveLength(1);
    expect((await lotOf(api, 'NK021003')).remaining).toBe(25);

    expect((await api.post('/waiting/unallocate/NK021003')).status).toBe(204);
    expect((await lotOf(api, 'NK021003')).remaining).toBe(30);
    expect((await api.get('/waiting')).body.lines).toHaveLength(1);
  });

  it('sửa trả lô về, xóa chứng từ trả hết hàng; dịch vụ không xuất kho', async () => {
    const api = await login();
    const list = (await api.get('/sales-vouchers?from=2026-12-01&to=2026-12-31')).body as { id: string; voucherNo: string }[];
    expect(list.map((v) => v.voucherNo).sort()).toEqual(['B063001', 'B063002']);
    const first = list.find((v) => v.voucherNo === 'B063001')!;
    const body = (await api.get(`/sales-vouchers/${first.id}`)).body;
    const lot2 = await lotOf(api, 'NK021002');
    expect(lot2.remaining).toBe(10);
    const edited = await api.put(`/sales-vouchers/${first.id}`, { ...body, lines: [{ ...body.lines[0], quantity: 4 }] });
    expect(edited.status).toBe(200);
    expect((await lotOf(api, 'NK021002')).remaining).toBe(16);
    const withService = await api.post('/sales-vouchers', sale({ voucherNo: 'B063010', issueNo: 'XK065510', lines: [sline({ itemCode: 'DV1', itemName: 'Hàng DV1', warehouseCode: '', lotId: null })] }));
    expect(withService.status).toBe(201);
    expect(withService.body.lines[0]).toMatchObject({ lotId: null, waiting: false, costAmount: 0 });
    expect((await api.del(`/sales-vouchers/${first.id}`)).status).toBe(204);
    expect((await lotOf(api, 'NK021002')).remaining).toBe(20);
    expect((await api.get(`/sales-vouchers/${first.id}`)).status).toBe(404);
  });

  it('chứng từ thu tiền ngay cần số phiếu thu', async () => {
    const api = await login();
    expect((await api.post('/sales-vouchers', sale({ voucherNo: 'B063020', isPaid: true, isIssueStock: false, issueNo: '', lines: [sline({ lotId: null, debitAccount: '1111' })] }))).status).toBe(400);
    const paid = await api.post('/sales-vouchers', sale({ voucherNo: '', cashNo: 'PT03501', isPaid: true, isIssueStock: false, issueNo: '', lines: [sline({ lotId: null, debitAccount: '1111' })] }));
    expect(paid.status).toBe(201);
    expect(paid.body).toMatchObject({ isPaid: true, cashNo: 'PT03501', isIssueStock: false });
  });

  it('giao nhận: bắt đầu giao, giao xong, chặn sửa chứng từ đã giao, hủy xác nhận; danh sách hàng về', async () => {
    const api = await login();
    expect((await api.post('/purchase-vouchers', buy('NK021900', 5, 100_000, '2026-12-08'))).status).toBe(201);
    const lot = await lotOf(api, 'NK021900');
    const made = await api.post('/sales-vouchers', sale({ voucherNo: 'B063900', issueNo: 'XK065900', postingDate: '2026-12-08', voucherDate: '2026-12-08', issuePostingDate: '2026-12-08', issueDate: '2026-12-08', lines: [sline({ lotId: lot.id, quantity: 1 })] }));
    expect(made.body.message ?? made.status).toBe(201);
    const find = async () => ((await api.get('/delivery/shipments')).body as { id: string; status: string; lines: unknown[] }[]).find((s) => s.id === made.body.id)!;
    // Lập xong là "Chờ xuất kho" dù đã kiêm phiếu xuất kho; kho chưa lấy hàng thì chưa lên xe được.
    expect(await find()).toMatchObject({ status: 'pending', issued: true, pickedAt: null });
    expect((await api.post('/delivery/confirm', { ids: [made.body.id], status: 'shipping', at: '2026-12-08T08:00', deliverer: 'Tài xế' })).status).toBe(409);
    expect((await api.post('/delivery/confirm', { ids: [made.body.id], status: 'ready', at: '2026-12-07T07:00' })).status).toBe(400);
    expect((await api.post('/delivery/confirm', { ids: [made.body.id], status: 'ready', at: '2026-12-08T07:30' })).status).toBe(204);
    expect(await find()).toMatchObject({ status: 'ready', pickedAt: '2026-12-08T07:30', pickedBy: 'ADMIN' });
    expect((await api.post('/delivery/confirm', { ids: [made.body.id], status: 'shipping', at: '2026-12-08T07:00', deliverer: 'Tài xế' })).status).toBe(400);
    expect((await api.post('/delivery/confirm', { ids: [made.body.id], status: 'shipping', at: '2026-12-08T08:00', deliverer: '' })).status).toBe(400);
    expect((await api.post('/delivery/confirm', { ids: [made.body.id], status: 'shipping', at: '2026-12-07T08:00', deliverer: 'Tài xế' })).status).toBe(400);
    expect((await api.post('/delivery/confirm', { ids: [made.body.id], status: 'shipping', at: '2026-12-08T08:00', deliverer: 'Tài xế', vehicle: 'tau' })).status).toBe(400);
    expect((await api.post('/delivery/confirm', { ids: [made.body.id], status: 'shipping', at: '2026-12-08T08:00', deliverer: 'Tài xế', vehicle: 'car' })).status).toBe(204);
    expect(await find()).toMatchObject({ status: 'shipping', shippedAt: '2026-12-08T08:00', deliverer: 'Tài xế', vehicle: 'car' });
    // Vai trò Vận chuyển: chỉ thấy đơn gán cho mình, chỉ được bấm giao xong, không vào được phần khác.
    await createUser('taixe@example.com', 'Foodland@123', 'DELIVERY', { userCode: 'TAIXE', fullName: 'Tài xế' });
    await createUser('taixe2@example.com', 'Foodland@123', 'DELIVERY', { userCode: 'TAIXE2', fullName: 'Tài xế Hai' });
    const one = client(app);
    const two = client(app);
    expect((await one.login('taixe@example.com', 'Foodland@123')).status).toBe(204);
    expect((await two.login('taixe2@example.com', 'Foodland@123')).status).toBe(204);
    const mine = (await one.get('/delivery/shipments')).body as { id: string; deliverer: string }[];
    expect(mine.map((x) => x.id)).toEqual([made.body.id]);
    expect(((await two.get('/delivery/shipments')).body as unknown[]).length).toBe(0);
    expect((await one.get('/delivery/arrivals')).status).toBe(403);
    expect((await one.get('/sales-vouchers')).status).toBe(403);
    expect((await one.post(`/delivery/${made.body.id}/revert`)).status).toBe(403);
    expect((await one.post('/delivery/confirm', { ids: [made.body.id], status: 'ready', at: '2026-12-08T11:00' })).status).toBe(403);
    expect((await two.post('/delivery/confirm', { ids: [made.body.id], status: 'delivered', at: '2026-12-08T11:00', deliverer: 'Tài xế' })).status).toBe(403);
    expect((await one.post('/delivery/location', { latitude: 21, longitude: 105 })).status).toBe(204);
    expect((await two.post('/delivery/location', { latitude: 22, longitude: 106 })).status).toBe(204);
    expect(((await one.get('/delivery/drivers')).body as { name: string }[]).map((d) => d.name)).toEqual(['Tài xế']);
    expect(((await api.get('/delivery/drivers')).body as unknown[]).length).toBe(2);
    expect((await one.post('/delivery/confirm', { ids: [made.body.id], status: 'delivered', at: '2026-12-08T11:00', deliverer: 'Tài xế' })).status).toBe(204);
    // Giao xong vẫn nhớ phương tiện đã chọn lúc bắt đầu giao.
    expect(await find()).toMatchObject({ status: 'delivered', confirmedBy: 'TAIXE', vehicle: 'car', deliverer: 'Tài xế' });
    expect((await api.del(`/sales-vouchers/${made.body.id}`)).status).toBe(409);
    // Giao xong là chốt: không hủy xác nhận được.
    expect((await api.post(`/delivery/${made.body.id}/revert`)).status).toBe(409);
    expect(await find()).toMatchObject({ status: 'delivered' });
    // Chưa xuất kho thì hiện ở cột "Chờ xuất kho", chưa giao được.
    const notIssued = await api.post('/sales-vouchers', sale({ voucherNo: 'B063901', isIssueStock: false, issueNo: '', lines: [sline({ lotId: null, quantity: 1 })] }));
    expect(notIssued.status).toBe(201);
    const pending = ((await api.get('/delivery/shipments')).body as { id: string; status: string }[]).find((x) => x.id === notIssued.body.id);
    expect(pending).toMatchObject({ status: 'pending', issued: false });
    expect((await api.post('/delivery/confirm', { ids: [notIssued.body.id], status: 'ready', at: '2026-12-08T09:00' })).status).toBe(400);
    expect((await api.post('/delivery/confirm', { ids: [notIssued.body.id], status: 'shipping', at: '2026-12-08T09:00', deliverer: 'Tài xế' })).status).toBe(400);
    const arrivals = (await api.get('/delivery/arrivals')).body as { receiptNos: string; status: string; confirmedBy: string }[];
    expect(arrivals.find((a) => a.receiptNos === 'NK021900')).toMatchObject({ status: 'done', confirmedBy: 'ADMIN' });
  });
});
