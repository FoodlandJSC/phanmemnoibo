import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { COMPARE_LABELS, comparisonRange, type CompareMode, type FunctionKey } from '@foodland/shared';
import { useAnalyticsFilters, useCanSeeProfit } from '@/features/analytics/sales-stats';
import { usePermissions } from '@/shared/auth/access';
import { fmtDate } from '@/shared/lib/format';
import { PeriodFilterBar, Select } from '@/shared/ui';
import { buildCtx } from '../lib/common';
import { CashTab } from '../tabs/CashTab';
import { CustomersTab } from '../tabs/CustomersTab';
import { DebtTab } from '../tabs/DebtTab';
import { ResultsTab } from '../tabs/ResultsTab';
import { StockTab } from '../tabs/StockTab';

type TabKey = 'results' | 'cash' | 'debt' | 'stock' | 'customers';

/** Mỗi tab chỉ hiện khi người dùng xem được ít nhất một trong các chức năng nó cần. */
const TABS: { key: TabKey; label: string; needs: FunctionKey[] }[] = [
  { key: 'results', label: 'Doanh thu và lợi nhuận', needs: ['salesAnalytics'] },
  { key: 'cash', label: 'Dòng tiền', needs: ['cash', 'bank'] },
  { key: 'debt', label: 'Công nợ', needs: ['receivables', 'payables'] },
  { key: 'stock', label: 'Hàng hóa và tồn kho', needs: ['stock'] },
  { key: 'customers', label: 'Khách hàng và thị trường', needs: ['salesAnalytics'] },
];
const COMPARE_OPTIONS = (Object.keys(COMPARE_LABELS) as CompareMode[]).map((key) => ({ value: key, label: COMPARE_LABELS[key] }));

/** Bàn làm việc → Phân tích tài chính: biểu đồ thay cho bảng số, có so sánh kỳ trước hoặc cùng kỳ năm trước. */
export default function FinanceAnalysisPage() {
  const queryClient = useQueryClient();
  const { levelOf } = usePermissions();
  const canProfit = useCanSeeProfit();
  const { period, setPeriod, params, filters, setFilters } = useAnalyticsFilters('thisQuarter');
  const can = useMemo(() => (fn: FunctionKey) => levelOf(fn) !== 'none', [levelOf]);
  const tabs = useMemo(() => TABS.filter((t) => t.needs.some(can)), [can]);
  const [picked, setPicked] = useState<TabKey>('results');
  const tab = tabs.find((t) => t.key === picked) ?? tabs[0];
  const ctx = useMemo(() => buildCtx(params, can, canProfit), [params, can, canProfit]);
  const [compareFrom, compareTo] = comparisonRange(params.from, params.to, params.compare);

  const fetch = () => {
    for (const key of ['sales-analytics', 'dashboard', 'stock']) void queryClient.invalidateQueries({ queryKey: [key] });
  };

  return (
    <div className="page">
      <PeriodFilterBar value={period} onChange={setPeriod} onFetch={fetch}>
        <span className="filter-pair">
          <label>So sánh với</label>
          <Select size="small" style={{ width: 150 }} value={filters.compare} options={COMPARE_OPTIONS} onChange={(v: CompareMode) => setFilters({ ...filters, compare: v })} />
          <span className="analytics-compare-range" title="Kỳ dùng để tính tăng giảm">
            {fmtDate(compareFrom)} - {fmtDate(compareTo)}
          </span>
        </span>
      </PeriodFilterBar>
      <div className="dash fa-page">
      {tab ? (
        <>
          <div className="fa-tabs" role="tablist">
            {tabs.map((t) => (
              <button key={t.key} type="button" role="tab" aria-selected={t.key === tab.key} className={t.key === tab.key ? 'on' : ''} onClick={() => setPicked(t.key)}>
                {t.label}
              </button>
            ))}
          </div>
          {tab.key === 'results' && <ResultsTab ctx={ctx} />}
          {tab.key === 'cash' && <CashTab ctx={ctx} />}
          {tab.key === 'debt' && <DebtTab ctx={ctx} />}
          {tab.key === 'stock' && <StockTab ctx={ctx} />}
          {tab.key === 'customers' && <CustomersTab ctx={ctx} />}
        </>
      ) : (
        <div className="fa-loading">Tài khoản này chưa được xem số liệu nào để phân tích.</div>
      )}
      </div>
    </div>
  );
}
