import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { client, createApp, createUser, resetDatabase, TEST_DB_URL } from './helpers';

let app: NestFastifyApplication;

beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN');
  await createUser('kho@example.com', 'Foodland@123', 'WAREHOUSE');
  app = await createApp();
});
afterAll(async () => {
  await app?.close();
});

async function login(email = 'admin@example.com') {
  const api = client(app);
  expect((await api.login(email, 'Foodland@123')).status).toBe(204);
  return api;
}

async function sql(text: string, params: unknown[] = []) {
  const db = new pg.Client({ connectionString: TEST_DB_URL });
  await db.connect();
  try {
    return (await db.query(text, params)).rows;
  } finally {
    await db.end();
  }
}

const encode = (code: string) => encodeURIComponent(code);

describe('danh mục nhỏ: đơn vị tính', () => {
  it('thêm, sửa, ngừng theo dõi, xóa; id chính là mã', async () => {
    const api = await login();
    const created = await api.post('/catalog/units', { name: 'Thùng', description: 'Thùng carton', isActive: true });
    expect(created.status).toBe(201);
    expect(created.body).toEqual({ id: 'Thùng', name: 'Thùng', description: 'Thùng carton', isActive: true });

    expect((await api.get('/catalog/units')).body).toHaveLength(1);
    // Mã có ký tự đặc biệt (dấu cách, gạch chéo) vẫn gọi được khi mã hóa URL.
    expect((await api.post('/catalog/units', { name: 'kg/túi', description: '', isActive: true })).status).toBe(201);
    expect((await api.put(`/catalog/units/${encode('kg/túi')}/active`, { isActive: false })).status).toBe(204);
    const list = (await api.get('/catalog/units')).body as { id: string; isActive: boolean }[];
    expect(list.find((u) => u.id === 'kg/túi')!.isActive).toBe(false);

    const updated = await api.put('/catalog/units/Th%C3%B9ng', { name: 'Thùng', description: 'Đã sửa', isActive: true });
    expect(updated.status).toBe(200);
    expect(updated.body.description).toBe('Đã sửa');

    expect((await api.del(`/catalog/units/${encode('kg/túi')}`)).status).toBe(204);
    expect((await api.get('/catalog/units')).body).toHaveLength(1);
  });

  it('không cho trùng tên (không phân biệt hoa thường) và báo lỗi tiếng Việt', async () => {
    const api = await login();
    const dup = await api.post('/catalog/units', { name: 'THÙNG', description: '', isActive: true });
    expect(dup.status).toBe(409);
    expect(dup.body.message).toBe('Đơn vị tính "THÙNG" đã tồn tại.');
    const empty = await api.post('/catalog/units', { name: '  ', description: '', isActive: true });
    expect(empty.status).toBe(400);
    expect(empty.body.message).toContain('Nhập đơn vị tính.');
  });

  it('đang được vật tư dùng thì không xóa, không đổi tên; ngừng theo dõi vẫn được', async () => {
    const api = await login();
    await api.post('/catalog/units', { name: 'Hộp', description: '', isActive: true });
    await sql("INSERT INTO item (item_code, item_name, main_unit) VALUES ('VT1', 'Vật tư 1', 'Hộp')");
    const del = await api.del('/catalog/units/H%E1%BB%99p');
    expect(del.status).toBe(409);
    expect(del.body.message).toContain('đang được sử dụng');
    const rename = await api.put('/catalog/units/H%E1%BB%99p', { name: 'Hộp nhỏ', description: '', isActive: true });
    expect(rename.status).toBe(400);
    expect(rename.body.message).toContain('không đổi');
    expect((await api.put('/catalog/units/H%E1%BB%99p/active', { isActive: false })).status).toBe(204);
  });
});

