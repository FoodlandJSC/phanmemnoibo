import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { CompareMode, SalesAnalyticsParams } from '@foodland/shared';
import { ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange, type PeriodKey } from '@/shared/lib/period';
import type { PeriodValue } from '@/shared/ui';

export interface AnalyticsFilters {
  region: string | undefined;
  groupCode: string | undefined;
  categoryCode: string | undefined;
  /** Kỳ dùng để so sánh với kỳ đang xem. */
  compare: CompareMode;
}

const initialPeriod = (key: PeriodKey): PeriodValue => {
  const [from, to] = getPeriodRange(key);
  return { period: key, from, to };
};

/**
 * Bộ lọc dùng chung của các trang thống kê. Mọi lựa chọn áp dụng ngay (để kỳ so sánh hiện trên thanh lọc luôn đúng
 * với kỳ đang chọn); "Lấy dữ liệu" tính lại số liệu.
 */
export function useAnalyticsFilters(startPeriod: PeriodKey = 'thisQuarter') {
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState(() => initialPeriod(startPeriod));
  const [applied, setApplied] = useState(period);
  // Đang sửa dở khiến ngày "Từ" sau ngày "Đến" thì giữ số liệu của kỳ trước đó.
  const changePeriod = (next: PeriodValue) => {
    setPeriod(next);
    if (!next.from.isAfter(next.to)) setApplied(next);
  };
  const [filters, setFilters] = useState<AnalyticsFilters>({ region: undefined, groupCode: undefined, categoryCode: undefined, compare: 'previous' });

  const params = useMemo<SalesAnalyticsParams>(
    () => ({
      from: applied.from.format(ISO_DATE),
      to: applied.to.format(ISO_DATE),
      compare: filters.compare,
      ...(filters.region ? { region: filters.region } : {}),
      ...(filters.groupCode ? { groupCode: filters.groupCode } : {}),
      ...(filters.categoryCode ? { categoryCode: filters.categoryCode } : {}),
    }),
    [applied, filters],
  );

  const fetch = () => void queryClient.invalidateQueries({ queryKey: ['sales-analytics'] });

  return { period, setPeriod: changePeriod, fetch, params, filters, setFilters };
}
