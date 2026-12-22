import { sql } from 'kysely';
import type { Db } from '@/db/client';

/**
 * Số chứng từ kế tiếp dạng tiền tố + chữ số, không nhỏ hơn `start` + 1; xét mọi cột `sources` (các bảng dùng chung một dãy số).
 * Tên bảng, cột chỉ lấy từ mã nguồn, không từ người dùng.
 */
export async function nextNumber(db: Pick<Db, 'selectFrom'> & { executeQuery?: unknown }, prefix: string, digits: number, start: number, sources: { table: string; column: string }[]): Promise<string> {
  const pattern = `^${prefix}[0-9]+$`;
  const parts = sources.map(({ table, column }) => sql`SELECT COALESCE(MAX(substr(${sql.ref(column)}, ${prefix.length + 1})::bigint), 0) AS n FROM ${sql.table(table)} WHERE ${sql.ref(column)} ~ ${pattern}`);
  const union = parts.reduce((acc, part) => sql`${acc} UNION ALL ${part}`);
  const row = await sql<{ n: string }>`SELECT COALESCE(MAX(n), 0)::text AS n FROM (${union}) t`.execute(db as Db);
  const max = Math.max(start, Number(row.rows[0]?.n ?? 0));
  return `${prefix}${String(max + 1).padStart(digits, '0')}`;
}
