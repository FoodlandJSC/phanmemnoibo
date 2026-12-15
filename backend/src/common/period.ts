import dayjs from 'dayjs';
import type { Db } from '@/db/client';
import type { Transaction } from 'kysely';
import type { DB } from '@/db/schema';
import { todayIso } from '@/common/today';

/** Ngày của số dư đầu kỳ. Chưa đặt (CSDL cũ) thì lấy 31/12 năm trước. */
export async function openingDateOf(db: Db | Transaction<DB>): Promise<string> {
  const row = await db.selectFrom('appSetting').select('settingValue').where('settingKey', '=', 'opening_date').executeTakeFirst();
  const value = row?.settingValue;
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : dayjs(todayIso()).subtract(1, 'year').endOf('year').format('YYYY-MM-DD');
}

/** Ngày khóa sổ, `null` nếu chưa khóa. */
export async function lockDateOf(db: Db | Transaction<DB>): Promise<string | null> {
  const row = await db.selectFrom('appSetting').select('settingValue').where('settingKey', '=', 'lock_date').executeTakeFirst();
  const value = row?.settingValue;
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}
