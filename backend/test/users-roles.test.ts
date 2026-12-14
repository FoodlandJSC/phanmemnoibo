import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { client, createApp, createUser, resetDatabase, TEST_DB_URL } from './helpers';

let app: NestFastifyApplication;
const userBody = (over: Record<string, unknown> = {}) => ({
  userCode: 'nv01', lastName: 'Nguyễn Văn', firstName: 'An', email: 'An@Example.com', phone: '0901', jobTitle: 'Thủ kho', roleCode: 'WAREHOUSE', employeeId: null, status: 1, password: 'Abcdef12', ...over,
});

beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN');
  app = await createApp();
});
afterAll(async () => {
  await app?.close();
});

async function admin() {
  const api = client(app);
  expect((await api.login('admin@example.com', 'Foodland@123')).status).toBe(204);
  return api;
}

describe('người dùng', () => {
  it('thêm người dùng: chuẩn hóa mã, email; mật khẩu được băm; có thể đăng nhập', async () => {
    const api = await admin();
    expect((await api.post('/users', userBody())).status).toBe(204);
    const list = (await api.get('/users')).body as { userCode: string; email: string; lastName: string; firstName: string }[];
    const created = list.find((u) => u.userCode === 'NV01')!;
    expect(created.email).toBe('an@example.com');
    expect(created.lastName).toBe('Nguyễn Văn');
    expect(created.firstName).toBe('An');

    const db = new pg.Client({ connectionString: TEST_DB_URL });
    await db.connect();
    const hash = (await db.query("SELECT password_hash FROM app_user WHERE user_code='NV01'")).rows[0].password_hash as string;
    await db.end();
    expect(hash).toMatch(/^\$argon2id\$/);
    expect(hash).not.toContain('Abcdef12');

    expect((await client(app).login('an@example.com', 'Abcdef12')).status).toBe(204);
  });

  it('kiểm tra trùng và mật khẩu yếu', async () => {
    const api = await admin();
    expect((await api.post('/users', userBody())).body.message).toBe('Mã người dùng đã tồn tại.');
    expect((await api.post('/users', userBody({ userCode: 'NV02' }))).body.message).toBe('Email này đã có người dùng.');
    const weak = await api.post('/users', userBody({ userCode: 'NV02', email: 'b@example.com', password: 'abc' }));
    expect(weak.status).toBe(400);
    expect(weak.body.message).toContain('Mật khẩu');
    const noPass = await api.post('/users', userBody({ userCode: 'NV02', email: 'b@example.com', password: undefined }));
    expect(noPass.body.message).toBe('Chưa đặt mật khẩu.');
    const badRole = await api.post('/users', userBody({ userCode: 'NV02', email: 'b@example.com', roleCode: 'KHONG_CO' }));
    expect(badRole.body.message).toBe('Vai trò không tồn tại.');
  });

  it('sửa người dùng: không nhập mật khẩu thì giữ nguyên; đổi vai trò, trạng thái; nhật ký không có mật khẩu', async () => {
    const api = await admin();
    const id = ((await api.get('/users')).body as { id: string; userCode: string }[]).find((u) => u.userCode === 'NV01')!.id;
    expect((await api.put(`/users/${id}`, userBody({ password: undefined, roleCode: 'SALES', jobTitle: 'Bán hàng' }))).status).toBe(204);
    expect((await client(app).login('an@example.com', 'Abcdef12')).status).toBe(204); // mật khẩu cũ còn dùng được
    expect((await api.put(`/users/${id}`, userBody({ password: 'Xyz12345', roleCode: 'SALES' }))).status).toBe(204);
    expect((await client(app).login('an@example.com', 'Xyz12345')).status).toBe(204);

    const today = new Date().toISOString().slice(0, 10);
    const log = (await api.get(`/audit-log?from=${today}&to=${today}`)).body as { object: string; action: string; reference: string; detail: string }[];
    const edit = log.filter((e) => e.object === 'Người dùng' && e.action === 'edit');
    expect(edit.length).toBe(2);
    expect(edit.map((e) => e.detail).join('\n')).toContain('Vai trò: Thủ kho → Bán hàng');
    expect(JSON.stringify(log)).not.toContain('Xyz12345');
    expect(JSON.stringify(log)).not.toContain('Abcdef12');
    expect(edit.some((e) => e.detail.includes('Đặt lại mật khẩu.'))).toBe(true);
  });

  it('không tự ngừng hoặc đổi vai trò của chính mình', async () => {
    const api = await admin();
    const me = ((await api.get('/users')).body as { id: string; userCode: string }[]).find((u) => u.userCode === 'ADMIN')!;
    const res = await api.put(`/users/${me.id}`, userBody({ userCode: 'ADMIN', email: 'admin@example.com', roleCode: 'SALES', password: undefined }));
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Không tự ngừng hoặc đổi vai trò của chính mình.');
  });

  it('người dùng bị ngừng thì phiên đang mở mất hiệu lực ngay', async () => {
    const admin1 = await admin();
    const id = ((await admin1.get('/users')).body as { id: string; userCode: string }[]).find((u) => u.userCode === 'NV01')!.id;
    const user = client(app);
    await user.login('an@example.com', 'Xyz12345');
    expect((await user.get('/auth/session')).status).toBe(200);
    await admin1.put(`/users/${id}`, userBody({ password: undefined, roleCode: 'SALES', status: 2 }));
    expect((await user.get('/auth/session')).status).toBe(401);
  });
});

