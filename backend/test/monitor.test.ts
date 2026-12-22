import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { client, createApp, createUser, resetDatabase } from './helpers';

const TOKEN = 'ma-giam-sat-chi-dung-de-kiem-thu-123456';
process.env.MONITOR_TOKEN = TOKEN;

let app: NestFastifyApplication;
beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN');
  app = await createApp();
});
afterAll(async () => {
  await app?.close();
});

async function probe(path: string, token: string | null = TOKEN, method: 'GET' | 'POST' = 'GET') {
  const res = await app.inject({ method, url: `/api/monitor${path}`, headers: token ? { 'x-monitor-token': token } : {} });
  return { status: res.statusCode, body: res.json() };
}

describe('cổng đo cho công cụ giám sát', () => {
  it('cần đúng mã; tài khoản quản trị của phần mềm cũng không vào được', async () => {
    expect((await probe('/overview', null)).status).toBe(401);
    expect((await probe('/overview', 'x'.repeat(TOKEN.length))).status).toBe(401);
    const api = client(app);
    await api.login('admin@example.com', 'Foodland@123');
    expect((await api.get('/monitor/overview')).status).toBe(401);
  });

  it('đo yêu cầu, thời gian CSDL, lỗi; không đo chính nó', async () => {
    const api = client(app);
    expect((await api.login('admin@example.com', 'Foodland@123')).status).toBe(204);
    await probe('/reset', TOKEN, 'POST');
    for (let i = 0; i < 3; i++) expect((await api.get('/warehouses')).status).toBe(200);
    expect((await api.get('/khong-co-duong-nay')).status).toBe(404);

    const overview = (await probe('/overview')).body;
    expect(overview.window.count).toBe(4);
    expect(overview.window.err4).toBe(1);
    expect(overview.db.pool.max).toBe(10);
    expect(overview.db.queries).toBeGreaterThan(0);

    const routes = (await probe('/routes')).body as { route: string; count: number; avgQueries: number }[];
    const warehouses = routes.find((r) => r.route === '/api/warehouses');
    expect(warehouses?.count).toBe(3);
    expect(warehouses!.avgQueries).toBeGreaterThanOrEqual(1);

    const errors = (await probe('/requests?errors=1')).body as { status: number }[];
    expect(errors.map((e) => e.status)).toEqual([404]);
    const recent = (await probe('/requests?route=warehouses')).body as { user: string | null }[];
    expect(recent[0]!.user).toBe('Người Thử');
  });

  it('tách theo từng tài khoản và thiết bị', async () => {
    const api = client(app);
    await api.login('admin@example.com', 'Foodland@123');
    await probe('/reset', TOKEN, 'POST');
    expect((await api.get('/warehouses')).status).toBe(200);
    const res = await app.inject({ method: 'POST', url: '/api/warehouses', headers: { 'x-computer-name': 'MAY-KHO', cookie: (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'admin@example.com', password: 'Foodland@123' } })).headers['set-cookie'] as string }, payload: { code: 'K9', name: 'Kho 9' } });
    expect(res.statusCode).toBeLessThan(300);
    const clients = (await probe('/clients')).body as { user: string; computer: string; count: number; writes: number; recent: { route: string }[] }[];
    const device = clients.find((c) => c.computer === 'MAY-KHO')!;
    expect(device).toMatchObject({ user: 'Người Thử', count: 1, writes: 1 });
    expect(clients.filter((c) => c.user === 'Người Thử').length).toBeGreaterThanOrEqual(2);
  });
});
