import { useMemo, useState } from 'react';
import { FileExcelOutlined, FilterOutlined, ReloadOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import { ARRIVAL_STATUS_LABELS, type Arrival } from '@foodland/shared';
import { DataGrid, useListGrid } from '@/shared/grid';
import { ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import {
  FilterCards,
  PeriodFilterBar,
  Toolbar,
  type FilterCard,
  type PeriodValue,
  type ToolbarAction,
} from '@/shared/ui';
import { arrivalColumns, type ArrivalRow } from '../config/columns';
import { useArrivals } from '../hooks/useArrivals';
import { exportGrid } from '@/shared/grid/exportGrid';

type Filter = 'waiting' | 'partial' | 'overdue' | 'done';

const DEFAULT_COL_DEF: ColDef = {};
const matches = (row: Arrival, filter: Filter) =>
  filter === 'overdue' ? row.overdue : row.status === filter;

const initialPeriod = (): PeriodValue => {
  const [from, to] = getPeriodRange('monthToDate');
  return { period: 'monthToDate', from, to };
};

/** Giao nhận → Hàng về: đã đặt gì, dự kiến ngày nào về, về chưa. Ghi nhận tự động từ chứng từ mua. */
export function ArrivalsPage() {
  const list = useArrivals();
  const [period, setPeriod] = useState(initialPeriod);
  const [applied, setApplied] = useState(period);
  const [filter, setFilter] = useState<Filter | null>(null);
  const { apiRef, stats, gridProps } = useListGrid<ArrivalRow>();

  // Dòng chưa về đủ luôn hiện dù đặt từ lâu; kỳ chỉ lọc dòng đã về đủ.
  const inScope = useMemo(() => {
    const from = applied.from.format(ISO_DATE);
    const to = applied.to.format(ISO_DATE);
    return (list.data ?? []).filter(
      (r) => r.status !== 'done' || ((r.arrivedDate ?? '') >= from && (r.arrivedDate ?? '') <= to),
    );
  }, [list.data, applied]);
  const rows = useMemo<ArrivalRow[]>(
    () => (filter ? inScope.filter((r) => matches(r, filter)) : inScope),
    [inScope, filter],
  );

  const card = (key: Filter, label: string, tone?: 'danger' | 'warn'): FilterCard<Filter> => ({
    key,
    label,
    count: inScope.filter((r) => matches(r, key)).length,
    ...(tone ? { tone } : {}),
  });
  const cards = [
    card('waiting', ARRIVAL_STATUS_LABELS.waiting),
    card('partial', ARRIVAL_STATUS_LABELS.partial, 'warn'),
    card('overdue', 'Quá hẹn', 'danger'),
    card('done', ARRIVAL_STATUS_LABELS.done),
  ];

  const totalRow = useMemo(
    () => [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}` } as ArrivalRow],
    [stats.count],
  );

  const actions: ToolbarAction[] = [
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, onClick: () => void list.refetch() },
    {
      key: 'export',
      label: 'Xuất excel',
      icon: <FileExcelOutlined />,
      title: 'Xuất bảng đang hiện ra file Excel',
      onClick: () => apiRef.current && exportGrid(apiRef.current, 'hang-ve', 'Danh sách hàng về'),
    },
    {
      key: 'clear-filter',
      label: 'Bỏ lọc cột',
      icon: <FilterOutlined />,
      onClick: () => apiRef.current?.setFilterModel(null),
    },
  ];

  return (
    <div className="page">
      <h1 className="page-title">Hàng về</h1>
      <Toolbar actions={actions} />
      <FilterCards cards={cards} value={filter} onChange={setFilter} />
      <PeriodFilterBar
        value={period}
        onChange={setPeriod}
        onFetch={() => {
          setApplied(period);
          void list.refetch();
        }}
        loading={list.isFetching}
      >
        <span className="filter-note">Kỳ chỉ lọc hàng đã về đủ; hàng chưa về luôn hiện.</span>
      </PeriodFilterBar>
      <div className="page-grid">
        <DataGrid<ArrivalRow>
          {...gridProps}
          rowData={rows}
          columnDefs={arrivalColumns}
          defaultColDef={DEFAULT_COL_DEF}
          pinnedBottomRowData={totalRow}
          loading={list.isLoading}
        />
      </div>
    </div>
  );
}
