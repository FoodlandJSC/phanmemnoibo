import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { client, createApp, createUser, resetDatabase } from './helpers';

let app: NestFastifyApplication;

beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN');
  await createUser('kho@example.com', 'Foodland@123', 'WAREHOUSE');
  await createUser('ngung@example.com', 'Foodland@123', 'SALES', { status: 2 });
  app = await createApp();
});
afterAll(async () => {
  await app?.close();
});

describe('đăng nhập và phiên', () => {
  it('health không cần đăng nhập', async () => {
    const res = await client(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('chưa đăng nhập thì 401', async () => {
    const res = await client(app).get('/auth/session');
    expect(res.status).toBe(401);
    expect(res.body.message).toBeTruthy();
  });

  it('sai mật khẩu thì 401 và ghi nhật ký đăng nhập sai', async () => {
    const api = client(app);
    const bad = await api.login('admin@example.com', 'sai-mat-khau');
    expect(bad.status).toBe(401);
    expect(bad.body.message).toBe('Email hoặc mật khẩu không đúng.');
    await api.login('admin@example.com', 'Foodland@123');
    const today = new Date().toISOString().slice(0, 10);
    const log = await api.get(`/audit-log?from=${today}&to=${today}`);
    expect(log.status).toBe(200);
    expect(log.body.map((e: { action: string }) => e.action)).toEqual(expect.arrayContaining(['login-failed', 'login']));
  });

  it('đăng nhập đúng: có phiên, session trả vai trò', async () => {
    const api = client(app);
    const res = await api.login('Admin@Example.com', 'Foodland@123', true);
    expect(res.status).toBe(204);
    expect(String(res.headers['set-cookie'])).toMatch(/HttpOnly/i);
    expect(String(res.headers['set-cookie'])).toMatch(/Max-Age=/i);
    const session = await api.get('/auth/session');
    expect(session.status).toBe(200);
    expect(session.body.role.code).toBe('ADMIN');
  });

  it('không chọn ghi nhớ thì cookie phiên (không Max-Age)', async () => {
    const res = await client(app).login('admin@example.com', 'Foodland@123', false);
    expect(String(res.headers['set-cookie'])).not.toMatch(/Max-Age=/i);
  });

  it('tài khoản ngừng không đăng nhập được', async () => {
    const res = await client(app).login('ngung@example.com', 'Foodland@123');
    expect(res.status).toBe(401);
  });

  it('đăng xuất xóa phiên', async () => {
    const api = client(app);
    await api.login('admin@example.com', 'Foodland@123');
    expect((await api.post('/auth/logout')).status).toBe(204);
    expect((await api.get('/auth/session')).status).toBe(401);
  });

  it('người không phải Quản trị không xem được người dùng và nhật ký', async () => {
    const api = client(app);
    await api.login('kho@example.com', 'Foodland@123');
    expect((await api.get('/users')).status).toBe(403);
    expect((await api.get('/audit-log?from=2026-01-01&to=2026-12-31')).status).toBe(403);
    expect((await api.get('/roles')).status).toBe(200); // đọc được để hiện tên vai trò
    expect((await api.post('/roles', { name: 'X', levels: {}, viewPersonal: false, canPost: false })).status).toBe(403);
  });

  it('chặn dò mật khẩu sau nhiều lần sai', async () => {
    const api = client(app);
    for (let i = 0; i < 10; i++) await api.login('kho@example.com', 'sai');
    const res = await api.login('kho@example.com', 'Foodland@123');
    expect(res.status).toBe(429);
  });
});
