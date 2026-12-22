import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { client, createApp, createUser, linkEmployee, resetDatabase } from './helpers';

let app: NestFastifyApplication;
let nv1 = '';
let nv2 = '';
let own = '';
let other = '';

const password = 'Foodland@123';

beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', password, 'ADMIN');
  await createUser('ban1@example.com', password, 'SALES');
  await createUser('ban2@example.com', password, 'SALES');
  await createUser('ban3@example.com', password, 'SALES');
  app = await createApp();
  const admin = await login('admin@example.com');
  nv1 = (await admin.post('/objects', { code: 'NV001', name: 'Nhân viên 1', isEmployee: true })).body.id;
  nv2 = (await admin.post('/objects', { code: 'NV002', name: 'Nhân viên 2', isEmployee: true })).body.id;
  await linkEmployee('ban1@example.com', nv1);
  await linkEmployee('ban2@example.com', nv2);
  own = (await admin.post('/objects', { code: 'KH001', name: 'Khách của NV1', isCustomer: true, province: 'Hà Nội', salesPersonId: nv1 })).body.id;
  other = (await admin.post('/objects', { code: 'KH002', name: 'Khách của NV2', isCustomer: true, province: 'Hà Nội', salesPersonId: nv2 })).body.id;
  await admin.post('/objects', { code: 'KH003', name: 'Khách chưa giao ai', isCustomer: true, province: 'Hà Nội' });
  await admin.post('/objects', { code: 'NCC001', name: 'Nhà cung cấp', isVendor: true });
});
afterAll(async () => {
  await app?.close();
});

async function login(email: string) {
  const api = client(app);
  expect((await api.login(email, password)).status).toBe(204);
  return api;
}

const codes = (rows: { code: string }[]) => rows.map((r) => r.code).sort();

describe('mỗi khách hàng do một nhân viên bán hàng chăm', () => {
  it('tổ bán chỉ thấy khách của mình, vẫn thấy nhà cung cấp và nhân viên; quản trị thấy tất cả', async () => {
    const [ban1, ban2, ban3, admin] = await Promise.all([login('ban1@example.com'), login('ban2@example.com'), login('ban3@example.com'), login('admin@example.com')]);
    expect(codes((await ban1.get('/objects')).body)).toEqual(['KH001', 'NCC001', 'NV001', 'NV002']);
    expect(codes((await ban2.get('/objects')).body)).toEqual(['KH002', 'NCC001', 'NV001', 'NV002']);
    // Tài khoản chưa gắn nhân viên thì không có khách nào.
    expect(codes((await ban3.get('/objects')).body).filter((c) => c.startsWith('KH'))).toEqual([]);
    expect(codes((await admin.get('/objects')).body).filter((c) => c.startsWith('KH'))).toEqual(['KH001', 'KH002', 'KH003']);
    expect(codes((await ban1.get('/objects/partners')).body).filter((c) => c.startsWith('KH'))).toEqual(['KH001']);
  });

  it('khách mới do ai thêm thì người đó chăm, không chọn được người khác', async () => {
    const [ban1, admin] = await Promise.all([login('ban1@example.com'), login('admin@example.com')]);
    const created = await ban1.post('/objects', { code: 'KH004', name: 'Khách mới của NV1', isCustomer: true, province: 'Hà Nội', salesPersonId: nv2 });
    expect(created.status).toBe(201);
    expect(created.body.salesPersonId).toBe(nv1);
    const row = ((await admin.get('/objects')).body as { code: string; salesPersonId: string | null }[]).find((r) => r.code === 'KH004');
    expect(row?.salesPersonId).toBe(nv1);
    const edited = await ban1.put(`/objects/${created.body.id}`, { ...created.body, name: 'Đổi tên', salesPersonId: nv2 });
    expect(edited.status).toBe(200);
    expect(edited.body.salesPersonId).toBe(nv1);
  });

  it('không sửa, xóa khách của người khác; tài khoản chưa gắn nhân viên không thêm được khách', async () => {
    const [ban1, ban3] = await Promise.all([login('ban1@example.com'), login('ban3@example.com')]);
    expect((await ban1.put(`/objects/${other}`, { code: 'KH002', name: 'Sửa trộm', isCustomer: true, province: 'Hà Nội' })).status).toBe(404);
    expect((await ban1.del(`/objects/${other}?role=customer`)).status).toBe(404);
    const noLink = await ban3.post('/objects', { code: 'KH005', name: 'Khách', isCustomer: true, province: 'Hà Nội' });
    expect(noLink.status).toBe(400);
    expect(noLink.body.message).toContain('chưa gắn với nhân viên');
  });

  it('không lập báo giá, đơn, chứng từ cho khách của người khác', async () => {
    const ban1 = await login('ban1@example.com');
    const quote = (customerId: string) => ({ quoteNo: 'BG3001', quoteDate: '2026-12-01', customerId, customerName: 'K', lines: [{ itemCode: 'VT1', itemName: 'Hàng 1', unit: 'kg', quantity: 1, unitPrice: 1000, vatRate: 8 }] });
    const refused = await ban1.post('/quotations', quote(other));
    expect(refused.status).toBe(400);
    expect(refused.body.message).toBe('Khách hàng này không thuộc danh sách khách bạn phụ trách.');
    expect((await ban1.get(`/sales-vouchers/customer-prices/${other}`)).status).toBe(400);
    expect((await ban1.get(`/sales-vouchers/customer-prices/${own}`)).status).toBe(200);
  });

  it('công nợ phải thu chỉ liệt kê khách của mình', async () => {
    const ban1 = await login('ban1@example.com');
    expect((await ban1.get('/debts/receivable?asOf=2026-12-31')).status).toBe(200);
    expect((await ban1.get(`/debt-offsets/receivable/lines/${other}`)).status).toBe(400);
  });
});

