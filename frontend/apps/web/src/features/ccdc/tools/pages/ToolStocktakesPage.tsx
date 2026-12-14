import { useMemo, useState } from 'react';
import { DeleteOutlined, EditOutlined, EyeOutlined, FileExcelOutlined, FilterOutlined, MessageOutlined, PlusOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import { stocktakeDifference, TOOL_STOCKTAKE_ACTION_LABEL, type ToolStocktake, type ToolStocktakeLine } from '@foodland/shared';
import { DataGrid, DetailGrid, useListGrid } from '@/shared/grid';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { downloadCsv } from '@/shared/lib/download';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import { PeriodFilterBar, Toolbar, useAppApi, type PeriodValue, type ToolbarAction } from '@/shared/ui';
import { ToolStocktakeFlow } from '../components/ToolStocktakeFlow';
import { unitLabel } from '../config/decreaseRows';
import { useDeleteToolStocktake, useToolStocktakes } from '../hooks/useToolStocktakes';

type Row = ToolStocktake & { count: number; difference: number; handledLabel: string; totalLabel?: string };
type DetailRow = ToolStocktakeLine & { unitName: string; difference: number; actionLabel: string };

const GRID_DEFAULT_COL_DEF: ColDef = {};
const DETAIL_COL_DEF: ColDef = { filter: false, floatingFilter: false };
const money = { type: 'rightAligned', valueFormatter: (p: { value?: unknown }) => fmtNumber(p.value as number | null) } as const;

/** `[GIẢ ĐỊNH]` Chưa có ảnh danh sách "Kiểm kê" của MISA; cột lấy từ các trường của phiếu. */
const columns: ColDef<Row>[] = [
  { field: 'voucherDate', headerName: 'Ngày chứng từ', width: 140, cellStyle: { textAlign: 'center' }, valueFormatter: (p) => fmtDate(p.value as string | null) },
  { field: 'voucherNo', headerName: 'Số chứng từ', width: 140, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
  { field: 'countDate', headerName: 'Kiểm kê đến ngày', width: 160, cellStyle: { textAlign: 'center' }, valueFormatter: (p) => fmtDate(p.value as string | null) },
  { field: 'purpose', headerName: 'Mục đích', flex: 1, minWidth: 240 },
  { field: 'count', headerName: 'Số dòng kiểm kê', width: 160, filter: 'agNumberColumnFilter', ...money },
  { field: 'difference', headerName: 'Chênh lệch', width: 130, filter: 'agNumberColumnFilter', ...money },
  { field: 'handledLabel', headerName: 'Xử lý kiến nghị', width: 150 },
];
const detailColumns: ColDef<DetailRow>[] = [
  { field: 'code', headerName: 'Mã CCDC', width: 140 },
  { field: 'name', headerName: 'Tên CCDC', width: 260 },
  { field: 'unitName', headerName: 'Đơn vị sử dụng', width: 220 },
  { field: 'bookQuantity', headerName: 'Trên sổ kế toán', width: 140, ...money },
  { field: 'counted', headerName: 'Kiểm kê', width: 110, ...money },
  { field: 'difference', headerName: 'Chênh lệch', width: 110, ...money },
  { field: 'bad', headerName: 'Số lượng hỏng', width: 130, ...money },
  { field: 'actionLabel', headerName: 'Kiến nghị xử lý', width: 140 },
  { field: 'handledQuantity', headerName: 'Số lượng xử lý', width: 130, ...money },
  { field: 'note', headerName: 'Ghi chú', flex: 1, minWidth: 160 },
];

const initialPeriod = (): PeriodValue => {
  const [from, to] = getPeriodRange('thisYear');
  return { period: 'thisYear', from, to };
};
const toRange = (value: PeriodValue) => ({ from: value.from.format(ISO_DATE), to: value.to.format(ISO_DATE) });

/** Công cụ dụng cụ → Kiểm kê. */
export function ToolStocktakesPage() {
  const { message, modal } = useAppApi();
  const list = useToolStocktakes();
  const remove = useDeleteToolStocktake();
  const { apiRef, selectedId, setSelectedId, stats, visibleIds, gridProps } = useListGrid<Row>();
  const [period, setPeriod] = useState<PeriodValue>(initialPeriod);
  const [applied, setApplied] = useState(() => toRange(initialPeriod()));
  const [flow, setFlow] = useState<{ mode: 'new' } | { mode: 'view' | 'edit'; id: string } | null>(null);

  const rows = useMemo<Row[]>(
    () =>
      (list.data ?? [])
        .filter((s) => s.voucherDate >= applied.from && s.voucherDate <= applied.to)
        .map((s) => ({ ...s, count: s.lines.length, difference: s.lines.reduce((sum, l) => sum + stocktakeDifference(l), 0), handledLabel: s.handled ? 'Đã xử lý' : 'Chưa xử lý' })),
    [list.data, applied],
  );
  const selected = rows.find((r) => r.id === selectedId);
  const totalRow = useMemo(() => [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}` } as Row], [stats.count]);
  const detail: DetailRow[] = (selected?.lines ?? []).map((l) => ({ ...l, unitName: unitLabel(l.departmentName), difference: stocktakeDifference(l), actionLabel: TOOL_STOCKTAKE_ACTION_LABEL[l.action] }));

  const openCreate = () => setFlow({ mode: 'new' });
  useHotkey('f9', openCreate, flow === null);

  const handleDelete = () => {
    if (!selected) return;
    modal.confirm({
      title: 'Xóa phiếu kiểm kê',
      content: `Xóa ${selected.voucherNo}?`,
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
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất file CSV (mở được bằng Excel)', onClick: () => apiRef.current && downloadCsv('kiem-ke-ccdc', apiRef.current.getDataAsCsv({ skipPinnedBottom: true }) ?? '') },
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
      <div className="page-detail-tab">Công cụ dụng cụ</div>
      <div className="page-detail">
        <DetailGrid<DetailRow> rows={detail} columns={detailColumns} labelField="code" sumFields={['bookQuantity', 'counted', 'difference', 'bad', 'handledQuantity']} defaultColDef={DETAIL_COL_DEF} getRowId={(row) => row.id} />
      </div>
      {flow && <ToolStocktakeFlow key={flow.mode === 'new' ? 'new' : flow.id} initial={flow} ids={visibleIds()} onClose={() => setFlow(null)} />}
    </div>
  );
}