describe('danh mục dạng cây', () => {
  it('khoản mục chi phí: chặn cha không tồn tại, vòng lặp, xóa khi còn con', async () => {
    const api = await login();
    const body = (code: string, parentId: string | null = null) => ({ code, name: `Khoản ${code}`, parentId, description: '', isActive: true });
    expect((await api.post('/catalog/expense-items', body('CP1'))).status).toBe(201);
    expect((await api.post('/catalog/expense-items', body('CP11', 'CP1'))).status).toBe(201);
    expect((await api.post('/catalog/expense-items', body('CP111', 'CP11'))).status).toBe(201);
    expect((await api.post('/catalog/expense-items', body('CPX', 'KHONG_CO'))).status).toBe(400);

    const cycle = await api.put('/catalog/expense-items/CP1', body('CP1', 'CP111'));
    expect(cycle.status).toBe(400);
    expect(cycle.body.message).toBe('Không thể đặt vào chính nó hoặc dòng con của nó.');
    expect((await api.put('/catalog/expense-items/CP1', body('CP1', 'CP1'))).status).toBe(400);

    const del = await api.del('/catalog/expense-items/CP1');
    expect(del.status).toBe(409);
    expect(del.body.message).toContain('Còn dòng con');
    expect((await api.del('/catalog/expense-items/CP111')).status).toBe(204);
  });

  it('đổi mã dòng cha: dòng con chuyển theo', async () => {
    const api = await login();
    const body = (code: string, parentId: string | null = null) => ({ code, name: `Khoản ${code}`, parentId, description: '', isActive: true });
    expect((await api.put('/catalog/expense-items/CP1', body('CP01'))).status).toBe(200);
    const list = (await api.get('/catalog/expense-items')).body as { id: string; parentId: string | null }[];
    expect(list.map((x) => x.id).sort()).toEqual(['CP01', 'CP11']);
    expect(list.find((x) => x.id === 'CP11')!.parentId).toBe('CP01');
  });
});

describe('mục thu/chi: hai loại chung một danh sách', () => {
  const body = (over: Record<string, unknown> = {}) => ({ kind: 'receipt', code: 'T1', name: 'Thu bán hàng', parentId: null, description: '', recurring: false, isActive: true, ...over });

  it('mã không được trùng giữa mục thu và mục chi; cha phải cùng loại', async () => {
    const api = await login();
    const t1 = await api.post('/catalog/cash-flow-items', body());
    expect(t1.status).toBe(201);
    expect(t1.body.kind).toBe('receipt');
    expect((await api.post('/catalog/cash-flow-items', body({ kind: 'payment' }))).status).toBe(409);
    expect((await api.post('/catalog/cash-flow-items', body({ kind: 'payment', code: 'C1', name: 'Chi lương', recurring: true }))).status).toBe(201);

    const wrongParent = await api.post('/catalog/cash-flow-items', body({ kind: 'payment', code: 'C2', parentId: 'T1' }));
    expect(wrongParent.status).toBe(400);
    expect(wrongParent.body.message).toBe('"Thuộc" phải cùng loại mục thu hoặc mục chi.');

    const list = (await api.get('/catalog/cash-flow-items')).body as { id: string; kind: string; recurring: boolean }[];
    expect(list.map((x) => `${x.id}:${x.kind}:${x.recurring}`).sort()).toEqual(['C1:payment:true', 'T1:receipt:false']);
  });
});

