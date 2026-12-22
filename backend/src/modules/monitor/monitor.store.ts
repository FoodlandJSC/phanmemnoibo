import { AsyncLocalStorage } from 'node:async_hooks';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { loadEnv } from '@/config/env';

/** Một yêu cầu API đã xử lý xong. Chỉ lưu mẫu đường dẫn (vd /sales-vouchers/:id), không lưu nội dung hay tham số. */
export interface RequestRecord {
  id: number;
  at: number;
  method: string;
  route: string;
  status: number;
  /** Tổng thời gian xử lý (ms). */
  ms: number;
  /** Thời gian chờ CSDL trong yêu cầu (ms) và số câu truy vấn. */
  dbMs: number;
  queries: number;
  user: string | null;
  ip: string;
  /** Mã người dùng, vai trò, máy và hệ điều hành của yêu cầu, để tách theo dõi theo từng tài khoản và thiết bị. */
  userId?: string;
  role?: string;
  computer?: string;
  os?: string;
  /** Thông báo lỗi trả về cho người dùng (chỉ khi status >= 400). */
  error?: string;
  /** Chi tiết kỹ thuật của lỗi 5xx (đầu stack), chỉ quản trị viên xem được. */
  detail?: string;
}

export interface QueryRecord {
  at: number;
  ms: number;
  sql: string;
  route: string | null;
  failed?: boolean;
}

export interface Bucket {
  /** Đầu phút (ms). */
  at: number;
  count: number;
  err4: number;
  err5: number;
  sumMs: number;
  maxMs: number;
  dbMs: number;
}

export interface Sample {
  at: number;
  rssMb: number;
  heapMb: number;
  cpuPct: number;
  loopMeanMs: number;
  loopP99Ms: number;
  loopMaxMs: number;
}

/** Yêu cầu đang xử lý dở; người dùng chỉ biết được sau khi qua bước đăng nhập nên đọc lúc cần. */
export type ActiveRequest = () => { userId?: string; computer?: string; ip: string; method: string; route: string; since: number };

interface RequestContext {
  route: string | null;
  dbMs: number;
  queries: number;
}

const REQUESTS_KEEP = 4000;
const QUERIES_KEEP = 300;
const BUCKETS_KEEP = 180;
const SAMPLES_KEEP = 180;
/** Câu truy vấn từ ngưỡng này trở lên được coi là chậm và lưu lại. */
export const SLOW_QUERY_MS = 100;
export const SLOW_REQUEST_MS = 1000;

const MINUTE = 60_000;
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Kho số liệu giám sát nằm trong bộ nhớ của tiến trình (khởi động lại thì xóa). Không ghi CSDL để không làm chậm thêm. */
@Injectable()
export class MonitorStore implements OnApplicationShutdown {
  readonly startedAt = Date.now();
  readonly als = new AsyncLocalStorage<RequestContext>();
  private seq = 0;
  private requests: RequestRecord[] = [];
  private slowQueries: QueryRecord[] = [];
  private buckets = new Map<number, Bucket>();
  private samples: Sample[] = [];
  inflight = 0;
  peakInflight = 0;
  readonly active = new Set<ActiveRequest>();
  queryCount = 0;
  queryMs = 0;
  slowQueryCount = 0;
  failedQueryCount = 0;
  private readonly loop: ReturnType<typeof monitorEventLoopDelay> = monitorEventLoopDelay({ resolution: 20 });
  private timer?: NodeJS.Timeout;
  private lastCpu = process.cpuUsage();
  private lastCpuAt = Date.now();

  constructor() {
    if (!loadEnv().MONITOR_TOKEN) return; // không bật giám sát thì không đo gì
    this.loop.enable();
    this.timer = setInterval(() => this.sample(), 5000);
    this.timer.unref();
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
    this.loop.disable();
  }

  private sample() {
    const now = Date.now();
    const cpu = process.cpuUsage(this.lastCpu);
    const wall = Math.max(1, now - this.lastCpuAt) * 1000;
    this.lastCpu = process.cpuUsage();
    this.lastCpuAt = now;
    const mem = process.memoryUsage();
    const toMs = (ns: number) => (Number.isFinite(ns) ? round1(ns / 1e6) : 0);
    this.samples.push({ at: now, rssMb: Math.round(mem.rss / 1048576), heapMb: Math.round(mem.heapUsed / 1048576), cpuPct: round1(((cpu.user + cpu.system) / wall) * 100), loopMeanMs: toMs(this.loop.mean), loopP99Ms: toMs(this.loop.percentile(99)), loopMaxMs: toMs(this.loop.max) });
    this.loop.reset();
    if (this.samples.length > SAMPLES_KEEP) this.samples.shift();
  }

