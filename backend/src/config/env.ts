import { existsSync } from 'node:fs';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1, 'Thiếu DATABASE_URL'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET tối thiểu 32 ký tự'),
  SESSION_HOURS: z.coerce.number().positive().default(12),
  SESSION_REMEMBER_HOURS: z.coerce.number().positive().default(720),
  CORS_ORIGINS: z.string().default(''),
  /** Cookie phiên chỉ gửi qua HTTPS. Bỏ trống: bật ở production. Chỉ đặt `false` khi chạy HTTP trong mạng nội bộ. */
  COOKIE_SECURE: z.enum(['true', 'false', '']).default(''),
  SEED_ADMIN_EMAIL: z.string().default('admin@example.com'),
  SEED_ADMIN_PASSWORD: z.string().default('Foodland@123'),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** Đọc `.env` (nếu có) rồi kiểm tra biến môi trường; lỗi thì dừng với thông báo rõ. */
export function loadEnv(): Env {
  if (cached) return cached;
  if (existsSync('.env')) process.loadEnvFile('.env');
  // Ngày chứng từ, "hôm nay" trên báo cáo theo giờ Việt Nam dù máy chủ đặt múi giờ khác.
  process.env.TZ ||= 'Asia/Ho_Chi_Minh';
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Cấu hình môi trường không hợp lệ:\n${lines}`);
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.JWT_SECRET.startsWith('doi-khoa-nay')) {
    throw new Error('JWT_SECRET còn là giá trị mẫu, hãy đổi ở production.');
  }
  cached = parsed.data;
  return cached;
}
