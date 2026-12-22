import { useQuery } from '@tanstack/react-query';
import type { BreakdownBy, ISODate, SalesAnalyticsParams } from '@foodland/shared';
import { salesStatsApi } from '../api/salesStatsApi';

/** Số liệu đổi khi lập chứng từ bán nên luôn lấy lại khi vào trang. */
const FRESH = { staleTime: 0, refetchOnMount: 'always' } as const;

export const useSalesOverview = (params: SalesAnalyticsParams) =>
  useQuery({ queryKey: ['sales-analytics', 'overview', params], queryFn: () => salesStatsApi.overview(params), ...FRESH });

export const useItemStats = (params: SalesAnalyticsParams, options: { enabled?: boolean } = {}) =>
  useQuery({ queryKey: ['sales-analytics', 'items', params], queryFn: () => salesStatsApi.items(params), enabled: options.enabled ?? true, ...FRESH });

export const useCustomerStats = (params: SalesAnalyticsParams, options: { enabled?: boolean } = {}) =>
  useQuery({ queryKey: ['sales-analytics', 'customers', params], queryFn: () => salesStatsApi.customers(params), enabled: options.enabled ?? true, ...FRESH });

export const useBreakdown = (params: SalesAnalyticsParams, by: BreakdownBy) =>
  useQuery({ queryKey: ['sales-analytics', 'breakdown', by, params], queryFn: () => salesStatsApi.breakdown(params, by), ...FRESH });

export const useSalesMatrix = (params: SalesAnalyticsParams, by: BreakdownBy) =>
  useQuery({ queryKey: ['sales-analytics', 'matrix', by, params], queryFn: () => salesStatsApi.matrix(params, by), ...FRESH });

export const useStaffStats = (params: SalesAnalyticsParams) =>
  useQuery({ queryKey: ['sales-analytics', 'staff', params], queryFn: () => salesStatsApi.staff(params), ...FRESH });

/** Khách, mặt hàng, đơn của một bộ lọc (một vùng, một kênh, một mặt hàng, một nhân viên...). */
export const useSalesDetail = (params: SalesAnalyticsParams, options: { includeAssigned?: boolean; enabled?: boolean } = {}) =>
  useQuery({
    queryKey: ['sales-analytics', 'detail', options.includeAssigned ?? false, params],
    queryFn: () => salesStatsApi.detail(params, options.includeAssigned ?? false),
    enabled: options.enabled ?? true,
    ...FRESH,
  });

export const useOrderLines = (voucherId: string | null) =>
  useQuery({
    queryKey: ['sales-analytics', 'order-lines', voucherId],
    queryFn: () => salesStatsApi.orderLines(voucherId as string),
    enabled: voucherId !== null,
    ...FRESH,
  });

export const useCustomerHistory = (customerId: string | null, from: ISODate, to: ISODate) =>
  useQuery({
    queryKey: ['sales-analytics', 'history', customerId, from, to],
    queryFn: () => salesStatsApi.customerHistory(customerId as string, from, to),
    enabled: customerId !== null,
    ...FRESH,
  });
