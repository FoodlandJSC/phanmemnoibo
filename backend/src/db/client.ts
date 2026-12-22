import { CamelCasePlugin, Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { DB } from './schema';

// NUMERIC -> số (tiền, số lượng; tối đa 18 chữ số, FE dùng number); DATE -> chuỗi 'YYYY-MM-DD' (không đổi múi giờ).
// BIGINT giữ chuỗi (id); TIMESTAMPTZ -> Date.
pg.types.setTypeParser(1700, (v) => parseFloat(v));
pg.types.setTypeParser(1082, (v) => v);

export type Db = Kysely<DB>;

/** Hồ kết nối của từng `Db`, để trang giám sát xem số kết nối đang dùng, đang chờ. */
const pools = new WeakMap<object, pg.Pool>();
export const poolOf = (db: Db): pg.Pool | undefined => pools.get(db);

/** Hàm gọi sau mỗi câu truy vấn (thời gian ms, câu lệnh không kèm tham số, có lỗi hay không). */
export type QueryObserver = (ms: number, sql: string, failed: boolean) => void;

export function createDb(connectionString: string, observe?: QueryObserver): Db {
  const pool = new pg.Pool({ connectionString, max: 10 });
  const db = new Kysely<DB>({
    dialect: new PostgresDialect({ pool }),
    plugins: [new CamelCasePlugin()],
    ...(observe ? { log: (event) => observe(event.queryDurationMillis, event.query.sql, event.level === 'error') } : {}),
  });
  pools.set(db, pool);
  return db;
}
