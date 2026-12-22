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
  await api.post('/warehouses', { code: 'K1', name: 'Kho 1' });
  for (const code of ['VT1', 'VT2']) await api.post('/items', { code, name: `Hàng ${code}`, unit: 'kg' });
});
afterAll(async () => {
  await app?.close();
});
async function login() {
  const api = client(app);
  expect((await api.login('admin@example.com', 'Foodland@123')).status).toBe(204);
  return api;
}
const line = (over: Record<string, unknown> = {}) => ({ itemCode: 'VT1', itemName: 'Hàng VT1', unit: 'kg', warehouseCode: 'K1', debitAccount: '156', creditAccount: '331', quantity: 10, unitPrice: 100_000, discountRate: 10, vatRate: 8, vatAccount: '1331', lotNo: 'L1', expiryDate: '2027-06-30', ...over });
const voucher = (over: Record<string, unknown> = {}) => ({
  type: 'stock', isPaid: false, paymentMethod: 'cash', invoiceMode: 'none', voucherNo: 'NK021001', postingDate: '2026-12-02', voucherDate: '2026-12-02',
  supplierId, supplierName: 'NCC A', supplierAddress: '', supplierTaxCode: '0101', description: 'Mua hàng', paymentTerm: null, creditDays: null, dueDate: null,
  currencyCode: 'VND', exchangeRate: 1, shippingFee: 0, lines: [line()], ...over,
});