describe('điều khoản thanh toán, cơ cấu tổ chức, ngân hàng', () => {
  it('điều khoản: kiểm tra tỷ lệ chiết khấu và thời hạn hưởng', async () => {
    const api = await login();
    const term = (over: Record<string, unknown> = {}) => ({ code: 'DK30', name: 'Thanh toán 30 ngày', creditDays: 30, discountDays: 10, discountRate: 2, isActive: true, ...over });
    expect((await api.post('/catalog/payment-terms', term({ discountRate: 120 }))).status).toBe(400);
    const bad = await api.post('/catalog/payment-terms', term({ discountDays: 40 }));
    expect(bad.status).toBe(400);
    expect(bad.body.message).toBe('Thời hạn hưởng chiết khấu không dài hơn số ngày được nợ.');
    const ok = await api.post('/catalog/payment-terms', term());
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ id: 'DK30', creditDays: 30, discountDays: 10, discountRate: 2 });
  });

  it('điều khoản đang dùng ở khách hàng: không xóa, không đổi mã', async () => {
    const api = await login();
    await sql("INSERT INTO account_object (object_code, object_name, is_customer, default_payment_term) VALUES ('KH1', 'Khách 1', TRUE, 'DK30')");
    expect((await api.del('/catalog/payment-terms/DK30')).status).toBe(409);
    const term = { code: 'DK30B', name: 'Thanh toán 30 ngày', creditDays: 30, discountDays: 10, discountRate: 2, isActive: true };
    expect((await api.put('/catalog/payment-terms/DK30', term)).status).toBe(400);
  });

  it('cơ cấu tổ chức: đổi mã thì nhân viên đổi theo; không xóa đơn vị gốc, đơn vị đang có nhân viên', async () => {
    const api = await login();
    const dep = (code: string, parentId: string | null) => ({ code, name: `Đơn vị ${code}`, parentId, description: '', level: 'Phòng', salaryExpenseAccount: '642', isActive: true });
    expect((await api.post('/catalog/departments', dep('GOC', null))).status).toBe(201);
    expect((await api.post('/catalog/departments', dep('KT', 'GOC'))).status).toBe(201);
    await sql("INSERT INTO account_object (object_code, object_name, is_employee, department) VALUES ('NV1', 'Nhân viên 1', TRUE, 'KT')");

    const root = await api.del('/catalog/departments/GOC');
    expect(root.status).toBe(400);
    expect(root.body.message).toBe('Không thể xóa đơn vị gốc.');
    expect((await api.del('/catalog/departments/KT')).status).toBe(409);

    expect((await api.put('/catalog/departments/KT', dep('KETOAN', 'GOC'))).status).toBe(200);
    expect((await sql("SELECT department FROM account_object WHERE object_code = 'NV1'"))[0].department).toBe('KETOAN');
    const list = (await api.get('/catalog/departments')).body as { id: string; level: string; salaryExpenseAccount: string }[];
    expect(list.find((d) => d.id === 'KETOAN')).toMatchObject({ level: 'Phòng', salaryExpenseAccount: '642' });
  });

  it('ngân hàng: mã là tên viết tắt; logo và tên tiếng Anh lưu trong attrs', async () => {
    const api = await login();
    const bank = { shortName: 'VCB', fullName: 'Ngân hàng Ngoại thương', nameEn: 'Vietcombank', headOfficeAddress: 'Hà Nội', description: '', logo: 'data:image/png;base64,AAAA', isActive: true };
    const created = await api.post('/catalog/banks', bank);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ id: 'VCB', shortName: 'VCB', fullName: 'Ngân hàng Ngoại thương', nameEn: 'Vietcombank', logo: 'data:image/png;base64,AAAA' });
    expect((await api.post('/catalog/banks', { ...bank, shortName: 'vcb' })).status).toBe(409);
  });

  it('biểu thuế: thuế suất không âm; hai biểu tách riêng', async () => {
    const api = await login();
    const tax = (code: string, rate: number) => ({ code, name: `Thuế ${code}`, parentId: null, unit: 'Lít', rate, provincePrice: 0, ministryPrice: 0, isActive: true });
    expect((await api.post('/catalog/special-taxes', tax('TD1', -1))).status).toBe(400);
    expect((await api.post('/catalog/special-taxes', tax('TD1', 10))).status).toBe(201);
    expect((await api.post('/catalog/resource-taxes', tax('TD1', 5))).status).toBe(201);
    expect(((await api.get('/catalog/special-taxes')).body as unknown[]).length).toBe(1);
  });
});

describe('phân quyền và nhật ký', () => {
  it('thủ kho xem được danh sách nhưng không sửa được danh mục kế toán; sửa được đơn vị tính (chức năng vật tư) nếu có quyền', async () => {
    const admin = await login();
    // Thủ kho mặc định không có quyền "Danh mục tài khoản và danh mục khác".
    const kho = await login('kho@example.com');
    expect((await kho.get('/catalog/payment-terms')).status).toBe(200);
    const denied = await kho.post('/catalog/payment-forms', { name: 'TM', description: '' });
    expect(denied.status).toBe(403);
    expect((await admin.post('/catalog/payment-forms', { name: 'TM', description: '' })).status).toBe(201);
    expect((await kho.del('/catalog/payment-forms/TM')).status).toBe(403);
  });

  it('chưa đăng nhập thì 401; danh mục không có thì 404', async () => {
    expect((await client(app).get('/catalog/units')).status).toBe(401);
    expect((await (await login()).get('/catalog/khong-co')).status).toBe(404);
  });

  it('ghi nhật ký thêm, sửa, xóa kèm nội dung đổi', async () => {
    const api = await login();
    await api.post('/catalog/stat-codes', { code: 'TK1', name: 'Thống kê 1', parentId: null, description: '', isActive: true });
    await api.put('/catalog/stat-codes/TK1', { code: 'TK1', name: 'Thống kê một', parentId: null, description: 'Ghi chú', isActive: true });
    await api.put('/catalog/stat-codes/TK1/active', { isActive: false });
    await api.del('/catalog/stat-codes/TK1');
    const rows = await sql("SELECT action, reference, detail FROM audit_log WHERE object = 'Mã thống kê' ORDER BY audit_id");
    expect(rows.map((r) => r.action)).toEqual(['add', 'edit', 'edit', 'delete']);
    expect(rows[1].detail).toContain('Tên: Thống kê 1 → Thống kê một');
    expect(rows[1].detail).toContain('Mô tả: (trống) → Ghi chú');
    expect(rows[2].detail).toContain('Trạng thái: Đang theo dõi → Ngừng theo dõi');
    expect(rows[0].reference).toBe('Mã thống kê: TK1 - Thống kê 1');
  });
});
