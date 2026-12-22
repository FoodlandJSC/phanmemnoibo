/** Tình trạng CSDL: kết nối, truy vấn đang chạy, khóa chờ, dung lượng. Chỉ đọc. */
export async function databaseStatus(pool) {
  const run = async (sql) => (await pool.query(sql)).rows;
  const [size] = await run(`SELECT pg_database_size(current_database())::text AS bytes, current_database() AS name`);
  const [stat] = await run(`SELECT xact_commit::text AS commits, xact_rollback::text AS rollbacks, deadlocks::text AS deadlocks, temp_bytes::text, ROUND(100.0 * blks_hit / NULLIF(blks_hit + blks_read, 0), 2)::text AS hit FROM pg_stat_database WHERE datname = current_database()`);
  const connections = await run(`SELECT COALESCE(state, 'khác') AS state, COUNT(*)::text AS n FROM pg_stat_activity WHERE datname = current_database() GROUP BY 1 ORDER BY 2 DESC`);
  const [limit] = await run(`SELECT setting AS max FROM pg_settings WHERE name = 'max_connections'`);
  const running = await run(`SELECT pid, state, ROUND(EXTRACT(EPOCH FROM now() - query_start)::numeric, 2)::text AS sec, wait_event_type AS wait, LEFT(REGEXP_REPLACE(query, '\\s+', ' ', 'g'), 300) AS query FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid() AND state <> 'idle' ORDER BY query_start LIMIT 20`);
  const [locks] = await run(`SELECT COUNT(*)::text AS waiting FROM pg_locks WHERE NOT granted`);
  const tables = await run(`SELECT relname AS name, n_live_tup::text AS rows, pg_total_relation_size(relid)::text AS bytes, seq_scan::text AS seq, COALESCE(idx_scan, 0)::text AS idx FROM pg_stat_user_tables ORDER BY pg_total_relation_size(relid) DESC LIMIT 15`);
  const num = (v) => Number(v ?? 0);
  return {
    name: size.name,
    sizeBytes: num(size.bytes),
    commits: num(stat?.commits),
    rollbacks: num(stat?.rollbacks),
    deadlocks: num(stat?.deadlocks),
    cacheHitPct: stat?.hit == null ? null : num(stat.hit),
    tempBytes: num(stat?.temp_bytes),
    maxConnections: num(limit?.max),
    connections: connections.map((c) => ({ state: c.state, count: num(c.n) })),
    waitingLocks: num(locks?.waiting),
    running: running.map((r) => ({ pid: r.pid, state: r.state, seconds: num(r.sec), wait: r.wait, query: r.query })),
    tables: tables.map((t) => ({ name: t.name, rows: num(t.rows), bytes: num(t.bytes), seqScans: num(t.seq), indexScans: num(t.idx) })),
  };
}
