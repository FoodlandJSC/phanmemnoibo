import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { client, createApp, createUser, ensureEmployee, resetDatabase } from './helpers';

/** Các ô đánh dấu * không được để trống [XÁC NHẬN 21/12/2026]: bên mua đã có test riêng, đây là bên bán, kho, quỹ và danh mục. */
let app: NestFastifyApplication;
let customerId = '';
let sellerId = '';
beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN');
  app = await createApp();
  const api = await login();
  await api.post('/catalog/units', { name: 'kg', description: '', isActive: true });
  await api.post('/warehouses', { code: 'K1', name: 'Kho 1', isActive: true });
  customerId = (await api.post('/objects', { code: 'KH001', name: 'Khách A', isCustomer: true, province: 'Hà Nội' })).body.id;
  await api.post('/items', { code: 'VT1', name: 'Hàng 1', unit: 'kg' });
  sellerId = await ensureEmployee('NVBAN-TEST', 'NV bán hàng (test)');
});
afterAll(async () => {
  await app?.close();
});
async function login() {
  const api = client(app);
  expect((await api.login('admin@example.com', 'Foodland@123')).status).toBe(204);
  return api;
}
const lines = [{ itemCode: 'VT1', itemName: 'Hàng 1', unit: 'kg', warehouseCode: 'K1', quantity: 1, unitPrice: 10_000, amount: 10_000, vatRate: 0, vatAmount: 0 }];

/** Gửi đúng như đã viết (không điền sẵn) và mong bị từ chối với lời nhắc chứa `text`. */
async function reject(api: ReturnType<typeof client>, url: string, body: object, text: string) {
  const res = await api.postRaw(url, body);
  expect(res.status, `${url}: ${text}`).toBe(400);
  expect(JSON.stringify(res.body).toLowerCase(), `${url}: ${text}`).toContain(text.toLowerCase());
}

describe('các ô bắt buộc: bán hàng', () => {
  it('báo giá, đơn đặt hàng, chứng từ bán phải có NV bán hàng, ghi nợ phải có điều khoản', async () => {
    const api = await login();
    const head = { customerId, customerName: 'Khách A', currencyCode: 'VND', exchangeRate: 1, lines };
    await reject(api, '/quotations', { ...head, quoteNo: 'BG1', quoteDate: '2026-12-01' }, 'NV bán hàng');
    const order = { ...head, orderNo: 'DDH1', orderDate: '2026-12-01', deliveryDate: '2026-12-05' };
    await reject(api, '/sales-orders', order, 'NV bán hàng');
    await reject(api, '/sales-orders', { ...order, salesPersonId: sellerId }, 'điều khoản thanh toán');
    await reject(api, '/sales-orders', { ...order, salesPersonId: sellerId, paymentTerm: 'DKTEST' }, 'số ngày được nợ');
    const voucher = { ...head, type: 1, isPaid: false, voucherNo: 'B1', voucherDate: '2026-12-01', postingDate: '2026-12-01', isIssueStock: false, withInvoice: false };
    await reject(api, '/sales-vouchers', voucher, 'NV bán hàng');
    await reject(api, '/sales-vouchers', { ...voucher, salesPersonId: sellerId }, 'điều khoản thanh toán');
    await reject(api, '/sales-vouchers', { ...voucher, salesPersonId: sellerId, paymentTerm: 'DKTEST', creditDays: 30 }, 'hạn thanh toán');
  });
});

