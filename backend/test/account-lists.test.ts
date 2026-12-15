import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { client, createApp, createUser, resetDatabase } from './helpers';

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

describe('tài khoản kết chuyển', () => {
  const closing = (over: Record<string, unknown> = {}) => ({ code: 'T-1', type: 'businessResult', fromAccount: '511', toAccount: '911', order: 5, side: 'credit', description: '', isActive: true, ...over });
  it('có bộ mặc định; thêm, sửa, ngừng theo dõi, xóa; kiểm tra luật', async () => {
    const api = await login();
    expect(((await api.get('/account-lists/closing-accounts')).body as unknown[]).length).toBeGreaterThan(3);
    const created = await api.post('/account-lists/closing-accounts', closing());
    expect(created.status).toBe(201);
    expect(created.body.id).toMatch(/^cl-/);
    expect((await api.post('/account-lists/closing-accounts', closing({ code: 't-1' }))).status).toBe(409);
    expect((await api.post('/account-lists/closing-accounts', closing({ code: 'T-2', toAccount: '511' }))).body.message).toBe('Tài khoản kết chuyển từ và đến phải khác nhau.');
    expect((await api.post('/account-lists/closing-accounts', closing({ code: 'T-3', order: 0 }))).body.message).toContain('lớn hơn 0');
    expect((await api.post('/account-lists/closing-accounts', closing({ code: 'T-4', fromAccount: '000' }))).body.message).toContain('Tài khoản không có');
    expect((await api.put(`/account-lists/closing-accounts/${created.body.id}`, closing({ description: 'Sửa' }))).body.description).toBe('Sửa');
    expect((await api.put(`/account-lists/closing-accounts/${created.body.id}/active`, { isActive: false })).status).toBe(204);
    expect(((await api.get('/account-lists/closing-accounts')).body as { id: string; isActive: boolean }[]).find((x) => x.id === created.body.id)!.isActive).toBe(false);
    expect((await api.del(`/account-lists/closing-accounts/${created.body.id}`)).status).toBe(204);
  });
  it('tài khoản đang có trong danh sách kết chuyển thì không xóa', async () => {
    const api = await login();
    expect((await api.del('/accounts/911')).status).toBe(409);
  });
});

describe('định khoản tự động và tài khoản ngầm định', () => {
  it('định khoản tự động: không trùng tên trong cùng loại chứng từ', async () => {
    const api = await login();
    const posting = { docType: 'cashReceipt', name: 'Thu thử', debitAccount: '1111', creditAccount: '131' };
    expect((await api.post('/account-lists/auto-postings', posting)).status).toBe(201);
    expect((await api.post('/account-lists/auto-postings', posting)).status).toBe(409);
    expect((await api.post('/account-lists/auto-postings', { ...posting, docType: 'cashPayment' })).status).toBe(201);
  });
  it('tài khoản ngầm định: TK ngầm định phải nằm trong danh sách lọc', async () => {
    const api = await login();
    const body = (over: Record<string, unknown> = {}) => ({ name: 'Loại thử', details: [{ column: 'TK Nợ', filterAccounts: ['1111', '1121'], defaultAccount: '1111' }], ...over });
    const created = await api.post('/account-lists/default-accounts', body());
    expect(created.status).toBe(201);
    expect(created.body.details[0].id).toBeTruthy();
    const bad = await api.put(`/account-lists/default-accounts/${created.body.id}`, body({ details: [{ column: 'TK Nợ', filterAccounts: ['1111'], defaultAccount: '1121' }] }));
    expect(bad.status).toBe(400);
    expect(bad.body.message).toContain('không nằm trong danh sách lọc');
  });
  it('người không có quyền danh mục kế toán chỉ xem', async () => {
    const kho = await login('kho@example.com');
    expect((await kho.get('/account-lists/auto-postings')).status).toBe(200);
    expect((await kho.post('/account-lists/auto-postings', { docType: 'other', name: 'X' })).status).toBe(403);
  });
});

describe('dữ liệu ngầm định có sẵn', () => {
  it.each(['default-accounts', 'closing-accounts', 'auto-postings'])('%s: dòng nào cũng cất lại được', async (slug) => {
    const api = await login();
    const rows = (await api.get(`/account-lists/${slug}`)).body as { id: string }[];
    expect(rows.length).toBeGreaterThan(0);
    const failed: string[] = [];
    for (const row of rows) {
      const res = await api.put(`/account-lists/${slug}/${row.id}`, row);
      if (res.status !== 200) failed.push(`${row.id}: ${res.body.message}`);
    }
    expect(failed).toEqual([]);
  });
});
