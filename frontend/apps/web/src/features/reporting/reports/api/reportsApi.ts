import type { ReportId, ReportOptions, ReportParams, ReportResult } from '@foodland/shared';
import { http } from '@/shared/api/http';

export type { ReportOptions };

export const reportsApi = {
  run: (id: ReportId, params: ReportParams) => http.post<ReportResult>('/reports/run', { id, params }),
  options: () => http.get<ReportOptions>('/reports/options'),
};
