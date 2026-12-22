import { useMemo, useState } from 'react';
import { AuditOutlined, CopyOutlined, DeleteOutlined, EditOutlined, EyeOutlined, FileExcelOutlined, FilterOutlined, PlusOutlined, UndoOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import {
  computeSalesReturnTotals,
  SALES_RETURN_TYPE_LABEL,
  salesReturnNumberOf,
  type SalesReturn,
  type SalesReturnListParams,
} from '@foodland/shared';
import { DataGrid, useListGrid, withCreator } from '@/shared/grid';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import { PeriodFilterBar, Select, Toolbar, useAppApi, type PeriodValue, type ToolbarAction } from '@/shared/ui';
import { SalesReturnFormModal, type SalesReturnFormMode } from '../components/SalesReturnFormModal';
import { goodsColumns, salesReturnTotalRow, type SalesReturnLineRow } from '../config/lineColumns';
import { useDeleteSalesReturn, useSalesReturns } from '../hooks/useSalesReturns';
import { exportGrid } from '@/shared/grid/exportGrid';

type Totals = ReturnType<typeof computeSalesReturnTotals>;
type Row = SalesReturn & { totals: Totals; totalLabel?: string };

/** [GIẢ ĐỊNH] Chưa có "Ghi sổ" nên mọi chứng từ đang là chưa ghi sổ. */
type StatusFilter = 'all' | 'unposted' | 'posted';
const STATUS_OPTIONS = [
  { value: 'all', label: 'Tất cả' },
  { value: 'unposted', label: 'Chưa ghi sổ' },
  { value: 'posted', label: 'Đã ghi sổ' },
];

const GRID_DEFAULT_COL_DEF: ColDef = {};
const DETAIL_COL_DEF: ColDef = { filter: false, floatingFilter: false };

const dateColumn = {
  cellDataType: 'dateString',
  valueFormatter: (p) => fmtDate(p.value as string | null),
  width: 140,
  cellStyle: { textAlign: 'center' },
  headerClass: 'header-center',
} satisfies ColDef<Row>;

const total = (key: keyof Totals, headerName: string): ColDef<Row> => ({
  colId: key,
  headerName,
  width: 160,
  type: 'rightAligned',
  filter: 'agNumberColumnFilter',
  valueGetter: (p) => p.data?.totals[key] ?? null,
  valueFormatter: (p) => fmtNumber(p.value as number),
});

/** Cột theo danh sách "Trả lại hàng bán" của MISA. */
const columns: ColDef<Row>[] = [
  { field: 'postingDate', headerName: 'Ngày hạch toán', ...dateColumn },
  { field: 'voucherDate', headerName: 'Ngày chứng từ', ...dateColumn },
  { colId: 'number', headerName: 'Số chứng từ', width: 130, valueGetter: (p) => p.data?.totalLabel ?? (p.data ? salesReturnNumberOf(p.data) : '') },
  { field: 'invoiceNo', headerName: 'Số hóa đơn', width: 130 },
  { field: 'customerName', headerName: 'Khách hàng', width: 260 },
  { field: 'description', headerName: 'Diễn giải', width: 240 },
  total('goodsAmount', 'Tổng tiền hàng'),
  total('discountAmount', 'Tiền chiết khấu'),
  total('vatAmount', 'Tiền thuế GTGT'),
  total('payableAmount', 'Tổng tiền thanh toán'),
  { colId: 'type', headerName: 'Loại chứng từ', width: 260, valueGetter: (p) => (p.data?.type ? SALES_RETURN_TYPE_LABEL[p.data.type].slice(3) : '') },
];

function initialPeriod(): PeriodValue {
  const [from, to] = getPeriodRange('monthToDate');
  return { period: 'monthToDate', from, to };
}
const toParams = (value: PeriodValue): SalesReturnListParams => ({
  from: value.from.format(ISO_DATE),
  to: value.to.format(ISO_DATE),
});
const payableOf = (r: Row) => r.totals.payableAmount;

type FormState = { mode: SalesReturnFormMode; id: string | null; draft?: SalesReturn };

/** Bán hàng → Trả lại hàng bán. */
export function SalesReturnsPage() {
  const { message, modal } = useAppApi();
  const { apiRef, selectedId, setSelectedId, stats, visibleIds, gridProps } = useListGrid<Row>(payableOf);
  const [period, setPeriod] = useState<PeriodValue>(initialPeriod);
  const [status, setStatus] = useState<StatusFilter>('all');
  const [applied, setApplied] = useState(() => ({ params: toParams(initialPeriod()), status: 'all' as StatusFilter }));
  const [form, setForm] = useState<FormState | null>(null);

  const list = useSalesReturns(applied.params);
  const remove = useDeleteSalesReturn();

  const rows = useMemo<Row[]>(
    () => (applied.status === 'posted' ? [] : (list.data ?? []).map((r) => ({ ...r, totals: computeSalesReturnTotals(r.lines) }))),
    [list.data, applied],
  );
  const selected = rows.find((r) => r.id === selectedId);

  const open = (mode: SalesReturnFormMode, id: string | null = null, draft?: SalesReturn) => setForm({ mode, id, draft });
  useHotkey('f9', () => open('create'), form === null);

  const handleFetch = () => {
    const next = { params: toParams(period), status };
    if (JSON.stringify(next.params) === JSON.stringify(applied.params)) void list.refetch();
    setApplied(next);
  };

  const handleDelete = () => {
    if (!selected) return;
    modal.confirm({
      title: 'Xóa chứng từ hàng bán bị trả lại',
      content: `Bạn có chắc muốn xóa chứng từ ${salesReturnNumberOf(selected)} không?${selected.isStockIn ? ' Hàng đã nhập lại kho sẽ bị trừ ra.' : ''}`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(selected.id);
          setSelectedId(null);
          message.success('Đã xóa chứng từ.');
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không xóa được.');
        }
      },
    });
  };

  const handleExport = () => {
    const api = apiRef.current;
    if (api) exportGrid(api, 'tra-lai-hang-ban', 'Danh sách trả lại hàng bán');
  };

  const none = !selected;
  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');
  const actions: ToolbarAction[] = [
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, title: 'Thêm (F9)', onClick: () => open('create') },
    { key: 'view', label: 'Chi tiết', icon: <EyeOutlined />, disabled: none, onClick: () => open('view', selectedId) },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: none, onClick: () => open('edit', selectedId) },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, danger: true, disabled: none, onClick: handleDelete },
    { key: 'copy', label: 'Nhân bản', icon: <CopyOutlined />, disabled: none, onClick: () => selected && open('create', null, selected) },
    { key: 'post', label: 'Ghi sổ', icon: <AuditOutlined />, disabled: none, onClick: notReady },
    { key: 'unpost', label: 'Bỏ ghi', icon: <UndoOutlined />, disabled: none, onClick: notReady },
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất bảng đang hiện ra file Excel', onClick: handleExport },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
  ];

  const totalRow = useMemo(() => {
    const sum = computeSalesReturnTotals(rows.flatMap((r) => r.lines));
    return [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}`, totals: { ...sum, payableAmount: stats.sum }, lines: [] } as unknown as Row];
  }, [rows, stats]);
  const detailLines: SalesReturnLineRow[] = selected?.lines ?? [];
  const lineColumns = useMemo(
    () =>
      goodsColumns({
        type: selected?.type ?? 1,
        settlement: selected?.settlement ?? 'offsetDebt',
        priceMode: selected?.priceMode ?? 'fromIssue',
        editable: false,
      }),
    [selected?.type, selected?.settlement, selected?.priceMode],
  );

  return (
    <div className="page">
      <Toolbar actions={actions} />
      <PeriodFilterBar value={period} onChange={setPeriod} onFetch={handleFetch} loading={list.isFetching}>
        <label>Trạng thái</label>
        <Select size="small" style={{ width: 140 }} value={status} options={STATUS_OPTIONS} onChange={setStatus} />
      </PeriodFilterBar>
      <div className="page-grid">
        <DataGrid<Row>
          {...gridProps}
          rowData={rows}
          columnDefs={withCreator(columns)}
          defaultColDef={GRID_DEFAULT_COL_DEF}
          pinnedBottomRowData={totalRow}
          loading={list.isFetching}
          onRowDoubleClicked={(event) => event.data && !event.node.rowPinned && open('view', event.data.id)}
        />
      </div>

      <div className="page-detail-tab">Chi tiết</div>
      <div className="page-detail">
        <DataGrid<SalesReturnLineRow>
          key={`${selected?.type}-${selected?.settlement}`}
          rowData={detailLines}
          columnDefs={lineColumns}
          defaultColDef={DETAIL_COL_DEF}
          getRowId={(p) => p.data.id}
          pinnedBottomRowData={salesReturnTotalRow(detailLines)}
        />
      </div>

      {form && (
        <SalesReturnFormModal
          mode={form.mode}
          id={form.id}
          draft={form.draft}
          ids={visibleIds()}
          onNavigate={(id) => {
            setSelectedId(id);
            setForm((current) => current && { mode: current.mode, id });
          }}
          onModeChange={(mode) => setForm((current) => current && { mode, id: mode === 'create' ? null : current.id })}
          onClose={() => setForm(null)}
        />
      )}
    </div>
  );
}
