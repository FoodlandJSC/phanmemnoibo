import type { Dashboard, DashboardParams } from '@foodland/shared';
import { http } from '@/shared/api/http';

/** Backend bỏ các số người dùng không có quyền xem. */
export const dashboardApi = {
  get: (params: DashboardParams) => http.post<Dashboard>('/dashboard', params),
};
