import type { AuditEntry, AuditQuery } from '@foodland/shared';
import { auditDb } from '@/mocks/auditDb';
import { http, query, USE_BACKEND } from '@/shared/api/http';

const real: typeof auditDb = {
  list: ({ from, to }: AuditQuery) => http.get<AuditEntry[]>(`/audit-log${query({ from, to })}`),
};

/** Chọn dữ liệu giả hay backend thật theo VITE_USE_BACKEND. */
export const auditLogApi = USE_BACKEND ? real : auditDb;
