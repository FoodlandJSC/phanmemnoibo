import type { AuditEntry, AuditQuery } from '@foodland/shared';
import { http, query } from '@/shared/api/http';

export const auditLogApi = {
  list: ({ from, to }: AuditQuery) => http.get<AuditEntry[]>(`/audit-log${query({ from, to })}`),
};
