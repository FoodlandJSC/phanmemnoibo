import { useMemo, useState } from 'react';
import {
  AuditOutlined,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  FileExcelOutlined,
  FilterOutlined,
  PlusOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import {
  computeReturnTotals,
  returnNumberOf,
  type PurchaseReturn,
  type PurchaseVoucherListParams,
} from '@foodland/shared';
import { DataGrid, useListGrid, withCreator } from '@/shared/grid';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import { PeriodFilterBar, Select, Toolbar, useAppApi, type PeriodValue, type ToolbarAction } from '@/shared/ui';
import { ReturnFormModal, type ReturnFormMode } from '../components/ReturnFormModal';
import { goodsColumns, returnTotalRow, type ReturnLineRow } from '../config/lineColumns';
import { useDeletePurchaseReturn, usePurchaseReturns } from '../hooks/usePurchaseReturns';
import { exportGrid } from '@/shared/grid/exportGrid';

type Totals = ReturnType<typeof computeReturnTotals>;
type Row = PurchaseReturn & { totals: Totals; totalLabel?: string };

/** [GIẢ ĐỊNH] Chưa có "Ghi sổ" nên mọi chứng từ đang là chưa ghi sổ. */
type StatusFilter = 'all' | 'unposted' | 'posted';
const STATUS_OPTIONS = [
  { value: 'all', label: 'Tất cả' },
  { value: 'unposted', label: 'Chưa ghi sổ' },
  { value: 'posted', label: 'Đã ghi sổ' },
];

const GRID_DEFAULT_COL_DEF: ColDef = {};
const DETAIL_COL_DEF: ColDef = { filter: false, floatingFilter: false };
const detailColumns = (isStockOut: boolean, settlement: PurchaseReturn['settlement']) =>
  goodsColumns({ editable: false, isStockOut, settlement });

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

/** Cột theo danh sách "Trả lại hàng mua" của MISA. */
const columns: ColDef<Row>[] = [
  { field: 'postingDate', headerName: 'Ngày hạch toán', ...dateColumn },
  { field: 'voucherDate', headerName: 'Ngày chứng từ', ...dateColumn },
  { colId: 'number', headerName: 'Số chứng từ', width: 130, valueGetter: (p) => p.data?.totalLabel ?? (p.data ? returnNumberOf(p.data) : '') },
  { field: 'invoiceNo', headerName: 'Số hóa đơn', width: 140 },
  { field: 'supplierName', headerName: 'Nhà cung cấp', width: 240 },
  { field: 'supplierAddress', headerName: 'Địa chỉ', width: 240 },
  { field: 'supplierTaxCode', headerName: 'Mã số thuế', width: 130 },
  { colId: 'description', headerName: 'Diễn giải', width: 220, valueGetter: (p) => (p.data?.isStockOut ? p.data.issueReason : p.data?.description) },
  total('goodsAmount', 'Tổng tiền hàng'),
  total('vatAmount', 'Tiền thuế GTGT'),
  total('payableAmount', 'Tổng tiền thanh toán'),
];

function initialPeriod(): PeriodValue {
  const [from, to] = getPeriodRange('monthToDate');
  return { period: 'monthToDate', from, to };
}
const toParams = (value: PeriodValue): PurchaseVoucherListParams => ({
  from: value.from.format(ISO_DATE),
  to: value.to.format(ISO_DATE),
});
const payableOf = (v: Row) => v.totals.payableAmount;

type FormState = { mode: ReturnFormMode; id: string | null; draft?: PurchaseReturn };

/** Mua hàng → Trả lại hàng mua. */
export function PurchaseReturnsPage() {
  const { message, modal } = useAppApi();
  const { apiRef, selectedId, setSelectedId, stats, visibleIds, gridProps } = useListGrid<Row>(payableOf);
  const [period, setPeriod] = useState<PeriodValue>(initialPeriod);
  const [status, setStatus] = useState<StatusFilter>('all');
  const [applied, setApplied] = useState(() => ({ params: toParams(initialPeriod()), status: 'all' as StatusFilter }));
  const [form, setForm] = useState<FormState | null>(null);

  const list = usePurchaseReturns(applied.params);
  const remove = useDeletePurchaseReturn();

  const rows = useMemo<Row[]>(
    () =>
      applied.status === 'posted'
        ? []
        : (list.data ?? []).map((r) => ({ ...r, totals: computeReturnTotals(r.lines) })),
    [list.data, applied],
  );
  const selected = rows.find((v) => v.id === selectedId);

  const open = (mode: ReturnFormMode, id: string | null = null, draft?: PurchaseReturn) => setForm({ mode, id, draft });
  useHotkey('f9', () => open('create'), form === null);

  const handleFetch = () => {
    const next = { params: toParams(period), status };
    if (JSON.stringify(next.params) === JSON.stringify(applied.params)) void list.refetch();
    setApplied(next);
  };

  const handleDelete = () => {
    if (!selected) return;
    modal.confirm({
      title: 'Xóa chứng từ trả lại hàng mua',
      content: `Bạn có chắc muốn xóa chứng từ ${returnNumberOf(selected)} không?${selected.isStockOut ? ' Hàng đã xuất trả sẽ trở lại tồn.' : ''}`,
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
    if (api) exportGrid(api, 'tra-lai-hang-mua', 'Danh sách trả lại hàng mua');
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
    const sum = computeReturnTotals(rows.flatMap((v) => v.lines));
    return [
      {
        id: '__total__',
        totalLabel: `Số dòng = ${stats.count}`,
        totals: { ...sum, payableAmount: stats.sum },
        lines: [],
      } as unknown as Row,
    ];
  }, [rows, stats]);
  const detailLines: ReturnLineRow[] = selected?.lines ?? [];
  const lineColumns = useMemo(
    () => detailColumns(selected?.isStockOut ?? true, selected?.settlement ?? 'offsetDebt'),
    [selected?.isStockOut, selected?.settlement],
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
        <DataGrid<ReturnLineRow>
          key={String(selected?.isStockOut ?? true)}
          rowData={detailLines}
          columnDefs={lineColumns}
          defaultColDef={DETAIL_COL_DEF}
          getRowId={(p) => p.data.id}
          pinnedBottomRowData={returnTotalRow(detailLines)}
        />
      </div>

      {form && (
        <ReturnFormModal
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
