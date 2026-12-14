import { useMemo, useState } from 'react';
import { DeleteOutlined, EditOutlined, EyeOutlined, FileExcelOutlined, FilterOutlined, MessageOutlined, PlusOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import { decreaseVoucherValue, TOOL_DECREASE_REASON_LABEL, type ToolDecreaseLine, type ToolDecreaseVoucher } from '@foodland/shared';
import { DataGrid, DetailGrid, useListGrid } from '@/shared/grid';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { downloadCsv } from '@/shared/lib/download';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import { PeriodFilterBar, Toolbar, useAppApi, type PeriodValue, type ToolbarAction } from '@/shared/ui';
import { ToolDecreaseFormModal } from '../components/ToolDecreaseFormModal';
import { unitLabel } from '../config/decreaseRows';
import { useDeleteToolDecrease, useToolDecreases } from '../hooks/useToolDecreases';

type Row = ToolDecreaseVoucher & { reasonLabel: string; quantity: number; total: number; totalLabel?: string };
type DetailRow = ToolDecreaseLine & { unitName: string };

const GRID_DEFAULT_COL_DEF: ColDef = {};
const DETAIL_COL_DEF: ColDef = { filter: false, floatingFilter: false };
const money = { type: 'rightAligned', valueFormatter: (p: { value?: unknown }) => fmtNumber(p.value as number | null) } as const;

/** `[GIẢ ĐỊNH]` Chưa có ảnh danh sách "Ghi giảm" của MISA; cột lấy từ các trường của chứng từ. */
const columns: ColDef<Row>[] = [
  { field: 'voucherDate', headerName: 'Ngày chứng từ', width: 140, cellStyle: { textAlign: 'center' }, valueFormatter: (p) => fmtDate(p.value as string | null) },
  { field: 'voucherNo', headerName: 'Số chứng từ', width: 140, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
  { field: 'reasonLabel', headerName: 'Lý do ghi giảm', width: 240 },
  { field: 'referenceNote', headerName: 'Tham chiếu', flex: 1, minWidth: 200 },
  { field: 'quantity', headerName: 'Số lượng ghi giảm', width: 160, filter: 'agNumberColumnFilter', ...money },
  { field: 'total', headerName: 'Giá trị còn lại', width: 160, filter: 'agNumberColumnFilter', ...money },
];
const detailColumns: ColDef<DetailRow>[] = [
  { field: 'code', headerName: 'Mã CCDC', width: 140 },
  { field: 'name', headerName: 'Tên CCDC', width: 280 },
  { field: 'unitName', headerName: 'Đơn vị sử dụng', width: 240 },
  { field: 'quantityInUse', headerName: 'Số lượng đang dùng', width: 160, ...money },
  { field: 'quantity', headerName: 'Số lượng ghi giảm', width: 160, ...money },
  { field: 'remainingValue', headerName: 'Giá trị còn lại của CCDC ghi giảm', flex: 1, minWidth: 240, ...money },
];

const initialPeriod = (): PeriodValue => {
  const [from, to] = getPeriodRange('thisYear');
  return { period: 'thisYear', from, to };
};
const toRange = (value: PeriodValue) => ({ from: value.from.format(ISO_DATE), to: value.to.format(ISO_DATE) });
const totalOf = (row: Row) => row.total;

/** Công cụ dụng cụ → Ghi giảm. */
export function ToolDecreasesPage() {
  const { message, modal } = useAppApi();
  const list = useToolDecreases();
  const remove = useDeleteToolDecrease();
  const { apiRef, selectedId, setSelectedId, stats, visibleIds, gridProps } = useListGrid<Row>(totalOf);
  const [period, setPeriod] = useState<PeriodValue>(initialPeriod);
  const [applied, setApplied] = useState(() => toRange(initialPeriod()));
  const [flow, setFlow] = useState<{ mode: 'create' } | { mode: 'view' | 'edit'; id: string } | null>(null);

  const rows = useMemo<Row[]>(
    () =>
      (list.data ?? [])
        .filter((v) => v.voucherDate >= applied.from && v.voucherDate <= applied.to)
        .map((v) => ({ ...v, reasonLabel: TOOL_DECREASE_REASON_LABEL[v.reason], quantity: v.lines.reduce((s, l) => s + l.quantity, 0), total: decreaseVoucherValue(v) })),
    [list.data, applied],
  );
  const selected = rows.find((r) => r.id === selectedId);
  const totalRow = useMemo(() => [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}`, quantity: rows.reduce((s, r) => s + r.quantity, 0), total: stats.sum } as Row], [stats, rows]);
  const detail: DetailRow[] = (selected?.lines ?? []).map((l) => ({ ...l, unitName: unitLabel(l.departmentName) }));

  const openCreate = () => setFlow({ mode: 'create' });
  useHotkey('f9', openCreate, flow === null);

  const handleDelete = () => {
    if (!selected) return;
    modal.confirm({
      title: 'Xóa chứng từ ghi giảm',
      content: `Xóa ${selected.voucherNo}? Số lượng và giá trị của các CCDC sẽ trở lại.`,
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
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất file CSV (mở được bằng Excel)', onClick: () => apiRef.current && downloadCsv('ghi-giam-ccdc', apiRef.current.getDataAsCsv({ skipPinnedBottom: true }) ?? '') },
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
        <DetailGrid<DetailRow> rows={detail} columns={detailColumns} labelField="code" sumFields={['quantity', 'remainingValue']} defaultColDef={DETAIL_COL_DEF} getRowId={(row) => row.id} />
      </div>
      {flow && <ToolDecreaseFormModal key={flow.mode === 'create' ? 'new' : flow.id} initial={flow} ids={visibleIds()} onClose={() => setFlow(null)} />}
    </div>
  );
}
