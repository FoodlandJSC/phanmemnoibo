import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { client, createApp, createUser, resetDatabase } from './helpers';

let app: NestFastifyApplication;
beforeAll(async () => {
  await resetDatabase();
  await createUser('a@example.com', 'Foodland@123', 'SALES', { fullName: 'Nguyễn Văn An' });
  app = await createApp();
});
afterAll(async () => {
  await app?.close();
});
async function login(password = 'Foodland@123', email = 'a@example.com') {
  const api = client(app);
  expect((await api.login(email, password)).status).toBe(204);
  return api;
}
const logs = 'search=&page=1&pageSize=20';

describe('tài khoản của tôi', () => {
  it('xem, sửa hồ sơ; đổi email đăng nhập', async () => {
    const api = await login();
    expect((await api.get('/account/profile')).body).toMatchObject({ lastName: 'Nguyễn Văn', firstName: 'An', email: 'a@example.com', gender: 'other', avatar: '' });
    expect((await api.put('/account/profile', { lastName: 'Trần', firstName: 'Bình', birthDate: '1990-05-01', gender: 'male', address: 'Hà Nội' })).status).toBe(204);
    expect((await api.put('/account/avatar', { avatar: 'data:image/png;base64,AAAA' })).status).toBe(204);
    expect((await api.put('/account/login', { field: 'phone', value: '0900000000' })).status).toBe(204);
    expect((await api.get('/account/profile')).body).toMatchObject({ lastName: 'Trần', firstName: 'Bình', birthDate: '1990-05-01', gender: 'male', address: 'Hà Nội', avatar: 'data:image/png;base64,AAAA', phone: '0900000000' });
    expect((await api.put('/account/login', { field: 'email', value: 'sai' })).status).toBe(400);
  });

  it('thiết bị: đăng xuất thiết bị khác; đổi mật khẩu cắt các phiên còn lại; nhật ký', async () => {
    const first = await login();
    const second = await login();
    const devices = (await first.get(`/account/devices?${logs}`)).body as { items: { id: string; current: boolean }[]; total: number };
    expect(devices.items.filter((d) => d.current)).toHaveLength(1);
    expect(devices.total).toBeGreaterThanOrEqual(2);
    expect((await first.post('/account/devices/logout', { ids: devices.items.filter((d) => !d.current).map((d) => d.id) })).status).toBe(204);
    expect((await second.get('/account/profile')).status).toBe(401);
    expect((await first.get(`/account/devices?${logs}`)).body.total).toBe(1);

    const third = await login();
    expect((await first.put('/account/password', { current: 'sai', next: 'Foodland@456', confirm: 'Foodland@456' })).status).toBe(400);
    expect((await first.put('/account/password', { current: 'Foodland@123', next: 'Foodland@456', confirm: 'Foodland@456' })).status).toBe(204);
    expect((await third.get('/account/profile')).status).toBe(401);
    expect((await first.get('/account/profile')).status).toBe(200);
    await login('Foodland@456');

    const activities = (await first.get(`/account/activities?${logs}`)).body as { items: { action: string }[] };
    expect(activities.items.map((a) => a.action)).toEqual(expect.arrayContaining(['login', 'logout', 'password']));
  });

  it('đăng xuất thì không gọi được API nữa', async () => {
    const api = await login('Foodland@456');
    expect((await api.post('/auth/logout')).status).toBe(204);
    expect((await api.get('/account/profile')).status).toBe(401);
  });
});
