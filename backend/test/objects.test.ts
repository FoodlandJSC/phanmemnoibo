import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { client, createApp, createUser, resetDatabase, TEST_DB_URL } from './helpers';

let app: NestFastifyApplication;

beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN');
  await createUser('ketoan@example.com', 'Foodland@123', 'ACCOUNTANT');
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

const body = (over: Record<string, unknown> = {}) => ({ code: 'KH001', name: 'Công ty A', isCustomer: true, province: 'Hà Nội', ...over });

describe('đối tượng', () => {
  it('thêm khách hàng: trả đủ trường, ngày tạo tự ghi, mã sinh tiếp theo', async () => {
    const api = await login();
    expect((await api.get('/objects/next-code?role=customer')).body.code).toBe('KH001');
    const created = await api.post('/objects', body({ address: 'Hà Nội', groupCodes: [], bankAccounts: [{ accountNumber: '123', bankName: 'VCB', branch: 'HN', province: 'Hà Nội' }], deliveryPlaces: [{ address: 'Kho 1' }], contactName: 'Anh B', contactMobile: '0901', region: 'Miền Bắc' }));
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ code: 'KH001', isCustomer: true, isVendor: false, isActive: true, address: 'Hà Nội', contactName: 'Anh B', contactMobile: '0901', region: 'Miền Bắc', maxDebtAmount: 0 });
    expect(created.body.id).toMatch(/^\d+$/);
    expect(created.body.createdDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(created.body.bankAccounts).toHaveLength(1);
    expect(created.body.bankAccounts[0].id).toBeTruthy();
    expect(created.body.deliveryPlaces[0]).toMatchObject({ address: 'Kho 1' });
    expect((await api.get('/objects/next-code?role=customer')).body.code).toBe('KH002');
    expect((await api.get('/objects/next-code?role=vendor')).body.code).toBe('NCC001');
    expect((await api.get('/objects/next-code?role=xyz')).status).toBe(400);
  });

  it('chặn trùng mã, thiếu vai trò, nhóm / điều khoản / nhân viên không tồn tại', async () => {
    const api = await login();
    const dup = await api.post('/objects', body({ code: 'kh001' }));
    expect(dup.status).toBe(409);
    expect(dup.body.message).toBe('Mã "kh001" đã tồn tại.');
    const noRole = await api.post('/objects', body({ code: 'X1', isCustomer: false }));
    expect(noRole.status).toBe(400);
    expect(noRole.body.message).toBe('Đối tượng phải là khách hàng, nhà cung cấp hoặc nhân viên.');
    expect((await api.post('/objects', body({ code: 'X2', groupCodes: ['NOPE'] }))).body.message).toContain('Nhóm không còn tồn tại');
    expect((await api.post('/objects', body({ code: 'X3', paymentTerm: 'NOPE' }))).status).toBe(400);
    expect((await api.post('/objects', body({ code: 'X4', salesPersonId: '9999' }))).body.message).toContain('NV bán hàng');
  });

  it('một đối tượng vừa là khách vừa là nhà cung cấp; xóa ở một danh mục chỉ bỏ vai trò đó', async () => {
    const api = await login();
    const both = await api.post('/objects', body({ code: 'DT1', name: 'Vừa mua vừa bán', isVendor: true }));
    expect(both.status).toBe(201);
    expect((await api.del(`/objects/${both.body.id}?role=customer`)).status).toBe(204);
    const list = (await api.get('/objects')).body as { code: string; isCustomer: boolean; isVendor: boolean }[];
    expect(list.find((o) => o.code === 'DT1')).toMatchObject({ isCustomer: false, isVendor: true });
    expect((await api.del(`/objects/${both.body.id}?role=vendor`)).status).toBe(204);
    expect((await api.get('/objects')).body.find((o: { code: string }) => o.code === 'DT1')).toBeUndefined();
  });

  it('đã có chứng từ thì không xóa, không bỏ vai trò', async () => {
    const api = await login();
    const sup = await api.post('/objects', { code: 'NCC900', name: 'NCC có đơn', isVendor: true });
    await sql("INSERT INTO purchase_order (order_no, order_date, account_object_id) VALUES ('DMH1', CURRENT_DATE, $1)", [sup.body.id]).catch(async () => {
      // Tên cột có thể khác: dò bảng đơn mua rồi ghi tối thiểu.
      throw new Error('Không ghi được đơn mua thử: kiểm tra tên cột purchase_order.');
    });
    const del = await api.del(`/objects/${sup.body.id}?role=vendor`);
    expect(del.status).toBe(409);
    expect(del.body.message).toContain('đã phát sinh chứng từ');
    const unvendor = await api.put(`/objects/${sup.body.id}`, { code: 'NCC900', name: 'NCC có đơn', isVendor: false, isCustomer: true, province: 'Hà Nội' });
    expect(unvendor.status).toBe(400);
  });

  it('nhân viên: lương, CCCD, ngày sinh chỉ người được xem thấy; người khác sửa không làm mất', async () => {
    const admin = await login();
    const emp = await admin.post('/objects', {
      code: 'NV001', name: 'Nguyễn Văn An', isEmployee: true, isOrganization: false, idCardNo: '012345678901', birthDate: '1990-05-20',
      agreedSalary: 15_000_000, salaryCoefficient: 2.5, insuranceSalary: 8_000_000, contractType: 'oneYear', jobTitle: 'Thủ kho', gender: 'male',
    });
    expect(emp.status).toBe(201);
    expect(emp.body).toMatchObject({ idCardNo: '012345678901', birthDate: '1990-05-20', agreedSalary: 15_000_000, contractType: 'oneYear' });

    const ketoan = await login('ketoan@example.com');
    const seen = ((await ketoan.get('/objects')).body as Record<string, unknown>[]).find((o) => o.code === 'NV001')!;
    expect(seen).toMatchObject({ idCardNo: '', birthDate: null, agreedSalary: 0, salaryCoefficient: 0, insuranceSalary: 0, jobTitle: 'Thủ kho' });

    // Kế toán đổi tên nhân viên (có quyền employees): lương, CCCD, ngày sinh vẫn giữ nguyên.
    const edit = await ketoan.put(`/objects/${emp.body.id}`, { ...seen, name: 'Nguyễn Văn An (đã sửa)' });
    expect(edit.status).toBe(200);
    const after = ((await admin.get('/objects')).body as Record<string, unknown>[]).find((o) => o.code === 'NV001')!;
    expect(after).toMatchObject({ name: 'Nguyễn Văn An (đã sửa)', idCardNo: '012345678901', birthDate: '1990-05-20', agreedSalary: 15_000_000, insuranceSalary: 8_000_000 });

    const log = await sql("SELECT detail FROM audit_log WHERE object = 'Nhân viên' AND action = 'add'");
    expect(JSON.stringify(log)).not.toContain('15000000');
  });

  it('số CMND trùng báo lỗi; khách cá nhân cũng có CMND', async () => {
    const api = await login();
    const dup = await api.post('/objects', body({ code: 'KH777', idCardNo: '012345678901', isOrganization: false }));
    expect(dup.status).toBe(409);
    expect(dup.body.message).toContain('đã có ở đối tượng khác');
    expect((await api.post('/objects', body({ code: 'KH778', idCardNo: '999000111222', isOrganization: false }))).status).toBe(201);
  });

  it('phân quyền: thủ kho xem được nhưng không thêm khách hàng (chỉ xem)', async () => {
    const kho = await login('kho@example.com');
    expect((await kho.get('/objects')).status).toBe(200);
    expect((await kho.post('/objects', body({ code: 'KH999' }))).status).toBe(403);
  });
});

