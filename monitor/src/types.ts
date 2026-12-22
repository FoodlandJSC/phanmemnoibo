/** Kiểu dữ liệu của công cụ giám sát. */

export interface MonitorWindow {
  count: number;
  err4: number;
  err5: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  users: number;
}

export interface MonitorBucket {
  at: number;
  count: number;
  err4: number;
  err5: number;
  sumMs: number;
  maxMs: number;
  dbMs: number;
}

export interface MonitorSample {
  at: number;
  rssMb: number;
  heapMb: number;
  cpuPct: number;
  loopMeanMs: number;
  loopP99Ms: number;
  loopMaxMs: number;
}

export interface MonitorOverview {
  now: number;
  node: string;
  env: string;
  pid: number;
  startedAt: number;
  uptimeSec: number;
  memory: { rssMb: number; heapMb: number };
  inflight: number;
  peakInflight: number;
  thresholds: { slowRequestMs: number; slowQueryMs: number };
  window: MonitorWindow;
  last1m: MonitorWindow;
  db: {
    pingMs: number;
    pool: { total: number; idle: number; waiting: number; max: number } | null;
    queries: number;
    avgQueryMs: number;
    slowQueries: number;
    failedQueries: number;
  };
  series: MonitorBucket[];
  samples: MonitorSample[];
}

export interface MonitorRequest {
  id: number;
  at: number;
  method: string;
  route: string;
  status: number;
  ms: number;
  dbMs: number;
  queries: number;
  user: string | null;
  ip: string;
  error?: string;
  detail?: string;
}

export interface MonitorClient {
  id: string;
  userId: string;
  user: string;
  role: string;
  computer: string;
  os: string;
  ip: string;
  firstAt: number;
  lastAt: number;
  count: number;
  writes: number;
  err4: number;
  err5: number;
  slow: number;
  avgMs: number;
  p95Ms: number;
  running: { method: string; route: string; since: number }[];
  recent: { id: number; at: number; method: string; route: string; status: number; ms: number; error?: string }[];
}

export interface StaffMember {
  key: string;
  title: string;
  email: string;
  computer: string;
  state: 'off' | 'working' | 'waiting' | 'lunch' | 'offline' | 'done';
  task: string;
  taskSince: number;
  counters: Record<string, number>;
  actions: { at: number; text: string; ok: boolean }[];
}

export interface StaffProblem {
  who: string;
  kind: 'error' | 'check' | 'slow' | 'duplicate' | 'offline' | 'tool';
  text: string;
  count: number;
  firstAt: number;
  lastAt: number;
}

export interface StaffStatus {
  running: boolean;
  startedAt?: number;
  endsAt?: number;
  speed?: number;
  target?: string;
  staff: StaffMember[];
  problems: StaffProblem[];
  checks: { passed: number; failed: number };
}

export interface MonitorRoute {
  method: string;
  route: string;
  count: number;
  err4: number;
  err5: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
  avgDbMs: number;
  avgQueries: number;
  dbShare: number;
}

export interface MonitorSlowQueries {
  threshold: number;
  groups: { sql: string; count: number; totalMs: number; maxMs: number }[];
  recent: { at: number; ms: number; sql: string; route: string | null; failed?: boolean }[];
}

export interface MonitorDatabase {
  name: string;
  sizeBytes: number;
  commits: number;
  rollbacks: number;
  deadlocks: number;
  cacheHitPct: number | null;
  tempBytes: number;
  maxConnections: number;
  connections: { state: string; count: number }[];
  waitingLocks: number;
  running: { pid: number; state: string; seconds: number; wait: string | null; query: string }[];
  tables: { name: string; rows: number; bytes: number; seqScans: number; indexScans: number }[];
}

export type MonitorCheckStatus = 'ok' | 'warn' | 'fail' | 'info';

export interface MonitorCheck {
  id: string;
  group: string;
  title: string;
  question: string;
  status: MonitorCheckStatus;
  summary: string;
  count: number;
  sample: Record<string, string | number>[];
  ms: number;
}

export interface MonitorRobotRun {
  id: number;
  kind: 'smoke' | 'flow' | 'load';
  target: string;
  startedAt: string;
  durationMs: number;
  passed: number;
  failed: number;
  steps: { name: string; ok: boolean; ms: number; detail?: string }[];
  summary: Record<string, string | number>;
}
