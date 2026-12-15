import { sql, type Transaction } from 'kysely';
import type { Db } from '@/db/client';
import type { DB } from '@/db/schema';

export interface Reference {
  table: string;
  column: string;
}

const cache = new Map<string, Promise<Reference[]>>();

/** Mọi cột (ở bảng khác) có khóa ngoại trỏ tới `table`. Tra một lần từ CSDL rồi nhớ lại. */
export function foreignReferences(db: Db | Transaction<DB>, table: string): Promise<Reference[]> {
  let cached = cache.get(table);
  if (!cached) {
    cached = sql<Reference>`
      SELECT c.conrelid::regclass::text AS "table", a.attname AS "column"
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
      WHERE c.contype = 'f' AND c.confrelid = ${table}::regclass`
      .execute(db)
      .then((r) => r.rows);
    cache.set(table, cached);
  }
  return cached;
}

/** Có dòng nào ở các bảng khác (trừ `except`) đang trỏ tới giá trị này. */
export async function isReferenced(db: Db | Transaction<DB>, table: string, value: string, except: string[] = []): Promise<boolean> {
  for (const ref of await foreignReferences(db, table)) {
    if (except.includes(ref.table)) continue;
    const hit = await sql`SELECT 1 FROM ${sql.table(ref.table)} WHERE ${sql.ref(ref.column)} = ${value} LIMIT 1`.execute(db);
    if (hit.rows.length > 0) return true;
  }
  return false;
}