  /** Gọi ở đầu mỗi yêu cầu; trả ngữ cảnh để đo thời gian CSDL của riêng yêu cầu đó. */
  begin(): RequestContext {
    this.inflight++;
    if (this.inflight > this.peakInflight) this.peakInflight = this.inflight;
    return { route: null, dbMs: 0, queries: 0 };
  }

  finish(record: Omit<RequestRecord, 'id'>) {
    this.inflight = Math.max(0, this.inflight - 1);
    this.requests.push({ ...record, id: ++this.seq });
    if (this.requests.length > REQUESTS_KEEP) this.requests.shift();
    const minute = Math.floor(record.at / MINUTE) * MINUTE;
    let b = this.buckets.get(minute);
    if (!b) {
      b = { at: minute, count: 0, err4: 0, err5: 0, sumMs: 0, maxMs: 0, dbMs: 0 };
      this.buckets.set(minute, b);
      if (this.buckets.size > BUCKETS_KEEP) this.buckets.delete(this.buckets.keys().next().value as number);
    }
    b.count++;
    b.sumMs += record.ms;
    b.dbMs += record.dbMs;
    if (record.ms > b.maxMs) b.maxMs = record.ms;
    if (record.status >= 500) b.err5++;
    else if (record.status >= 400) b.err4++;
  }

  query(ms: number, sql: string, failed: boolean) {
    this.queryCount++;
    this.queryMs += ms;
    if (failed) this.failedQueryCount++;
    const ctx = this.als.getStore();
    if (ctx) {
      ctx.dbMs += ms;
      ctx.queries++;
    }
    if (ms >= SLOW_QUERY_MS || failed) {
      this.slowQueryCount++;
      this.slowQueries.push({ at: Date.now(), ms: round1(ms), sql: sql.replace(/\s+/g, ' ').slice(0, 400), route: ctx?.route ?? null, ...(failed ? { failed } : {}) });
      if (this.slowQueries.length > QUERIES_KEEP) this.slowQueries.shift();
    }
  }

  recent(limit: number, filter: { onlyErrors?: boolean; minMs?: number; route?: string } = {}): RequestRecord[] {
    const out: RequestRecord[] = [];
    for (let i = this.requests.length - 1; i >= 0 && out.length < limit; i--) {
      const r = this.requests[i]!;
      if (filter.onlyErrors && r.status < 400) continue;
      if (filter.minMs && r.ms < filter.minMs) continue;
      if (filter.route && !r.route.includes(filter.route)) continue;
      out.push(r);
    }
    return out;
  }

  /**
   * Mỗi tài khoản trên mỗi máy là một mục: đang gọi gì, vừa làm gì, lỗi và chậm ra sao trong `windowMs` gần nhất.
   * Hai người dùng chung một tài khoản trên hai máy thành hai mục.
   */
  clients(windowMs: number) {
    const since = Date.now() - windowMs;
    const key = (r: { userId?: string; computer?: string; ip: string }) => `${r.userId}|${r.computer ?? ''}|${r.ip}`;
    const groups = new Map<string, RequestRecord[]>();
    for (const r of this.requests) {
      if (r.at < since || !r.userId) continue;
      const list = groups.get(key(r));
      if (list) list.push(r);
      else groups.set(key(r), [r]);
    }
    const running = [...this.active].map((read) => read()).filter((r) => r.userId);
    return [...groups.entries()]
      .map(([id, list]) => {
        const last = list[list.length - 1]!;
        const ms = list.map((r) => r.ms).sort((a, b) => a - b);
        return {
          id,
          userId: last.userId!,
          user: last.user ?? '',
          role: last.role ?? '',
          computer: last.computer ?? '',
          os: last.os ?? '',
          ip: last.ip,
          firstAt: list[0]!.at,
          lastAt: last.at,
          count: list.length,
          writes: list.filter((r) => r.method !== 'GET' && r.status < 400 && !/\/(reports|sales-stats|dashboard|auth)(\/|$)/.test(r.route)).length,
          err4: list.filter((r) => r.status >= 400 && r.status < 500).length,
          err5: list.filter((r) => r.status >= 500).length,
          slow: list.filter((r) => r.ms >= SLOW_REQUEST_MS).length,
          avgMs: round1(ms.reduce((s, v) => s + v, 0) / ms.length),
          p95Ms: round1(ms[Math.min(ms.length - 1, Math.floor(0.95 * ms.length))]!),
          running: running.filter((r) => key(r) === id).map((r) => ({ method: r.method, route: r.route, since: r.since })),
          recent: list.slice(-8).reverse().map((r) => ({ id: r.id, at: r.at, method: r.method, route: r.route, status: r.status, ms: r.ms, ...(r.error ? { error: r.error } : {}) })),
        };
      })
      .sort((a, b) => b.lastAt - a.lastAt);
  }