describe('nhóm khách hàng, nhà cung cấp', () => {
  it('thêm nhóm kèm thành viên; đổi mã nhóm thì thành viên đi theo; còn thành viên thì không xóa', async () => {
    const api = await login();
    const a = (await api.post('/objects', body({ code: 'NH1', name: 'Đối tượng 1' }))).body;
    const b = (await api.post('/objects', body({ code: 'NH2', name: 'Đối tượng 2' }))).body;
    const grp = (code: string, memberIds?: string[]) => ({ code, name: `Nhóm ${code}`, parentId: null, description: '', isActive: true, memberIds });
    expect((await api.post('/catalog/partner-groups', grp('G1', [a.id, b.id]))).status).toBe(201);
    const codesOf = async () => ((await api.get('/objects')).body as { code: string; groupCodes: string[] }[]).filter((o) => o.code.startsWith('NH')).map((o) => `${o.code}:${o.groupCodes.join('+')}`);
    expect(await codesOf()).toEqual(['NH1:G1', 'NH2:G1']);

    expect((await api.put('/catalog/partner-groups/G1', grp('G9', [a.id]))).status).toBe(200);
    expect(await codesOf()).toEqual(['NH1:G9', 'NH2:']);

    const del = await api.del('/catalog/partner-groups/G9');
    expect(del.status).toBe(409);
    expect((await api.put('/catalog/partner-groups/G9', grp('G9', []))).status).toBe(200);
    expect((await api.del('/catalog/partner-groups/G9')).status).toBe(204);
    expect((await api.post('/catalog/partner-groups', grp('G2', ['424242']))).body.message).toBe('Có thành viên không còn tồn tại.');
  });
});
