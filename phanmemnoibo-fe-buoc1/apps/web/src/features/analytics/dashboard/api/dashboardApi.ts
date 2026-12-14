import type { DashboardParams } from '@foodland/shared';
import { dashboardDb } from '@/mocks/dashboardDb';

/** Khi có backend chỉ thay thân hàm. Backend phải bỏ các số người dùng không có quyền xem. */
export const dashboardApi = {
  get: (params: DashboardParams) => dashboardDb.get(params),
};
