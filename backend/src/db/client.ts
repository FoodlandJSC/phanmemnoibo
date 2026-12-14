import { CamelCasePlugin, Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { DB } from './schema';

// NUMERIC -> số (tiền, số lượng; tối đa 18 chữ số, FE dùng number); DATE -> chuỗi 'YYYY-MM-DD' (không đổi múi giờ).
// BIGINT giữ chuỗi (id); TIMESTAMPTZ -> Date.
pg.types.setTypeParser(1700, (v) => parseFloat(v));
pg.types.setTypeParser(1082, (v) => v);

export type Db = Kysely<DB>;

export function createDb(connectionString: string): Db {
  return new Kysely<DB>({
    dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString, max: 10 }) }),
    plugins: [new CamelCasePlugin()],
  });
}
