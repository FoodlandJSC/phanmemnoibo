import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import pg from 'pg';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { outbox } from '../src/modules/auth/mail.service';
import { client, createApp, createUser, resetDatabase, TEST_DB_URL } from './helpers';

let app: NestFastifyApplication;
beforeAll(async () => {
  await resetDatabase();
  await createUser('a@example.com', 'Foodland@123', 'SALES', { fullName: 'Nguyễn Văn An' });
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN', { fullName: 'Quản trị' });
  app = await createApp();
});
afterAll(async () => {
  await app?.close();
});
beforeEach(async () => {
  outbox.length = 0;
  await sql('DELETE FROM login_challenge'); // mỗi test một mẻ mới, khỏi chạm giới hạn 10 mã mỗi giờ
});

const PASSWORD = 'Foodland@123';
const lastCode = () => /(\d{6})/.exec(outbox.at(-1)!.text)![1]!;
async function sql(text: string, params: unknown[] = []) {
  const db = new pg.Client({ connectionString: TEST_DB_URL });
  await db.connect();
  await db.query(text, params);
  await db.end();
}
/** Gọi thẳng, tự giữ cookie, để thử cả cookie "nhớ máy". */
async function post(url: string, payload: object, cookies = '') {
  const res = await app.inject({ method: 'POST', url: `/api${url}`, payload, headers: cookies ? { cookie: cookies } : {} });
  const set = ([] as string[]).concat((res.headers['set-cookie'] as string | string[] | undefined) ?? []).map((c) => c.split(';')[0]!).filter((c) => !c.endsWith('='));
  let body: Record<string, any> | undefined;
  try {
    body = res.body ? JSON.parse(res.body) : undefined;
  } catch {
    body = undefined;
  }
  return { status: res.statusCode, body, cookies: set.join('; ') };
}
async function loginPlain(email = 'a@example.com') {
  const api = client(app);
  expect((await api.login(email, PASSWORD)).status).toBe(204);
  return api;
}
/** Đăng nhập tới bước nhập mã; trả về mã lần chờ. */
async function startLogin(cookies = '') {
  const first = await post('/auth/login', { email: 'a@example.com', password: PASSWORD, remember: false }, cookies);
  expect(first.status).toBe(200);
  expect(first.body).toMatchObject({ twoFactor: true, email: 'a***@example.com' });
  expect(first.cookies).toBe(''); // chưa có phiên
  return first.body!.challenge as string;
}

