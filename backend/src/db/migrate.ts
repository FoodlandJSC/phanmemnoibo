import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { loadEnv } from '../config/env';

/**
 * Chạy các file db/migrations/NNNN_*.sql theo thứ tự, mỗi file một giao dịch.
 * Đã chạy rồi (bảng schema_migrations) thì bỏ qua. Không có chức năng lùi: sai thì viết migration sửa.
 */
export async function migrate(connectionString: string, dir = path.resolve('db/migrations')): Promise<string[]> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  const applied: string[] = [];
  try {
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const done = new Set((await client.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    for (const file of readdirSync(dir).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort()) {
      if (done.has(file)) continue;
      await client.query('BEGIN');
      try {
        await client.query(readFileSync(path.join(dir, file), 'utf8'));
        await client.query('INSERT INTO schema_migrations(name) VALUES ($1)', [file]);
        await client.query('COMMIT');
        applied.push(file);
      } catch (error) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${file} lỗi: ${(error as Error).message}`);
      }
    }
  } finally {
    await client.end();
  }
  return applied;
}

const isMain = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]));
if (isMain) {
  const env = loadEnv();
  migrate(env.DATABASE_URL).then(
    (applied) => console.log(applied.length ? `Đã chạy: ${applied.join(', ')}` : 'CSDL đã ở bản mới nhất.'),
    (error) => {
      console.error(error.message);
      process.exit(1);
    },
  );
}
