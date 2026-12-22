import argon2 from 'argon2';
import { PAYMENT_TERMS } from '@foodland/shared';
import { loadEnv } from '../config/env';
import { createDb } from './client';

/** Danh mục mặc định (lấy từ ảnh MISA). `[GIẢ ĐỊNH]` Đơn vị gốc "FL" là công ty; người dùng đổi tên được. */
const DEFAULT_ENTRIES = [
  ...PAYMENT_TERMS.map((t) => ({ kind: 'PAYMENT_TERM', code: t.code, name: t.name, attrs: { creditDays: t.creditDays, discountDays: t.discountDays, discountRate: t.discountRate } })),
  ...[
    ['Tiền mặt', 'Tiền mặt'],
    ['Chuyển khoản', 'Chuyển khoản'],
    ['TM/CK', 'Tiền mặt hoặc chuyển khoản'],
  ].map(([name, description]) => ({ kind: 'PAYMENT_FORM', code: name!, name: name!, description, attrs: {} })),
  ...[
    ['01GTKT3/001', 'Hóa đơn giá trị gia tăng'],
    ['01GTKT0/001', 'Hóa đơn giá trị gia tăng (HĐ điện tử)'],
    ['02GTTT3/001', 'Hóa đơn bán hàng'],
    ['02GTTT0/001', 'Hóa đơn bán hàng (HĐ điện tử)'],
    ['04HGDL3/001', 'Phiếu xuất kho gửi bán hàng đại lý'],
    ['03XKNB3/001', 'Phiếu xuất kho kiêm vận chuyển hàng hóa nội bộ'],
    ['07KPTQ3/001', 'Hóa đơn bán hàng (dành cho tổ chức, cá nhân trong khu phi thuế quan)'],
  ].map(([code, name]) => ({ kind: 'INVOICE_TEMPLATE', code: code!, name: name!, attrs: {} })),
  { kind: 'DEPARTMENT', code: 'FL', name: 'FoodlandJSC', attrs: { level: 'Công ty', salaryExpenseAccount: '' } },
];

/** Tạo tài khoản quản trị đầu tiên (nếu chưa có). Chạy: pnpm db:seed. Production: đặt SEED_ADMIN_* rồi đổi mật khẩu ngay. */
async function seed() {
  const env = loadEnv();
  const db = createDb(env.DATABASE_URL);
  try {
    // Danh mục mặc định: chỉ thêm dòng chưa có, không ghi đè dòng người dùng đã sửa.
    for (const entry of DEFAULT_ENTRIES) {
      await db
        .insertInto('catalogEntry')
        .values({ kind: entry.kind, code: entry.code, name: entry.name, description: 'description' in entry ? String(entry.description) : null, attrs: JSON.stringify(entry.attrs) })
        .onConflict((oc) => oc.columns(['kind', 'code']).doNothing())
        .execute();
    }
    const email = env.SEED_ADMIN_EMAIL.toLowerCase();
    const exists = await db.selectFrom('appUser').select('userId').where('email', '=', email).executeTakeFirst();
    if (exists) return console.log(`Đã có tài khoản ${email}, bỏ qua.`);
    // Mật khẩu mặc định nằm công khai trong mã nguồn.
    if (env.NODE_ENV === 'production' && env.SEED_ADMIN_PASSWORD === 'Foodland@123') throw new Error('Đặt SEED_ADMIN_PASSWORD khác mật khẩu mẫu trước khi tạo quản trị viên ở production.');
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
