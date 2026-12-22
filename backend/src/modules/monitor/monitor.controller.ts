import { timingSafeEqual } from 'node:crypto';
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Post, Query, UseGuards } from '@nestjs/common';
import { sql } from 'kysely';
import type { FastifyRequest } from 'fastify';
import { Public } from '@/common/auth-context';
import { notFound, unauthorized } from '@/common/errors';
import { loadEnv } from '@/config/env';
import { poolOf, type Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import { MonitorStore, SLOW_QUERY_MS, SLOW_REQUEST_MS } from './monitor.store';

/**
 * Cổng đo cho công cụ giám sát riêng (thư mục `monitor/`), không phải chức năng của phần mềm.
 * Không đặt `MONITOR_TOKEN` thì các đường dẫn này coi như không tồn tại.
 */
@Injectable()
class MonitorTokenGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const expected = Buffer.from(loadEnv().MONITOR_TOKEN);
    if (!expected.length) throw notFound('Không tìm thấy.');
    const given = Buffer.from(String(context.switchToHttp().getRequest<FastifyRequest>().headers['x-monitor-token'] ?? ''));
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw unauthorized('Sai mã giám sát.');
    return true;
  }
}

const WINDOW = { '5m': 5 * 60_000, '15m': 15 * 60_000, '1h': 60 * 60_000 } as const;
const windowOf = (w?: string) => WINDOW[(w as keyof typeof WINDOW) ?? '15m'] ?? WINDOW['15m'];

/** Số liệu đo nằm trong bộ nhớ, khởi động lại thì xóa. */
@Public()
@UseGuards(MonitorTokenGuard)
@Controller('monitor')
export class MonitorController {
  constructor(
    private readonly store: MonitorStore,
    @InjectDb() private readonly db: Db,
  ) {}

  @Get('overview')
  async overview(@Query('window') window?: string) {
    const span = windowOf(window);
    const pool = poolOf(this.db);
    const started = performance.now();
    await sql`SELECT 1`.execute(this.db);
    const pingMs = Math.round((performance.now() - started) * 10) / 10;
    const mem = process.memoryUsage();
    return {
      now: Date.now(),
      node: process.version,
      env: loadEnv().NODE_ENV,
      pid: process.pid,
      startedAt: this.store.startedAt,
      uptimeSec: Math.round((Date.now() - this.store.startedAt) / 1000),
      memory: { rssMb: Math.round(mem.rss / 1048576), heapMb: Math.round(mem.heapUsed / 1048576) },
      inflight: this.store.inflight,
      peakInflight: this.store.peakInflight,
      thresholds: { slowRequestMs: SLOW_REQUEST_MS, slowQueryMs: SLOW_QUERY_MS },
      window: this.store.window(span),
      last1m: this.store.window(60_000),
      db: {
        pingMs,
        pool: pool ? { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount, max: 10 } : null,
        queries: this.store.queryCount,
        avgQueryMs: this.store.queryCount ? Math.round((this.store.queryMs / this.store.queryCount) * 100) / 100 : 0,
        slowQueries: this.store.slowQueryCount,
        failedQueries: this.store.failedQueryCount,
      },
      series: this.store.series(60),
      samples: this.store.samplesList(),
    };
  }

  @Get('requests')
  requests(@Query('limit') limit?: string, @Query('errors') errors?: string, @Query('minMs') minMs?: string, @Query('route') route?: string) {
    return this.store.recent(Math.min(Math.max(Number(limit) || 100, 1), 500), { onlyErrors: errors === '1', ...(Number(minMs) ? { minMs: Number(minMs) } : {}), ...(route ? { route } : {}) });
  }

  /** Từng tài khoản trên từng máy đang làm gì. */
  @Get('clients')
  clients(@Query('window') window?: string) {
    return this.store.clients(windowOf(window));
  }

  @Get('routes')
  routes(@Query('window') window?: string) {
    return this.store.routes(windowOf(window));
  }

  @Get('slow-queries')
  slowQueries() {
    return { threshold: SLOW_QUERY_MS, groups: this.store.slowQueryGroups(), recent: this.store.slowQueryList(100) };
  }

  /** Xóa số liệu đã gom (thường làm ngay trước khi chạy kiểm tải để số liệu sạch). */
  @Post('reset')
  reset() {
    this.store.reset();
    return { ok: true };
  }
}