  /** Thống kê theo từng đường dẫn trong `windowMs` gần nhất. */
  routes(windowMs: number) {
    const since = Date.now() - windowMs;
    const groups = new Map<string, RequestRecord[]>();
    for (const r of this.requests) {
      if (r.at < since) continue;
      const key = `${r.method} ${r.route}`;
      const list = groups.get(key);
      if (list) list.push(r);
      else groups.set(key, [r]);
    }
    return [...groups.entries()].map(([key, list]) => {
      const sorted = list.map((r) => r.ms).sort((a, b) => a - b);
      const pct = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))]!;
      const sum = sorted.reduce((s, v) => s + v, 0);
      const db = list.reduce((s, r) => s + r.dbMs, 0);
      const queries = list.reduce((s, r) => s + r.queries, 0);
      const [method, ...route] = key.split(' ');
      return {
        method: method!,
        route: route.join(' '),
        count: list.length,
        err4: list.filter((r) => r.status >= 400 && r.status < 500).length,
        err5: list.filter((r) => r.status >= 500).length,
        avgMs: round1(sum / list.length),
        p50Ms: round1(pct(50)),
        p95Ms: round1(pct(95)),
        maxMs: round1(sorted[sorted.length - 1]!),
        avgDbMs: round1(db / list.length),
        avgQueries: round1(queries / list.length),
        /** Phần thời gian truy vấn CSDL trên tổng thời gian (0..1, các truy vấn chạy song song cộng dồn nên có thể vượt tổng, đã chặn ở 1): gần 1 nghĩa là nghẽn ở CSDL. */
        dbShare: sum ? Math.min(1, round1(db / sum)) : 0,
      };
    }).sort((a, b) => b.count * b.avgMs - a.count * a.avgMs);
  }

  window(windowMs: number) {
    const since = Date.now() - windowMs;
    const list = this.requests.filter((r) => r.at >= since);
    const sorted = list.map((r) => r.ms).sort((a, b) => a - b);
    const pct = (p: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))]! : 0);
    return {
      count: list.length,
      err4: list.filter((r) => r.status >= 400 && r.status < 500).length,
      err5: list.filter((r) => r.status >= 500).length,
      avgMs: sorted.length ? round1(sorted.reduce((s, v) => s + v, 0) / sorted.length) : 0,
      p50Ms: round1(pct(50)),
      p95Ms: round1(pct(95)),
      p99Ms: round1(pct(99)),
      maxMs: round1(sorted.length ? sorted[sorted.length - 1]! : 0),
      users: new Set(list.map((r) => r.user).filter(Boolean)).size,
    };
  }

  series(minutes: number): Bucket[] {
    const now = Math.floor(Date.now() / MINUTE) * MINUTE;
    const out: Bucket[] = [];
    for (let at = now - (minutes - 1) * MINUTE; at <= now; at += MINUTE) out.push(this.buckets.get(at) ?? { at, count: 0, err4: 0, err5: 0, sumMs: 0, maxMs: 0, dbMs: 0 });
    return out;
  }

  samplesList(): Sample[] {
    return this.samples;
  }

  slowQueryList(limit: number): QueryRecord[] {
    return [...this.slowQueries].reverse().slice(0, limit);
  }

  /** Nhóm các câu truy vấn chậm theo mẫu câu lệnh (cắt đầu câu) để thấy câu nào lặp lại nhiều. */
  slowQueryGroups() {
    const groups = new Map<string, { sql: string; count: number; totalMs: number; maxMs: number }>();
    for (const q of this.slowQueries) {
      const key = q.sql.slice(0, 160);
      const g = groups.get(key) ?? { sql: key, count: 0, totalMs: 0, maxMs: 0 };
      g.count++;
      g.totalMs = round1(g.totalMs + q.ms);
      g.maxMs = Math.max(g.maxMs, q.ms);
      groups.set(key, g);
    }
    return [...groups.values()].sort((a, b) => b.totalMs - a.totalMs).slice(0, 20);
  }

  reset() {
    this.requests = [];
    this.slowQueries = [];
    this.buckets.clear();
    this.queryCount = 0;
    this.queryMs = 0;
    this.slowQueryCount = 0;
    this.failedQueryCount = 0;
    this.peakInflight = this.inflight;
  }
}
