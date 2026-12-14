import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import argon2 from 'argon2';
import pg from 'pg';
import { migrate } from '../src/db/migrate';

export const TEST_DB_URL = process.env.TEST_DATABASE_URL ?? 'postgres://pg@localhost:5544/foodland_test';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = TEST_DB_URL;
process.env.JWT_SECRET = 'khoa-kiem-thu-khong-dung-o-production-1234567890';
process.env.CORS_ORIGINS = '';

/** Xóa sạch CSDL kiểm thử rồi chạy lại mọi migration. */
export async function resetDatabase() {
  const client = new pg.Client({ connectionString: TEST_DB_URL });
  await client.connect();
  await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await client.end();
  await migrate(TEST_DB_URL);
}

export async function createUser(email: string, password: string, roleCode: string, extra: { userCode?: string; fullName?: string; status?: number } = {}) {
  const client = new pg.Client({ connectionString: TEST_DB_URL });
  await client.connect();
  await client.query(
    'INSERT INTO app_user (user_code, email, password_hash, full_name, role_code, status) VALUES ($1,$2,$3,$4,$5,$6)',
    [extra.userCode ?? email.split('@')[0]!.toUpperCase(), email, await argon2.hash(password), extra.fullName ?? 'Người Thử', roleCode, extra.status ?? 1],
  );
  await client.end();
}

export async function createApp(): Promise<NestFastifyApplication> {
  const { AppModule } = await import('../src/app.module');
  const { configureApp } = await import('../src/app.setup');
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
  await configureApp(app);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

/** Gọi API kèm cookie phiên. */
export function client(app: NestFastifyApplication) {
  let cookie = '';
  const call = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) => {
    const res = await app.inject({ method, url: `/api${url}`, payload: payload as object | undefined, headers: cookie ? { cookie } : {} });
    const set = res.headers['set-cookie'];
    if (set) {
      const first = (Array.isArray(set) ? set[0] : set)!.split(';')[0]!;
      cookie = first.endsWith('=') ? '' : first;
    }
    let body: unknown = undefined;
    try {
      body = res.body ? JSON.parse(res.body) : undefined;
    } catch {
      body = res.body;
    }
    return { status: res.statusCode, body: body as any, headers: res.headers };
  };
  return {
    get: (url: string) => call('GET', url),
    post: (url: string, payload?: unknown) => call('POST', url, payload),
    put: (url: string, payload?: unknown) => call('PUT', url, payload),
    del: (url: string) => call('DELETE', url),
    login: (email: string, password: string, remember = false) => call('POST', '/auth/login', { email, password, remember }),
  };
}
