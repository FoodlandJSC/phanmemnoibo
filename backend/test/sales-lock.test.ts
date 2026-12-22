import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { client, createApp, createUser, resetDatabase, TEST_DB_URL } from './helpers';

let app: NestFastifyApplication;
let customerId = '';
let supplierId = '';

const password = 'Foodland@123';
const today = new Date().toLocaleDateString('sv', { timeZone: 'Asia/Ho_Chi_Minh' });

beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', password, 'ADMIN');
  app = await createApp();
  const admin = await login();
  await admin.post('/catalog/units', { name: 'kg', description: '', isActive: true });
  customerId = (await admin.post('/objects', { code: 'KH001', name: 'Khách A', isCustomer: true, province: 'Hà Nội' })).body.id;
  supplierId = (await admin.post('/objects', { code: 'NCC01', name: 'NCC A', isVendor: true })).body.id;
  await admin.post('/warehouses', { code: 'K1', name: 'Kho 1' });
  await admin.post('/items', { code: 'VT1', name: 'Hàng 1', unit: 'kg', type: 'goods' });
});
afterAll(async () => {
  await app?.close();
});

async function login() {
  const api = client(app);
  expect((await api.login('admin@example.com', password)).status).toBe(204);
  return api;
}

const line = { itemCode: 'VT1', itemName: 'Hàng 1', unit: 'kg', warehouseCode: 'K1', quantity: 5, unitPrice: 100_000, vatRate: 8 };

describe('khóa sửa đơn đặt hàng và chứng từ bán đã giao xong', () => {
  it('giao xong trong ngày vẫn sửa được; qua ngày thì khóa cả đơn và chứng từ', async () => {
    const api = await login();
    const order = { orderNo: 'DDH0001', orderDate: today, customerId, customerName: 'Khách A', lines: [line] };
    const o = await api.post('/sales-orders', order);
    expect(o.status).toBe(201);
    expect(o.body.lockedReason).toBe('');
    const orderLine = o.body.lines[0].id;
    const buy = await api.post('/purchase-vouchers', {
      type: 'stock', isPaid: false, paymentMethod: 'cash', invoiceMode: 'none', voucherNo: 'NK030001', postingDate: today, voucherDate: today, supplierId, supplierName: 'NCC A', description: '',
      currencyCode: 'VND', exchangeRate: 1, shippingFee: 0,
      lines: [{ itemCode: 'VT1', itemName: 'Hàng 1', unit: 'kg', warehouseCode: 'K1', debitAccount: '156', creditAccount: '331', quantity: 20, unitPrice: 80_000, vatRate: 0, lotNo: 'NK030001' }],
    });
    expect(buy.body?.message ?? buy.status).toBe(201);
    const lots = (await api.get('/stock/lots?itemCode=VT1')).body as { id: string; receiptNo: string }[];
    const lotId = lots.find((l) => l.receiptNo === 'NK030001')!.id;
    const sale = {
      type: 1, isPaid: false, paymentMethod: 'cash', isIssueStock: true, voucherNo: 'B063001', cashNo: '', postingDate: today, voucherDate: today,
      issueNo: 'XK065501', issuePostingDate: today, issueDate: today, customerId, customerName: 'Khách A',
      lines: [{ ...line, salesOrderLineId: orderLine, lotId, debitAccount: '131', revenueAccount: '5111', vatAccount: '33311', costAccount: '632', inventoryAccount: '156' }],
    };
    const v = await api.post('/sales-vouchers', sale);
    expect(v.status).toBe(201);
    expect((await api.post('/delivery/confirm', { ids: [v.body.id], status: 'ready', at: `${today}T07:00` })).status).toBe(204);
    const ship = await api.post('/delivery/confirm', { ids: [v.body.id], status: 'shipping', at: `${today}T08:00`, deliverer: 'Tài xế' });
    expect(ship.body?.message ?? ship.status).toBe(204);
    const confirm = await api.post('/delivery/confirm', { ids: [v.body.id], status: 'delivered', at: `${today}T10:00`, deliverer: 'Tài xế' });
    expect(confirm.body?.message ?? confirm.status).toBe(204);

    // Cùng ngày: đơn và chứng từ vẫn sửa được dù đã giao xong.
    const sameDayOrder = await api.put(`/sales-orders/${o.body.id}`, { ...order, lines: [{ ...line, id: orderLine, quantity: 4 }], description: 'Sửa trong ngày' });
    expect(sameDayOrder.body?.message ?? sameDayOrder.status).toBe(200);
    expect(sameDayOrder.body.lockedReason).toBe('');
    const sameDayVoucher = await api.put(`/sales-vouchers/${v.body.id}`, { ...sale, description: 'Sửa trong ngày' });
    expect(sameDayVoucher.body.message ?? sameDayVoucher.status).toBe(200);

    // Lùi ngày giao về hôm kia: qua ngày thì khóa.
    const db = new pg.Client({ connectionString: TEST_DB_URL });
    await db.connect();
    await db.query(`UPDATE delivery_record SET delivered_at = delivered_at - interval '2 days', shipped_at = shipped_at - interval '2 days' WHERE sales_voucher_id = $1`, [v.body.id]);
    await db.end();

    const lockedOrder = await api.get(`/sales-orders/${o.body.id}`);
    expect(lockedOrder.body.lockedReason).toContain('Đơn đã giao xong');
    expect((await api.put(`/sales-orders/${o.body.id}`, { ...order, lines: [{ ...line, id: orderLine }], description: 'Sửa sau ngày' })).status).toBe(409);
    const lockedVoucher = await api.get(`/sales-vouchers/${v.body.id}`);
    expect(lockedVoucher.body.lockedReason).toContain('Chứng từ đã giao xong');
    expect((await api.put(`/sales-vouchers/${v.body.id}`, { ...sale, description: 'Sửa sau ngày' })).status).toBe(409);
    expect((await api.del(`/sales-vouchers/${v.body.id}`)).status).toBe(409);

    // Đã giao xong thì không hủy xác nhận được, nên không có đường mở khóa.
    expect((await api.post(`/delivery/${v.body.id}/revert`)).status).toBe(409);
    expect((await api.get(`/sales-orders/${o.body.id}`)).body.lockedReason).toContain('Đơn đã giao xong');
  });

  it('đơn chưa giao đủ hoặc chưa giao xong thì không khóa dù đã nhiều ngày', async () => {
    const api = await login();
    const order = { orderNo: 'DDH0002', orderDate: '2026-01-05', customerId, customerName: 'Khách A', lines: [line] };
    const o = await api.post('/sales-orders', order);
    expect(o.status).toBe(201);
    expect(o.body.lockedReason).toBe('');
    expect((await api.put(`/sales-orders/${o.body.id}`, { ...order, description: 'Đổi' })).status).toBe(200);
  });
});