describe('chứng từ mua hàng', () => {
  it('mua nhập kho chưa thanh toán: tính tiền, sinh phiếu nhập, lô, sổ cái', async () => {
    const api = await login();
    expect((await api.get('/purchase-vouchers/next-numbers')).body).toEqual({ voucherNo: 'NK021001', cashNo: 'PC03897' });
    const created = await api.post('/purchase-vouchers', voucher({ shippingFee: 50_000, shippingPayee: 'supplier' }));
    expect(created.status).toBe(201);
    // 10 x 100.000 = 1.000.000; CK 100.000; thuế 72.000; giá trị nhập kho 972.000; phí vận chuyển 50.000.
    expect(created.body.lines[0]).toMatchObject({ amount: 1_000_000, discountAmount: 100_000, vatAmount: 72_000, stockValue: 972_000, shippingAmount: 50_000, warehouseCode: 'K1', lotNo: 'L1', expiryDate: '2027-06-30' });
    expect(created.body).toMatchObject({ voucherNo: 'NK021001', supplierCode: 'NCC001', isPaid: false, type: 'stock' });

    const stock = await api.get('/stock/lots?itemCode=VT1');
    expect(stock.body).toHaveLength(1);
    expect(stock.body[0]).toMatchObject({ receiptNo: 'NK021001', quantity: 10, unitCost: 102_200, warehouseCode: 'K1', lotNo: 'L1', remaining: 10 });
    expect((await api.get('/purchase-vouchers/next-numbers')).body.voucherNo).toBe('NK021002');
    expect((await api.post('/purchase-vouchers', voucher())).status).toBe(409);
  });

  it('thanh toán ngay cần phiếu chi; chi tiền mặt lập quỹ tiền mặt mặc định', async () => {
    const api = await login();
    expect((await api.post('/purchase-vouchers', voucher({ voucherNo: 'NK021002', isPaid: true }))).status).toBe(400);
    const paid = await api.post('/purchase-vouchers', voucher({ voucherNo: 'NK021002', isPaid: true, cashNo: 'PC03897', cashPostingDate: '2026-12-02', cashDate: '2026-12-02', lines: [line({ creditAccount: '1111', lotNo: '' })] }));
    expect(paid.status).toBe(201);
    expect(paid.body).toMatchObject({ isPaid: true, cashNo: 'PC03897', paymentMethod: 'cash' });
    expect((await api.post('/purchase-vouchers', voucher({ voucherNo: 'NK021003', isPaid: true, paymentMethod: 'transfer', cashNo: 'PC03898', cashPostingDate: '2026-12-02', cashDate: '2026-12-02' }))).status).toBe(400);
  });

  it('mua không qua kho không sinh lô; chứng từ chi phí 1562 phân bổ vào chứng từ nhập kho', async () => {
    const api = await login();
    const cost = await api.post('/purchase-vouchers', voucher({ type: 'direct', voucherNo: 'MH0001', lines: [line({ warehouseCode: '', debitAccount: '1562', quantity: 1, unitPrice: 200_000, discountRate: 0, vatRate: 0, lotNo: '', expiryDate: null })] }));
    expect(cost.status).toBe(201);
    const costs = await api.get('/purchase-vouchers/cost-vouchers?from=2026-12-01&to=2026-12-31');
    expect(costs.body).toHaveLength(1);
    expect(costs.body[0]).toMatchObject({ voucherNo: 'MH0001', total: 200_000, allocated: 0 });

    const link = { costVoucherId: cost.body.id, amount: 150_000 };
    expect((await api.post('/purchase-vouchers', voucher({ voucherNo: 'NK021010', costLinks: [{ ...link, amount: 250_000 }] }))).status).toBe(400);
    const stock = await api.post('/purchase-vouchers', voucher({ voucherNo: 'NK021010', costLinks: [link], lines: [line({ itemCode: 'VT2', itemName: 'Hàng VT2', lotNo: '' })] }));
    expect(stock.status).toBe(201);
    expect(stock.body.lines[0].costAmount).toBe(150_000);
    expect((await api.get('/purchase-vouchers/cost-vouchers?from=2026-12-01&to=2026-12-31')).body[0].allocated).toBe(150_000);
    // Chứng từ chi phí đã phân bổ thì không sửa, xóa.
    expect((await api.del(`/purchase-vouchers/${cost.body.id}`)).status).toBe(409);
    const lots = await api.get('/stock/lots?itemCode=VT2');
    expect(lots.body[0].unitCost).toBe(Math.round((972_000 + 150_000) / 10 * 10000) / 10000);
  });

  it('sửa và xóa: chưa xuất thì được; đọc lại theo ngày', async () => {
    const api = await login();
    const list = (await api.get('/purchase-vouchers?from=2026-12-01&to=2026-12-31')).body as { id: string; voucherNo: string }[];
    expect(list.map((v) => v.voucherNo)).toContain('NK021001');
    const target = list.find((v) => v.voucherNo === 'NK021001')!;
    const body = (await api.get(`/purchase-vouchers/${target.id}`)).body;
    const edited = await api.put(`/purchase-vouchers/${target.id}`, { ...body, lines: [{ ...body.lines[0], quantity: 20 }] });
    expect(edited.status).toBe(200);
    expect(edited.body.lines[0].stockValue).toBe(1_944_000);
    expect(((await api.get('/stock/lots?itemCode=VT1')).body as { receiptNo: string; quantity: number }[]).find((l) => l.receiptNo === 'NK021001')!.quantity).toBe(20);
    expect((await api.del(`/purchase-vouchers/${target.id}`)).status).toBe(204);
    expect(((await api.get('/stock/lots?itemCode=VT1')).body as { receiptNo: string }[]).filter((l) => l.receiptNo === 'NK021001')).toHaveLength(0);
  });

  it('các ô đánh dấu * không được để trống: NV mua hàng, người giao hàng, điều khoản, số ngày nợ, hạn thanh toán', async () => {
    const api = await login();
    const emp = await api.post('/objects', { code: 'NV901', name: 'NV mua', isEmployee: true });
    const full = voucher({ voucherNo: 'NK029001', buyerId: emp.body.id, deliverer: 'Tài xế', paymentTerm: 'NET30', creditDays: 30, dueDate: '2026-01-01' });
    const reject = async (over: Record<string, unknown>, text: string) => {
      const res = await api.postRaw('/purchase-vouchers', { ...full, ...over });
      expect(res.status, text).toBe(400);
      expect(res.body.message).toContain(text);
    };
    await reject({ buyerId: null }, 'NV mua hàng');
    await reject({ deliverer: '  ' }, 'người giao hàng');
    await reject({ paymentTerm: null }, 'điều khoản');
    await reject({ creditDays: null }, 'số ngày được nợ');
    await reject({ dueDate: null }, 'hạn thanh toán');
    expect((await api.postRaw('/purchase-vouchers', full)).status).toBe(201);
    // Đã trả tiền ngay thì không cần điều khoản; mua không qua kho thì không cần người giao.
    const direct = await api.postRaw('/purchase-vouchers', voucher({ type: 'direct', voucherNo: 'MH029001', isPaid: true, cashNo: 'PC039001', cashPostingDate: '2026-12-02', cashDate: '2026-12-02', buyerId: emp.body.id, lines: [line({ warehouseCode: '' })] }));
    expect(direct.status, JSON.stringify(direct.body)).toBe(201);
  });
});
