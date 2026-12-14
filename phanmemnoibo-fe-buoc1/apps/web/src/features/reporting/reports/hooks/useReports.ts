import { useQuery } from '@tanstack/react-query';
import type { ReportId, ReportParams } from '@foodland/shared';
import { reportsApi } from '../api/reportsApi';

export function useReportOptions() {
  // Mở lại trang thì lấy danh sách mới (chứng từ, đơn hàng vừa thêm).
  return useQuery({ queryKey: ['report-options'], queryFn: reportsApi.options, gcTime: 0 });
}

export function useReport(id: ReportId, params: ReportParams) {
  return useQuery({ queryKey: ['report', id, params], queryFn: () => reportsApi.run(id, params), gcTime: 0 });
}
