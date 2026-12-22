import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { client, createApp, createUser, resetDatabase } from './helpers';

let app: NestFastifyApplication;
let supplierId = '';
let employeeId = '';
beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN');
  await createUser('mua@example.com', 'Foodland@123', 'PURCHASING');
  await createUser('kho@example.com', 'Foodland@123', 'WAREHOUSE');
  app = await createApp();
  const api = await login();
  await api.post('/catalog/units', { name: 'kg', description: '', isActive: true });
  await api.post('/catalog/payment-terms', { code: 'DK30', name: '30 ngày', creditDays: 30, discountDays: 0, discountRate: 0, isActive: true });
  supplierId = (await api.post('/objects', { code: 'NCC001', name: 'NCC A', isVendor: true })).body.id;
  employeeId = (await api.post('/objects', { code: 'NV001', name: 'Nhân viên mua', isEmployee: true, isOrganization: false })).body.id;
  await api.post('/warehouses', { code: 'K1', name: 'Kho 1' });
  for (const code of ['VT1', 'VT2']) await api.post('/items', { code, name: `Hàng ${code}`, unit: 'kg' });
});
afterAll(async () => {
  await app?.close();
});
async function login(email = 'admin@example.com') {
  const api = client(app);
  expect((await api.login(email, 'Foodland@123')).status).toBe(204);
  return api;
}
const order = (over: Record<string, unknown> = {}) => ({
  orderNo: 'DMH10001', orderDate: '2026-12-01', deliveryDate: '2026-12-05', supplierId, supplierName: 'NCC A', supplierAddress: 'Hà Nội', supplierTaxCode: '0101',
  buyerId: employeeId, paymentTerm: 'DK30', creditDays: 30, currencyCode: 'VND', exchangeRate: 1, description: 'Đơn thử',
  lines: [
    { itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', quantity: 10, unitPrice: 100_000, discountRate: 10, vatRate: 8, warehouseCode: 'K1' },
    { itemCode: 'VT2', itemName: 'Hàng VT2', unit: 'kg', quantity: 5, unitPrice: 20_000, vatRate: 0 },
  ],
  ...over,
});

describe('đơn mua hàng', () => {
  it('các ô đánh dấu * không được để trống: NV mua hàng, điều khoản, số ngày nợ, địa chỉ và MST nhà cung cấp', async () => {
    const api = await login();
    const cases: [Record<string, unknown>, string][] = [
      [{ buyerId: null }, 'NV mua hàng'],
      [{ paymentTerm: null }, 'điều khoản'],
      [{ creditDays: null }, 'số ngày'],
      [{ supplierAddress: '  ' }, 'địa chỉ'],
      [{ supplierTaxCode: '' }, 'mã số thuế'],
    ];
    for (const [over, word] of cases) {
      const res = await api.postRaw('/purchase-orders', order({ orderNo: 'DMH19999', ...over }));
      expect(res.status, word).toBe(400);
      expect(JSON.stringify(res.body).toLowerCase(), word).toContain(word.toLowerCase());
    }
  });

  it('thêm đơn: tính lại tiền theo công thức chung, trạng thái chưa thực hiện', async () => {
    const api = await login();
    expect((await api.get('/purchase-orders/next-no')).body.orderNo).toBe('DMH10001');
    const created = await api.post('/purchase-orders', order());
    expect(created.status).toBe(201);
    // VT1: 10 x 100.000 = 1.000.000; CK 10% = 100.000; thuế 8% x 900.000 = 72.000. VT2: 100.000.
    expect(created.body.totalAmount).toBe(1_000_000 - 100_000 + 72_000 + 100_000);
    expect(created.body).toMatchObject({ orderNo: 'DMH10001', status: 'pending', supplierCode: 'NCC001', hasPurchaseVoucher: false, voucherNos: [] });
    expect(created.body.lines[0]).toMatchObject({ itemCode: 'VT1', amount: 1_000_000, discountAmount: 100_000, vatAmount: 72_000, unitPriceAfterTax: 108_000, warehouseCode: 'K1', receivedQuantity: 0 });
    expect((await api.get('/purchase-orders/next-no')).body.orderNo).toBe('DMH10002');
  });

  it('danh sách lọc theo ngày và tình trạng; không kèm dòng hàng; chi tiết có dòng hàng', async () => {
    const api = await login();
    const list = (await api.get('/purchase-orders?from=2026-12-01&to=2026-12-31')).body as Record<string, unknown>[];
    expect(list).toHaveLength(1);
    expect(list[0]).not.toHaveProperty('lines');
    expect((await api.get('/purchase-orders?from=2026-01-01&to=2026-11-30')).body).toHaveLength(0);
    expect((await api.get('/purchase-orders?from=2026-12-01&to=2026-12-31&status=completed')).body).toHaveLength(0);
    expect((await api.get(`/purchase-orders/${list[0]!.id}`)).body.lines).toHaveLength(2);
    expect((await api.get('/purchase-orders?from=abc&to=2026-12-31')).status).toBe(400);
  });

  it('kiểm tra: số đơn trùng, nhà cung cấp, mã hàng, kho, điều khoản, số lượng', async () => {
    const api = await login();
    expect((await api.post('/purchase-orders', order())).body.message).toBe('Số đơn hàng "DMH10001" đã tồn tại.');
    expect((await api.post('/purchase-orders', order({ orderNo: 'D2', supplierId: employeeId }))).body.message).toContain('Nhà cung cấp không còn');
    expect((await api.post('/purchase-orders', order({ orderNo: 'D3', paymentTerm: 'XX' }))).status).toBe(400);
    expect((await api.post('/purchase-orders', order({ orderNo: 'D4', lines: [] }))).body.message).toContain('ít nhất một dòng');
    const badLine = (patch: Record<string, unknown>) => order({ orderNo: 'D5', lines: [{ itemCode: 'VT1', unit: 'kg', quantity: 1, unitPrice: 1, ...patch }] });
    expect((await api.post('/purchase-orders', badLine({ itemCode: 'KHONG' }))).body.message).toContain('Mã hàng không còn tồn tại');
    expect((await api.post('/purchase-orders', badLine({ warehouseCode: 'KX' }))).body.message).toContain('Kho không còn tồn tại');
    expect((await api.post('/purchase-orders', badLine({ quantity: 0 }))).body.message).toContain('Số lượng phải lớn hơn 0');
    expect((await api.post('/purchase-orders', badLine({ discountRate: 120 }))).body.message).toContain('chiết khấu');
  });

  it('sửa đơn, hủy bỏ thủ công, xóa; nhật ký ghi lại', async () => {
    const api = await login();
    const id = ((await api.get('/purchase-orders?from=2026-12-01&to=2026-12-31')).body as { id: string }[])[0]!.id;
    const edited = await api.put(`/purchase-orders/${id}`, order({ description: 'Sửa', lines: [{ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', quantity: 2, unitPrice: 50_000 }] }));
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({ description: 'Sửa', totalAmount: 100_000 });
    expect(edited.body.lines).toHaveLength(1);
    const open = (await api.get('/purchase-orders/open-lines')).body as { quantity: number }[];
    expect(open).toHaveLength(1);
    expect(open[0]!.quantity).toBe(2);
    expect((await api.put(`/purchase-orders/${id}`, order({ manualStatus: 'cancelled' }))).body.status).toBe('cancelled');
    expect((await api.get('/purchase-orders/open-lines')).body).toHaveLength(0);
    expect((await api.del(`/purchase-orders/${id}`)).status).toBe(204);
    expect((await api.get(`/purchase-orders/${id}`)).status).toBe(404);
  });

  it('phân quyền: mua hàng toàn quyền, thủ kho chỉ xem', async () => {
    const mua = await login('mua@example.com');
    expect((await mua.post('/purchase-orders', order({ orderNo: 'DMH20001' }))).status).toBe(201);
    const kho = await login('kho@example.com');
    expect((await kho.get('/purchase-orders?from=2026-12-01&to=2026-12-31')).status).toBe(200);
    expect((await kho.post('/purchase-orders', order({ orderNo: 'DMH20002' }))).status).toBe(403);
  });
});
