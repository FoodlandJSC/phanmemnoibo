/** Đơn chuyển từ MISA: số đã nhận, đã giao, đã xuất hóa đơn không có chứng từ đi kèm (migration 0025). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { client, createApp, createUser, resetDatabase, TEST_DB_URL } from './helpers';

let app: NestFastifyApplication;
let supplierId = '';
let customerId = '';
let itemId = '';
beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN');
  app = await createApp();
  const api = await login();
  await api.post('/catalog/units', { name: 'kg', description: '', isActive: true });
  supplierId = (await api.post('/objects', { code: 'NCC001', name: 'NCC A', isVendor: true })).body.id;
  customerId = (await api.post('/objects', { code: 'KH001', name: 'Khách A', isCustomer: true, province: 'Hà Nội' })).body.id;
  itemId = (await api.post('/items', { code: 'VT1', name: 'Hàng 1', unit: 'kg' })).body.id;
  await api.post('/items', { code: 'VT2', name: 'Hàng 2', unit: 'kg' });
});
afterAll(async () => {
  await app?.close();
});
async function login() {
  const api = client(app);
  expect((await api.login('admin@example.com', 'Foodland@123')).status).toBe(204);
  return api;
}
async function run(query: string, params: unknown[] = []) {
  const db = new pg.Client({ connectionString: TEST_DB_URL });
  await db.connect();
  await db.query(query, params);
  await db.end();
}
const stockOf = async (api: Awaited<ReturnType<typeof login>>) => {
  const rows = (await api.get('/stock/overview')).body as { code: string; incomingQuantity: number; orderedQuantity: number }[];
  return rows.find((r) => r.code === 'VT1');
};

describe('số đã thực hiện mang từ phần mềm cũ', () => {
  it('đơn mua: hiện số đã nhận, trừ khỏi "Đang về", Lưu lại vẫn giữ, đổi mặt hàng thì bỏ', async () => {
    const api = await login();
    const input = { orderNo: 'DMH1', orderDate: '2026-12-01', supplierId, supplierName: 'NCC A', currencyCode: 'VND', exchangeRate: 1, lines: [{ itemCode: 'VT1', itemName: 'Hàng 1', unit: 'kg', quantity: 10, unitPrice: 1000 }] };
    const created = (await api.post('/purchase-orders', input)).body;
    await run('UPDATE purchase_order_line SET received_before = 4 WHERE line_id = $1', [created.lines[0].id]);

    const loaded = (await api.get(`/purchase-orders/${created.id}`)).body;
    expect(loaded.status).toBe('inProgress');
    expect(loaded.lines[0].receivedQuantity).toBe(4);
    expect((await stockOf(api))?.incomingQuantity).toBe(6);

    const saved = await api.put(`/purchase-orders/${created.id}`, { ...input, lines: [{ ...input.lines[0], id: loaded.lines[0].id, quantity: 12 }] });
    expect(saved.body.lines[0]).toMatchObject({ quantity: 12, receivedQuantity: 4 });

    const changed = await api.put(`/purchase-orders/${created.id}`, { ...input, lines: [{ ...input.lines[0], id: saved.body.lines[0].id, itemCode: 'VT2' }] });
    expect(changed.body.lines[0].receivedQuantity).toBe(0);
  });

  it('đơn bán: hiện số đã giao và giá trị đã xuất hóa đơn, trừ khỏi "Khách đặt", Lưu lại vẫn giữ', async () => {
    const api = await login();
    const input = { orderNo: 'DDH1', orderDate: '2026-12-01', customerId, customerName: 'Khách A', currencyCode: 'VND', exchangeRate: 1, lines: [{ itemCode: 'VT1', itemName: 'Hàng 1', unit: 'kg', quantity: 10, unitPrice: 1000, amount: 10_000 }] };
    const created = (await api.post('/sales-orders', input)).body;
    await run('UPDATE sales_order_line SET delivered_before = 10 WHERE line_id = $1', [created.lines[0].id]);
    await run('UPDATE sales_order SET invoiced_before = 7000 WHERE sales_order_id = $1', [created.id]);

    const loaded = (await api.get(`/sales-orders/${created.id}`)).body;
    expect(loaded).toMatchObject({ status: 'completed', invoicedAmount: 7000 });
    expect(loaded.lines[0].deliveredQuantity).toBe(10);
    expect((await stockOf(api))?.orderedQuantity).toBe(0);
    expect((await api.get('/sales-orders/open-lines')).body).toHaveLength(0);

    const saved = await api.put(`/sales-orders/${created.id}`, { ...input, lines: [{ ...input.lines[0], id: loaded.lines[0].id, quantity: 15, amount: 15_000 }] });
    expect(saved.body.lines[0]).toMatchObject({ quantity: 15, deliveredQuantity: 10 });
    expect(saved.body.invoicedAmount).toBe(7000);
    expect((await stockOf(api))?.orderedQuantity).toBe(5);
  });

  it('đơn giá mua gần nhất: dùng giá cũ khi chưa có chứng từ mua, Lưu vật tư không làm mất', async () => {
    const api = await login();
    await run("INSERT INTO item_price (item_id, price_kind, currency_code, price) VALUES ($1, 'PURCHASE_LAST', 'VND', 900)", [itemId]);
    const find = async () => ((await api.get('/items')).body as { id: string; lastPurchasePrice: number }[]).find((i) => i.id === itemId)!;
    expect((await find()).lastPurchasePrice).toBe(900);
    expect((await api.put(`/items/${itemId}`, { code: 'VT1', name: 'Hàng 1 đã sửa', unit: 'kg' })).status).toBe(200);
    expect((await find()).lastPurchasePrice).toBe(900);
  });
});