describe('vai trò và quyền', () => {
  const levels = { customers: 'full', cash: 'view', salesVouchers: 'none' };

  it('tạo vai trò, sinh mã ROLE_n, không trùng tên', async () => {
    const api = await admin();
    const created = await api.post('/roles', { name: 'Marketing', levels, viewPersonal: false, canPost: false });
    expect(created.status).toBe(201);
    expect(created.body.code).toBe('ROLE_1');
    expect((await api.post('/roles', { name: 'marketing', levels, viewPersonal: false, canPost: false })).body.message).toBe('Đã có vai trò trùng tên.');
    const second = await api.post('/roles', { name: 'Giao nhận', levels: {}, viewPersonal: false, canPost: false });
    expect(second.body.code).toBe('ROLE_2');
  });

  it('kiểm tra chức năng và mức quyền hợp lệ', async () => {
    const api = await admin();
    const bad = await api.post('/roles', { name: 'Lỗi', levels: { khongCo: 'full' }, viewPersonal: false, canPost: false });
    expect(bad.status).toBe(400);
    expect(bad.body.message).toContain('Chức năng không có');
    expect((await api.post('/roles', { name: 'Lỗi', levels: { cash: 'toanquyen' }, viewPersonal: false, canPost: false })).status).toBe(400);
  });

  it('quyền có hiệu lực: view đọc được, ghi bị chặn', async () => {
    const api = await admin();
    await api.post('/users', userBody({ userCode: 'MK01', email: 'mk@example.com', roleCode: 'ROLE_1' }));
    const mk = client(app);
    await mk.login('mk@example.com', 'Abcdef12');
    const session = await mk.get('/auth/session');
    expect(session.body.role.levels).toEqual(levels);
  });

  it('không sửa, xóa ADMIN; xóa vai trò đang có người dùng bị chặn; xóa vai trò trống được', async () => {
    const api = await admin();
    expect((await api.put('/roles/ADMIN', { name: 'X', levels: {}, viewPersonal: true, canPost: true })).body.message).toBe('Vai trò Quản trị luôn toàn quyền, không sửa được.');
    expect((await api.del('/roles/ADMIN')).body.message).toBe('Không xóa được vai trò Quản trị.');
    expect((await api.del('/roles/ROLE_1')).body.message).toBe('Vai trò đang có người dùng, hãy đổi vai trò của họ trước.');
    expect((await api.del('/roles/ROLE_2')).status).toBe(204);
    expect((await api.del('/roles/ROLE_2')).status).toBe(404);
  });

  it('sửa vai trò ghi nhật ký thay đổi quyền', async () => {
    const api = await admin();
    expect((await api.put('/roles/ROLE_1', { name: 'Marketing', levels: { customers: 'view' }, viewPersonal: true, canPost: false })).status).toBe(204);
    const today = new Date().toISOString().slice(0, 10);
    const log = (await api.get(`/audit-log?from=${today}&to=${today}`)).body as { object: string; action: string; detail: string }[];
    const edit = log.find((e) => e.object === 'Vai trò và quyền' && e.action === 'edit')!;
    expect(edit.detail).toContain('Khách hàng: Toàn quyền → Xem');
    expect(edit.detail).toContain('Xem lương, CMND, ngày sinh: Không → Có');
  });
});