describe('gán khách cho nhân viên từ trang Nhân viên', () => {
  it('nhận thêm khách chưa có người chăm, bỏ tích thì khách về chưa giao ai; không lấy khách của người khác', async () => {
    const [admin, ban1] = await Promise.all([login('admin@example.com'), login('ban1@example.com')]);
    const list = async () => (await admin.get('/objects')).body as { id: string; code: string; salesPersonId: string | null }[];
    const before = await list();
    const idOf = (code: string) => before.find((o) => o.code === code)!.id;
    const free = before.find((o) => o.code.startsWith('KH') && !o.salesPersonId);
    expect(free).toBeTruthy();
    const taken = before.find((o) => o.code.startsWith('KH') && o.salesPersonId && o.salesPersonId !== nv1)!;

    expect((await ban1.post(`/objects/${nv1}/customers`, { add: [free!.id] })).status).toBe(403);
    expect((await admin.post(`/objects/${nv1}/customers`, { add: [taken.id] })).status).toBe(409);
    expect((await admin.post(`/objects/${idOf('NCC001')}/customers`, { add: [free!.id] })).status).toBe(404);

    const added = await admin.post(`/objects/${nv1}/customers`, { add: [free!.id] });
    expect(added.body).toEqual({ added: 1, removed: 0 });
    expect((await list()).find((o) => o.id === free!.id)?.salesPersonId).toBe(nv1);
    // Bỏ tích: về chưa giao ai; khách của người khác không bị động tới.
    const removed = await admin.post(`/objects/${nv1}/customers`, { remove: [free!.id, taken.id] });
    expect(removed.body).toEqual({ added: 0, removed: 1 });
    const after = await list();
    expect(after.find((o) => o.id === free!.id)?.salesPersonId).toBeNull();
    expect(after.find((o) => o.id === taken.id)?.salesPersonId).toBe(taken.salesPersonId);
    const log = (await admin.get('/audit-log?from=2000-01-01&to=2999-12-31')).body;
    expect(JSON.stringify(log)).toContain('nhận thêm 1 khách');
  });
});
