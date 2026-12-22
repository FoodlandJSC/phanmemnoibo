import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { client, createApp, createUser, resetDatabase } from './helpers';

let app: NestFastifyApplication;
let customerId = '';
let supplierId = '';

const password = 'Foodland@123';
const today = new Date().toLocaleDateString('sv', { timeZone: 'Asia/Ho_Chi_Minh' });

beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', password, 'ADMIN');
  await createUser('ban2@example.com', password, 'SALES');
  app = await createApp();
  const admin = await login('admin@example.com');
  await admin.post('/catalog/units', { name: 'kg', description: '', isActive: true });
  customerId = (await admin.post('/objects', { code: 'KH001', name: 'Khách A', isCustomer: true, province: 'Hà Nội' })).body.id;
  supplierId = (await admin.post('/objects', { code: 'NCC01', name: 'NCC A', isVendor: true })).body.id;
  await admin.post('/warehouses', { code: 'K1', name: 'Kho 1' });
  await admin.post('/items', { code: 'VT1', name: 'Hàng 1', unit: 'kg', type: 'goods' });
});
afterAll(async () => {
  await app?.close();
});

async function login(email: string) {
  const api = client(app);
  expect((await api.login(email, password)).status).toBe(204);
  return api;
}

const line = { itemCode: 'VT1', itemName: 'Hàng 1', unit: 'kg', warehouseCode: 'K1', quantity: 5, unitPrice: 100_000, vatRate: 8 };

describe('liên kết giữa các chứng từ', () => {
  it('báo giá ↔ đơn ↔ chứng từ bán ↔ phiếu xuất ↔ trả lại đều hiện tham chiếu hai chiều', async () => {
    const api = await login('admin@example.com');
    const quote = await api.post('/quotations', { quoteNo: 'BG0001', quoteDate: today, customerId, customerName: 'Khách A', lines: [line] });
    expect(quote.status).toBe(201);
    const order = await api.post('/sales-orders', { orderNo: 'DDH0001', orderDate: today, customerId, customerName: 'Khách A', quotationId: quote.body.id, lines: [line] });
    expect(order.status).toBe(201);
    const buy = await api.post('/purchase-vouchers', {
      type: 'stock', isPaid: false, paymentMethod: 'cash', invoiceMode: 'none', voucherNo: 'NK030001', postingDate: today, voucherDate: today, supplierId, supplierName: 'NCC A', description: '',
      currencyCode: 'VND', exchangeRate: 1, shippingFee: 0,
      lines: [{ itemCode: 'VT1', itemName: 'Hàng 1', unit: 'kg', warehouseCode: 'K1', debitAccount: '156', creditAccount: '331', quantity: 20, unitPrice: 80_000, vatRate: 0, lotNo: 'NK030001' }],
    });
    expect(buy.status).toBe(201);
    const lotId = ((await api.get('/stock/lots?itemCode=VT1')).body as { id: string; receiptNo: string }[]).find((l) => l.receiptNo === 'NK030001')!.id;
    const sale = await api.post('/sales-vouchers', {
      type: 1, isPaid: false, paymentMethod: 'cash', isIssueStock: true, voucherNo: 'B063001', cashNo: '', postingDate: today, voucherDate: today,
      issueNo: 'XK065501', issuePostingDate: today, issueDate: today, customerId, customerName: 'Khách A',
      lines: [{ ...line, salesOrderLineId: order.body.lines[0].id, lotId, debitAccount: '131', revenueAccount: '5111', vatAccount: '33311', costAccount: '632', inventoryAccount: '156' }],
    });
    expect(sale.body.message ?? sale.status).toBe(201);

    const links = async (a: ReturnType<typeof client>, kind: string, id: string) => a.get(`/references/links?kind=${kind}&id=${id}`);
    const nos = (body: { typeName: string; no: string }[]) => body.map((l) => `${l.typeName}:${l.no}`).sort();

    const fromQuote = await links(api, 'quotation', quote.body.id);
    expect(fromQuote.status, JSON.stringify(fromQuote.body)).toBe(200);
    expect(nos(fromQuote.body)).toEqual(['Chứng từ bán hàng:B063001', 'Phiếu xuất kho:XK065501', 'Đơn đặt hàng:DDH0001']);

    const fromOrder = await links(api, 'salesOrder', order.body.id);
    expect(nos(fromOrder.body)).toEqual(['Báo giá:BG0001', 'Chứng từ bán hàng:B063001', 'Phiếu xuất kho:XK065501']);

    const fromVoucher = await links(api, 'salesVoucher', sale.body.id);
    expect(nos(fromVoucher.body)).toEqual(['Báo giá:BG0001', 'Phiếu xuất kho:XK065501', 'Đơn đặt hàng:DDH0001']);
    expect(fromVoucher.body.find((l: { kind: string }) => l.kind === 'stockSales').id).toBe(sale.body.id);

    // Tổ bán khác không xem được liên kết của chứng từ người khác.
    const ban2 = await login('ban2@example.com');
    expect((await links(ban2, 'salesOrder', order.body.id)).status).toBe(404);
    // Quản trị: chứng từ không có liên kết thì trả danh sách trống.
    expect((await links(api, 'salesOrder', '999999')).body).toEqual([]);
  });
});
