import { useMemo } from 'react';
import { buildGroupTree, COMPARE_LABELS, comparisonRange, flattenGroupTree, REGIONS, type CompareMode, type SalesAnalyticsParams } from '@foodland/shared';
import { useItemCategories } from '@/features/catalog/item-categories';
import { usePartnerGroups } from '@/features/catalog/partner-groups';
import { fmtDate } from '@/shared/lib/format';
import { PeriodFilterBar, Select, type PeriodValue } from '@/shared/ui';
import type { AnalyticsFilters } from '../hooks/useAnalyticsFilters';

interface AnalyticsFilterBarProps {
  period: PeriodValue;
  onPeriodChange: (next: PeriodValue) => void;
  onFetch: () => void;
  loading?: boolean;
  filters: AnalyticsFilters;
  onFiltersChange: (next: AnalyticsFilters) => void;
  /** Kỳ đã lấy dữ liệu: để hiện rõ kỳ so sánh là những ngày nào. */
  params: SalesAnalyticsParams;
}

const COMPARE_OPTIONS = (Object.keys(COMPARE_LABELS) as CompareMode[]).map((key) => ({ value: key, label: COMPARE_LABELS[key] }));
const REGION_OPTIONS = [...REGIONS, 'Chưa nhập vùng'].map((r) => ({ value: r, label: r }));

/** Thanh lọc: kỳ, vùng miền, kênh khách hàng (nhóm KH), nhóm hàng. */
export function AnalyticsFilterBar({ period, onPeriodChange, onFetch, loading, filters, onFiltersChange, params }: AnalyticsFilterBarProps) {
  const groups = usePartnerGroups();
  const categories = useItemCategories();
  const groupOptions = useMemo(
    () => flattenGroupTree(buildGroupTree(groups.data ?? [])).map((g) => ({ value: g.code, label: g.name })),
    [groups.data],
  );
  const categoryOptions = useMemo(
    () => flattenGroupTree(buildGroupTree(categories.data ?? [])).map((c) => ({ value: c.code, label: c.name })),
    [categories.data],
  );
  const [compareFrom, compareTo] = comparisonRange(params.from, params.to, params.compare);
  const set = (patch: Partial<AnalyticsFilters>) => onFiltersChange({ ...filters, ...patch });

  return (
    <PeriodFilterBar value={period} onChange={onPeriodChange} onFetch={onFetch} loading={loading}>
      <span className="filter-pair">
        <label>So sánh với</label>
        <Select size="small" style={{ width: 150 }} value={filters.compare} options={COMPARE_OPTIONS} onChange={(v: CompareMode) => set({ compare: v })} />
        <span className="analytics-compare-range" title="Kỳ dùng để tính tăng giảm">
          {fmtDate(compareFrom)} - {fmtDate(compareTo)}
        </span>
      </span>
      <span className="filter-pair">
        <label>Vùng miền</label>
        <Select size="small" allowClear placeholder="Tất cả" style={{ width: 120 }} value={filters.region} options={REGION_OPTIONS} onChange={(v: string | undefined) => set({ region: v })} />
      </span>
      <span className="filter-pair">
        <label>Kênh khách hàng</label>
        <Select size="small" allowClear showSearch optionFilterProp="label" placeholder="Tất cả" style={{ width: 160 }} value={filters.groupCode} options={groupOptions} onChange={(v: string | undefined) => set({ groupCode: v })} />
      </span>
      <span className="filter-pair">
        <label>Nhóm hàng</label>
        <Select size="small" allowClear showSearch optionFilterProp="label" placeholder="Tất cả" style={{ width: 160 }} value={filters.categoryCode} options={categoryOptions} onChange={(v: string | undefined) => set({ categoryCode: v })} />
      </span>
    </PeriodFilterBar>
  );
}