describe('xác thực 2 yếu tố qua email', () => {
  it('bật: cần mật khẩu, thư tới email đúng, mã sai không bật, mã đúng thì bật', async () => {
    const api = await loginPlain();
    expect((await api.get('/account/profile')).body.twoFactorEnabled).toBe(false);
    expect((await api.post('/account/two-factor/request', { password: 'sai' })).status).toBe(400);
    expect(outbox).toHaveLength(0);
    const asked = await api.post('/account/two-factor/request', { password: PASSWORD });
    expect(asked.status).toBe(201);
    expect(asked.body).toMatchObject({ email: 'a***@example.com' });
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ to: 'a@example.com' });
    const challenge = asked.body.challenge as string;
    expect((await api.post('/account/two-factor/enable', { challenge, code: '000000' })).status).toBe(400);
    expect((await api.get('/account/profile')).body.twoFactorEnabled).toBe(false);
    expect((await api.post('/account/two-factor/enable', { challenge, code: lastCode() })).status).toBe(204);
    expect((await api.get('/account/profile')).body.twoFactorEnabled).toBe(true);
    expect((await api.post('/account/two-factor/request', { password: PASSWORD })).status).toBe(400); // đã bật
    expect((await api.put('/account/login', { field: 'email', value: 'moi@example.com' })).status).toBe(400); // không đổi email khi đang bật
  });

  it('đăng nhập: đúng mật khẩu chưa vào được, mã sai bị từ chối, mã đúng vào được, mã dùng một lần', async () => {
    const challenge = await startLogin();
    expect(outbox).toHaveLength(1);
    const code = lastCode();
    const wrong = await post('/auth/login/verify', { challenge, code: code === '123456' ? '654321' : '123456', trustDevice: false });
    expect(wrong.status).toBe(401);
    const ok = await post('/auth/login/verify', { challenge, code, trustDevice: false });
    expect(ok.status).toBe(204);
    expect(ok.cookies).toContain('foodland_session=');
    expect(ok.cookies).not.toContain('foodland_device');
    const me = await app.inject({ method: 'GET', url: '/api/account/profile', headers: { cookie: ok.cookies } });
    expect(me.statusCode).toBe(200);
    expect((await post('/auth/login/verify', { challenge, code, trustDevice: false })).status).toBe(401); // mã đã dùng
  });

  it('sai mật khẩu thì không gửi thư', async () => {
    expect((await client(app).login('a@example.com', 'sai')).status).toBe(401);
    expect(outbox).toHaveLength(0);
  });

  it('nhập sai quá 5 lần thì lần chờ bị hủy, mã đúng cũng không dùng được nữa', async () => {
    const challenge = await startLogin();
    const code = lastCode();
    const bad = code === '111111' ? '222222' : '111111';
    for (let i = 0; i < 5; i++) expect((await post('/auth/login/verify', { challenge, code: bad, trustDevice: false })).status).toBe(401);
    expect((await post('/auth/login/verify', { challenge, code, trustDevice: false })).status).toBe(401);
  });

  it('gửi lại: phải đợi 60 giây; mã cũ mất hiệu lực, mã mới dùng được', async () => {
    const challenge = await startLogin();
    const oldCode = lastCode();
    expect((await post('/auth/login/resend', { challenge })).status).toBe(429);
    await sql("UPDATE login_challenge SET sent_at = now() - interval '2 minutes' WHERE challenge_id = $1", [challenge]);
    expect((await post('/auth/login/resend', { challenge })).status).toBe(201);
    expect(outbox).toHaveLength(2);
    const fresh = lastCode();
    if (fresh !== oldCode) expect((await post('/auth/login/verify', { challenge, code: oldCode, trustDevice: false })).status).toBe(401);
    expect((await post('/auth/login/verify', { challenge, code: fresh, trustDevice: false })).status).toBe(204);
  });

  it('mã hết hạn sau 10 phút', async () => {
    const challenge = await startLogin();
    await sql("UPDATE login_challenge SET expires_at = now() - interval '1 minute' WHERE challenge_id = $1", [challenge]);
    expect((await post('/auth/login/verify', { challenge, code: lastCode(), trustDevice: false })).status).toBe(401);
    expect((await post('/auth/login/resend', { challenge })).status).toBe(401);
  });

  it('nhớ máy: lần sau cùng máy không hỏi mã; đổi mật khẩu thì hỏi lại', async () => {
    const challenge = await startLogin();
    const ok = await post('/auth/login/verify', { challenge, code: lastCode(), trustDevice: true });
    expect(ok.status).toBe(204);
    expect(ok.cookies).toContain('foodland_device=');
    const device = /foodland_device=[^;]+/.exec(ok.cookies)![0];
    outbox.length = 0;
    const again = await post('/auth/login', { email: 'a@example.com', password: PASSWORD, remember: false }, device);
    expect(again.status).toBe(204); // vào thẳng
    expect(outbox).toHaveLength(0);
    // Máy khác (không có cookie) vẫn bị hỏi.
    expect((await post('/auth/login', { email: 'a@example.com', password: PASSWORD, remember: false })).status).toBe(200);
    // Đổi mật khẩu: máy đã nhớ phải nhập mã lại.
    const session = ok.cookies.split('; ').find((c) => c.startsWith('foodland_session='))!;
    const change = await app.inject({ method: 'PUT', url: '/api/account/password', payload: { current: PASSWORD, next: 'Foodland@456', confirm: 'Foodland@456' }, headers: { cookie: session } });
    expect(change.statusCode).toBe(204);
    const afterChange = await post('/auth/login', { email: 'a@example.com', password: 'Foodland@456', remember: false }, device);
    expect(afterChange.status).toBe(200);
    await app.inject({ method: 'PUT', url: '/api/account/password', payload: { current: 'Foodland@456', next: PASSWORD, confirm: PASSWORD }, headers: { cookie: session } }).catch(() => undefined);
    await sql("UPDATE app_user SET password_hash = (SELECT password_hash FROM app_user WHERE email = 'admin@example.com') WHERE email = 'a@example.com'"); // trả mật khẩu về Foodland@123
  });

  it('nhập sai mã nhiều lần thì bị khóa tạm như sai mật khẩu', async () => {
    await sql("DELETE FROM audit_log WHERE action = 'login-failed'");
    for (let round = 0; round < 2; round++) {
      const challenge = await startLogin();
      for (let i = 0; i < 5; i++) await post('/auth/login/verify', { challenge, code: '000001', trustDevice: false });
    }
    expect((await client(app).login('a@example.com', PASSWORD)).status).toBe(429);
    await sql("DELETE FROM audit_log WHERE action = 'login-failed'");
  });

  it('người không phải quản trị không tắt giúp được; quản trị tắt thì đăng nhập lại chỉ cần mật khẩu', async () => {
    const user = await loginPlainWithCode();
    const admin = await loginPlain('admin@example.com');
    const users = (await admin.get('/users')).body as { id: string; email: string; twoFactorEnabled: boolean }[];
    const target = users.find((u) => u.email === 'a@example.com')!;
    expect(target.twoFactorEnabled).toBe(true);
    const adminId = users.find((u) => u.email === 'admin@example.com')!.id;
    expect((await user.post(`/users/${adminId}/two-factor/reset`)).status).toBe(403);
    expect((await admin.post(`/users/${target.id}/two-factor/reset`)).status).toBe(204);
    expect((await client(app).login('a@example.com', PASSWORD)).status).toBe(204);
  });

  it('tắt: cần đúng mật khẩu', async () => {
    const api = await loginPlain();
    expect((await api.post('/account/two-factor/disable', { password: PASSWORD })).status).toBe(400); // đã bị quản trị tắt ở test trước
    const asked = await api.post('/account/two-factor/request', { password: PASSWORD });
    expect((await api.post('/account/two-factor/enable', { challenge: asked.body.challenge, code: lastCode() })).status).toBe(204);
    expect((await api.post('/account/two-factor/disable', { password: 'sai' })).status).toBe(400);
    expect((await api.post('/account/two-factor/disable', { password: PASSWORD })).status).toBe(204);
    expect((await api.get('/account/profile')).body.twoFactorEnabled).toBe(false);
    const log = (await api.get('/account/activities?search=&page=1&pageSize=50')).body as { items: { action: string }[] };
    expect(log.items.map((a) => a.action)).toEqual(expect.arrayContaining(['two-factor-on', 'two-factor-off']));
  });
});

async function loginPlainWithCode() {
  const challenge = await startLogin();
  const api = client(app);
  const done = await app.inject({ method: 'POST', url: '/api/auth/login/verify', payload: { challenge, code: lastCode(), trustDevice: false } });
  expect(done.statusCode).toBe(204);
  const cookie = ([] as string[]).concat(done.headers['set-cookie'] as string).map((c) => c.split(';')[0]!).join('; ');
  return {
    post: async (url: string) => (await app.inject({ method: 'POST', url: `/api${url}`, headers: { cookie } })).statusCode === 403 ? { status: 403 } : { status: 0 },
    api,
  };
}
