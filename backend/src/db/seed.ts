import argon2 from 'argon2';
import { loadEnv } from '../config/env';
import { createDb } from './client';

/** Tạo tài khoản quản trị đầu tiên (nếu chưa có). Chạy: pnpm db:seed. Production: đặt SEED_ADMIN_* rồi đổi mật khẩu ngay. */
async function seed() {
  const env = loadEnv();
  const db = createDb(env.DATABASE_URL);
  try {
    const email = env.SEED_ADMIN_EMAIL.toLowerCase();
    const exists = await db.selectFrom('appUser').select('userId').where('email', '=', email).executeTakeFirst();
    if (exists) return console.log(`Đã có tài khoản ${email}, bỏ qua.`);
    await db
      .insertInto('appUser')
      .values({ userCode: 'ADMIN', email, passwordHash: await argon2.hash(env.SEED_ADMIN_PASSWORD), fullName: 'Quản trị viên', roleCode: 'ADMIN', status: 1 })
      .execute();
    console.log(`Đã tạo quản trị viên ${email}.`);
  } finally {
    await db.destroy();
  }
}

seed().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
