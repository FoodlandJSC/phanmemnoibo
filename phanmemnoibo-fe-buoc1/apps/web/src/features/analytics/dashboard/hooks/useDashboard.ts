import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { DashboardParams } from '@foodland/shared';
import { dashboardApi } from '../api/dashboardApi';

export const useDashboard = (params: DashboardParams) =>
  useQuery({
    queryKey: ['dashboard', params],
    queryFn: () => dashboardApi.get(params),
    placeholderData: keepPreviousData,
    // Số liệu lấy từ nhiều chức năng khác nên mở lại trang là tính lại.
    staleTime: 0,
  });
