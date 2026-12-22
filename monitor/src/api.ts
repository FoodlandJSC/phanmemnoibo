import type { MonitorCheck, MonitorClient, MonitorDatabase, MonitorOverview, MonitorRequest, MonitorRobotRun, MonitorRoute, MonitorSlowQueries, StaffStatus } from './types';

/** Mọi số liệu lấy từ máy chủ của công cụ (`server/server.mjs`), không gọi thẳng phần mềm. */
async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/data/${path}`, init);
  const body = await res.json().catch(() => undefined);
  if (!res.ok) throw new Error(body?.message ?? `Lỗi ${res.status}`);
  return body as T;
}

const post = <T>(path: string, body: unknown = {}) => call<T>(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export const monitorApi = {
  clients: (window: string) => call<MonitorClient[]>(`clients?window=${window}`),
  staff: () => call<StaffStatus>('staff'),
  startShift: (options: { hours: number; speed: number }) => post<StaffStatus>('staff/start', options),
  stopShift: () => post<StaffStatus>('staff/stop'),
  config: () => call<{ target: string }>('config'),
  overview: (window: string) => call<MonitorOverview>(`overview?window=${window}`),
  requests: (filter: string) => call<MonitorRequest[]>(`requests?limit=300${filter}`),
  routes: (window: string) => call<MonitorRoute[]>(`routes?window=${window}`),
  slowQueries: () => call<MonitorSlowQueries>('slow-queries'),
  database: () => call<MonitorDatabase>('db'),
  checks: () => call<MonitorCheck[]>('checks'),
  robotRuns: () => call<MonitorRobotRun[]>('robot-runs'),
  reset: () => call<{ ok: boolean }>('reset', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }),
};
