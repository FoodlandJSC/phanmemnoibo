import { useMemo, useState } from 'react';
import { DeleteOutlined, EditOutlined, EyeOutlined, FileExcelOutlined, FilterOutlined, MessageOutlined, PlusOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import { costItemTotal, type CostAllocationItem, type CostAllocationVoucher } from '@foodland/shared';
import { DataGrid, DetailGrid, useListGrid } from '@/shared/grid';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { downloadCsv } from '@/shared/lib/download';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import { PeriodFilterBar, Toolbar, useAppApi, type PeriodValue, type ToolbarAction } from '@/shared/ui';
import { CostAllocationFlow } from '../components/CostAllocationFlow';
import { useCostAllocations, useDeleteCostAllocation } from '../hooks/useCostAllocations';

type Row = CostAllocationVoucher & { total: number; totalLabel?: string };
type DetailRow = CostAllocationItem & { total: number; totalLabel?: string };

const GRID_DEFAULT_COL_DEF: ColDef = {};
const DETAIL_COL_DEF: ColDef = { filter: false, floatingFilter: false };
const money = { type: 'rightAligned', valueFormatter: (p: { value?: unknown }) => fmtNumber(p.value as number | null) } as const;
const date = { cellStyle: { textAlign: 'center' }, valueFormatter: (p: { value?: unknown }) => fmtDate(p.value as string | null) } as const;

/** `[GIẢ ĐỊNH]` Chưa có ảnh danh sách "Phân bổ chi phí" của MISA. */
const columns: ColDef<Row>[] = [
  { field: 'postingDate', headerName: 'Ngày hạch toán', width: 140, ...date },
  { field: 'voucherDate', headerName: 'Ngày chứng từ', width: 140, ...date },
  { field: 'voucherNo', headerName: 'Số chứng từ', width: 140, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
  { field: 'description', headerName: 'Diễn giải', flex: 1, minWidth: 320 },
  { field: 'total', headerName: 'Tổng số tiền', width: 160, filter: 'agNumberColumnFilter', ...money },
];
const detailColumns: ColDef<DetailRow>[] = [
  { field: 'code', headerName: 'Mã CCDC', width: 140, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
  { field: 'name', headerName: 'Tên CCDC', width: 300 },
  { field: 'typeName', headerName: 'Loại CCDC', width: 220 },
  { field: 'total', headerName: 'Số tiền phân bổ', flex: 1, minWidth: 180, ...money },
];

const initialPeriod = (): PeriodValue => {
  const [from, to] = getPeriodRange('thisYear');
  return { period: 'thisYear', from, to };
};
const toRange = (value: PeriodValue) => ({ from: value.from.format(ISO_DATE), to: value.to.format(ISO_DATE) });
const totalOf = (row: Row) => row.total;

/** Công cụ dụng cụ → Phân bổ chi phí. */
export function CostAllocationsPage() {
  const { message, modal } = useAppApi();
  const list = useCostAllocations();
  const remove = useDeleteCostAllocation();
  const { apiRef, selectedId, setSelectedId, stats, visibleIds, gridProps } = useListGrid<Row>(totalOf);
  const [period, setPeriod] = useState<PeriodValue>(initialPeriod);
  const [applied, setApplied] = useState(() => toRange(initialPeriod()));
  const [flow, setFlow] = useState<{ mode: 'new' } | { mode: 'view' | 'edit'; id: string } | null>(null);

  const rows = useMemo<Row[]>(
    () =>
      (list.data ?? [])
        .filter((v) => v.postingDate >= applied.from && v.postingDate <= applied.to)
        .map((v) => ({ ...v, total: v.items.reduce((s, i) => s + costItemTotal(i), 0) })),
    [list.data, applied],
  );
  const selected = rows.find((r) => r.id === selectedId);
  const totalRow = useMemo(() => [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}`, total: stats.sum } as Row], [stats]);
  const detail: DetailRow[] = (selected?.items ?? []).map((i) => ({ ...i, total: costItemTotal(i) }));

  const openCreate = () => setFlow({ mode: 'new' });
  useHotkey('f9', openCreate, flow === null);

  const handleDelete = () => {
    if (!selected) return;
    modal.confirm({
      title: 'Xóa chứng từ phân bổ',
      content: `Xóa ${selected.voucherNo}? Giá trị đã phân bổ của các CCDC sẽ trở lại.`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(selected.id);
          setSelectedId(null);
          message.success('Đã xóa.');
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không xóa được.');
        }
      },
    });
  };

  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');
  const none = !selected;
  const actions: ToolbarAction[] = [
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, title: 'Thêm (F9)', onClick: openCreate },
    { key: 'view', label: 'Chi tiết', icon: <EyeOutlined />, disabled: none, onClick: () => selected && setFlow({ mode: 'view', id: selected.id }) },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: none, onClick: () => selected && setFlow({ mode: 'edit', id: selected.id }) },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, danger: true, disabled: none, onClick: handleDelete },
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất file CSV (mở được bằng Excel)', onClick: () => apiRef.current && downloadCsv('phan-bo-chi-phi', apiRef.current.getDataAsCsv({ skipPinnedBottom: true }) ?? '') },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
    { key: 'feedback', label: 'Góp ý', icon: <MessageOutlined />, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
  ];

  return (
    <div className="page">
      <Toolbar actions={actions} />
      <PeriodFilterBar value={period} onChange={setPeriod} loading={list.isFetching} onFetch={() => { setApplied(toRange(period)); void list.refetch(); }} />
      <div className="page-grid">
        <DataGrid<Row>
          {...gridProps}
          rowData={rows}
          columnDefs={columns}
          defaultColDef={GRID_DEFAULT_COL_DEF}
          pinnedBottomRowData={totalRow}
          loading={list.isFetching}
          onRowDoubleClicked={(event) => event.data && !event.node.rowPinned && setFlow({ mode: 'view', id: event.data.id })}
        />
      </div>
      <div className="page-detail-tab">Chi tiết</div>
      <div className="page-detail">
        <DetailGrid<DetailRow> rows={detail} columns={detailColumns} labelField="code" sumFields={['total']} defaultColDef={DETAIL_COL_DEF} getRowId={(row) => row.toolId} />
      </div>
      {flow && <CostAllocationFlow initial={flow} ids={visibleIds()} onNavigate={setSelectedId} onClose={() => setFlow(null)} />}
    </div>
  );
}
