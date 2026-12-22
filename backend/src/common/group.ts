import { sql } from 'kysely';

/** Gom dòng theo khóa một lần: dò cả danh sách cho từng chứng từ rất chậm khi có hàng chục nghìn chứng từ. */
export function groupBy<T, K>(rows: readonly T[], keyOf: (row: T) => K): Map<K, T[]> {
  const out = new Map<K, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = out.get(key);
    if (group) group.push(row);
    else out.set(key, [row]);
  }
  return out;
}

/** Dòng đầu tiên của mỗi khóa (thay cho `find` lặp lại). */
export function firstBy<T, K>(rows: readonly T[], keyOf: (row: T) => K): Map<K, T> {
  const out = new Map<K, T>();
  for (const row of rows) {
    const key = keyOf(row);
    if (!out.has(key)) out.set(key, row);
  }
  return out;
}

/** `cột = ANY(mảng)`: cả danh sách ID là một tham số, không vướng giới hạn 65.535 tham số của `IN (...)`. */
export const anyId = (ids: readonly string[]) => sql<string>`any(${ids}::bigint[])`;
