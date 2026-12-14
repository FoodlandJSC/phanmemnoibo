import fastifyCookie from '@fastify/cookie';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { z } from 'zod';
import { loadEnv } from './config/env';
import { AllExceptionsFilter } from './common/http-exception.filter';

/** Cấu hình chung cho bản chạy thật và bản kiểm thử. */
// Thông báo kiểm tra dữ liệu bằng tiếng Việt (những chỗ cần câu riêng đã đặt ở từng schema).
z.config({ customError: (issue) => (issue.code === 'invalid_type' ? 'Thiếu hoặc sai kiểu dữ liệu.' : undefined) });

export async function configureApp(app: NestFastifyApplication): Promise<void> {
  const env = loadEnv();
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new AllExceptionsFilter());
  await app.register(fastifyCookie);
  const origins = env.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);
  if (origins.length) app.enableCors({ origin: origins, credentials: true });
}
