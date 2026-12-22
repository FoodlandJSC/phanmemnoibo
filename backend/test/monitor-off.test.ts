import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { createApp, resetDatabase } from './helpers';

// Đặt rỗng rõ ràng để không lấy mã trong backend/.env của máy đang phát triển.
process.env.MONITOR_TOKEN = '';

let app: NestFastifyApplication;
beforeAll(async () => {
  await resetDatabase();
  app = await createApp();
});
afterAll(async () => {
  await app?.close();
});

describe('không đặt MONITOR_TOKEN', () => {
  it('cổng đo coi như không tồn tại', async () => {
    for (const token of ['', 'bat-ky-ma-nao-cung-khong-duoc-123456']) {
      const res = await app.inject({ method: 'GET', url: '/api/monitor/overview', headers: { 'x-monitor-token': token } });
      expect(res.statusCode).toBe(404);
    }
  });
});