describe('các ô bắt buộc: kho và quỹ', () => {
  const dates = { postingDate: '2026-12-01', voucherDate: '2026-12-01' };
  const inLine = { itemCode: 'VT1', itemName: 'Hàng 1', unit: 'kg', warehouseCode: 'K1', debitAccount: '156', creditAccount: '3381', quantity: 1, unitPrice: 10_000 };
  const outLine = { ...inLine, debitAccount: '642', creditAccount: '156', lotId: '1' };
  const moveLine = { itemCode: 'VT1', itemName: 'Hàng 1', fromWarehouse: 'K1', toWarehouse: 'K1', unit: 'kg', quantity: 1, lotId: '1' };

  it('phiếu nhập, phiếu xuất, chuyển kho phải có diễn giải, lý do, người giao/nhận', async () => {
    const api = await login();
    const receipt = { ...dates, type: 'other', receiptNo: 'NK1', lines: [inLine] };
    await reject(api, '/stock-vouchers', { ...receipt, deliverer: 'An', description: '' }, 'diễn giải');
    await reject(api, '/stock-vouchers', { ...receipt, deliverer: '', description: 'Nhập' }, 'người giao hàng');
    await reject(api, '/stock-vouchers', { ...receipt, type: 'salesReturn', deliverer: 'An', description: 'Nhập' }, 'NV bán hàng');
    await reject(api, '/stock-vouchers', { ...receipt, type: 'salesReturn', salesPersonId: sellerId, deliverer: 'An', description: 'Nhập' }, 'số chứng từ hàng bán bị trả lại');
    await reject(api, '/stock-vouchers', { ...receipt, type: 'production', deliverer: '', description: 'Nhập' }, 'số lệnh sản xuất');
    const issue = { ...dates, issueNo: 'XK1', lines: [outLine] };
    await reject(api, '/stock-issues', { ...issue, receiver: '', reason: 'Xuất' }, 'người nhận');
    await reject(api, '/stock-issues', { ...issue, receiver: 'An', reason: '' }, 'lý do xuất');
    await reject(api, '/stock-transfers', { ...dates, transferNo: 'CK1', description: '', lines: [moveLine] }, 'diễn giải');
  });

  it('phiếu thu chi phải có lý do; chuyển tiền nội bộ phải có lý do chuyển', async () => {
    const api = await login();
    const cashLine = { description: 'Thu', debitAccount: '1111', creditAccount: '131', amount: 1000 };
    const base = { ...dates, method: 'cash', reason: 'other', reasonText: '', lines: [cashLine] };
    await reject(api, '/cash', { ...base, kind: 'receipt', voucherNo: 'PT1' }, 'lý do thu');
    await reject(api, '/cash', { ...base, kind: 'payment', voucherNo: 'PC1' }, 'lý do chi');
    await reject(api, '/bank-transfers', { ...dates, transferNo: 'CT1', fromAccountId: '1', toAccountId: '2', reason: '', lines: [{ description: 'Chuyển', debitAccount: '1121', creditAccount: '1121', amount: 1000 }] }, 'lý do chuyển');
  });
});

describe('các ô bắt buộc: trả lại hàng mua', () => {
  it('phải có NV mua hàng và chọn từ chứng từ mua gốc', async () => {
    const api = await login();
    const supplierId = (await api.post('/objects', { code: 'NCC001', name: 'NCC A', isVendor: true })).body.id as string;
    const line = { itemCode: 'VT1', itemName: 'Hàng 1', unit: 'kg', warehouseCode: 'K1', lotId: '1', debitAccount: '331', creditAccount: '156', quantity: 1, unitPrice: 10_000, vatRate: 0, vatAccount: '1331' };
    const ret = { settlement: 'offsetDebt', isStockOut: true, supplierId, supplierName: 'NCC A', postingDate: '2026-12-01', voucherDate: '2026-12-01', issueNo: 'XK1', currencyCode: 'VND', exchangeRate: 1, lines: [line] };
    await reject(api, '/purchase-returns', ret, 'NV mua hàng');
    await reject(api, '/purchase-returns', { ...ret, buyerId: sellerId }, 'chứng từ mua gốc');
  });
});

describe('các ô bắt buộc: danh mục', () => {
  it('khách hàng, nhà cung cấp phải có địa chỉ; hàng hóa phải có nhóm, dịch vụ thì không', async () => {
    const api = await login();
    await reject(api, '/objects', { code: 'KH009', name: 'Khách B', isCustomer: true, province: 'Hà Nội', address: '' }, 'địa chỉ');
    await reject(api, '/objects', { code: 'NCC009', name: 'NCC B', isVendor: true, address: '' }, 'địa chỉ');
    await reject(api, '/items', { code: 'VT9', name: 'Hàng 9', unit: 'kg', type: 'goods' }, 'nhóm');
    expect((await api.postRaw('/items', { code: 'DV9', name: 'Dịch vụ 9', unit: 'kg', type: 'service' })).status).toBe(201);
  });
});
