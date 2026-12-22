import { useMemo, useState } from 'react';
import {
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  FileExcelOutlined,
  FilterOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import {
  computeSalesTotals,
  isSalesIssued,
  SALES_TYPE_LABEL,
  salesNumberOf,
  type SalesVoucher,
  type SalesVoucherListParams,
} from '@foodland/shared';
import { useEmployees } from '@/features/catalog/employees';
import { DataGrid, useListGrid, withCreator } from '@/shared/grid';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import { PeriodFilterBar, Select, Toolbar, useAppApi, type PeriodValue, type ToolbarAction } from '@/shared/ui';
import { SalesVoucherFormModal, type SalesFormMode } from '../components/SalesVoucherFormModal';
import { goodsColumns, salesTotalRow, type SalesLineRow } from '../config/lineColumns';
import { useDeleteSalesVoucher, useSalesVouchers } from '../hooks/useSalesVouchers';
import { exportGrid } from '@/shared/grid/exportGrid';

type Totals = ReturnType<typeof computeSalesTotals>;
type Row = SalesVoucher & { totals: Totals; totalLabel?: string; employeeCode: string; employeeName: string };

type StatusFilter = 'all' | 'unpaid' | 'paid';
type InvoiceFilter = 'all' | 'yes' | 'no';
const STATUS_OPTIONS = [
  { value: 'all', label: 'Tất cả' },
  { value: 'unpaid', label: 'Chưa thu tiền' },
  { value: 'paid', label: 'Đã thu tiền' },
];
const INVOICE_OPTIONS = [
  { value: 'all', label: 'Tất cả' },
  { value: 'yes', label: 'Đã lập' },
  { value: 'no', label: 'Chưa lập' },
];

const GRID_DEFAULT_COL_DEF: ColDef = {};
const DETAIL_COL_DEF: ColDef = { filter: false, floatingFilter: false };
const LINE_COLUMNS = {
  1: goodsColumns({ type: 1, editable: false, issueStock: true }),
  2: goodsColumns({ type: 2, editable: false, issueStock: true }),
  3: goodsColumns({ type: 3, editable: false, issueStock: true }),
  4: goodsColumns({ type: 4, editable: false, issueStock: true }),
};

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
  width: 150,
  type: 'rightAligned',
  filter: 'agNumberColumnFilter',
  valueGetter: (p) => p.data?.totals[key] ?? null,
  valueFormatter: (p) => fmtNumber(p.value as number),
});

/** Cột theo danh sách "Bán hàng" của MISA. */
const columns: ColDef<Row>[] = [
  { field: 'postingDate', headerName: 'Ngày hạch toán', ...dateColumn },
  { field: 'voucherDate', headerName: 'Ngày chứng từ', ...dateColumn },
  { colId: 'number', headerName: 'Số chứng từ', width: 130, valueGetter: (p) => p.data?.totalLabel ?? (p.data ? salesNumberOf(p.data) : '') },
  { field: 'invoiceNo', headerName: 'Số hóa đơn', width: 130 },
  { field: 'customerName', headerName: 'Khách hàng', width: 240 },
  { field: 'description', headerName: 'Diễn giải', width: 220 },
  total('goodsAmount', 'Tổng tiền hàng'),
  total('discountAmount', 'Tiền chiết khấu'),
  total('vatAmount', 'Tiền thuế GTGT'),
  total('payableAmount', 'Tổng tiền thanh toán'),
  {
    colId: 'withIssue',
    headerName: 'Kiêm phiếu xuất',
    width: 140,
    valueGetter: (p) => (p.node?.rowPinned ? '' : p.data?.isIssueStock ? 'Có' : 'Không'),
  },
  {
    colId: 'issued',
    headerName: 'Đã xuất hàng',
    width: 130,
    valueGetter: (p) => (p.node?.rowPinned || !p.data ? '' : isSalesIssued(p.data) ? 'Đã xuất' : 'Chưa xuất'),
    cellClass: (p) => (p.value === 'Chưa xuất' ? 'cell-not-issued' : undefined),
  },
  { field: 'employeeCode', headerName: 'Mã nhân viên', width: 130 },
  { field: 'employeeName', headerName: 'Nhân viên', width: 180 },
  { colId: 'type', headerName: 'Loại chứng từ', width: 260, valueGetter: (p) => (p.data?.type ? SALES_TYPE_LABEL[p.data.type].slice(3) : '') },
];

function initialPeriod(): PeriodValue {
  const [from, to] = getPeriodRange('monthToDate');
  return { period: 'monthToDate', from, to };
}
const toParams = (value: PeriodValue): SalesVoucherListParams => ({
  from: value.from.format(ISO_DATE),
  to: value.to.format(ISO_DATE),
});
const payableOf = (v: Row) => v.totals.payableAmount;

type FormState = { mode: SalesFormMode; id: string | null; draft?: SalesVoucher };

/** Bán hàng → Bán hàng: danh sách chứng từ bán, dưới là dòng hàng của chứng từ đang chọn. */
export function SalesVouchersPage() {
  const { message, modal } = useAppApi();
  const { apiRef, selectedId, setSelectedId, stats, visibleIds, gridProps } = useListGrid<Row>(payableOf);
  const [period, setPeriod] = useState<PeriodValue>(initialPeriod);
  const [status, setStatus] = useState<StatusFilter>('all');
  const [invoice, setInvoice] = useState<InvoiceFilter>('all');
  const [applied, setApplied] = useState(() => ({
    params: toParams(initialPeriod()),
    status: 'all' as StatusFilter,
    invoice: 'all' as InvoiceFilter,
  }));
  const [form, setForm] = useState<FormState | null>(null);

  const list = useSalesVouchers(applied.params);
  const employees = useEmployees();
  const remove = useDeleteSalesVoucher();

  const rows = useMemo<Row[]>(() => {
    const byId = new Map((employees.data ?? []).map((e) => [e.id, e]));
    return (list.data ?? [])
      .filter((v) => applied.status === 'all' || v.isPaid === (applied.status === 'paid'))
      .filter((v) => applied.invoice === 'all' || (v.withInvoice || v.isInvoiced) === (applied.invoice === 'yes'))
      .map((v) => {
        const employee = v.salesPersonId ? byId.get(v.salesPersonId) : undefined;
        return {
          ...v,
          totals: computeSalesTotals(v.lines),
          employeeCode: employee?.code ?? '',
          employeeName: employee?.name ?? '',
        };
      });
  }, [list.data, employees.data, applied]);
  const selected = rows.find((v) => v.id === selectedId);

  /** Chứng từ đã giao xong và qua ngày thì không sửa (quy định tổ bán): báo lý do thay vì mở form sửa. */
  const blocked = (mode: SalesFormMode, id: string | null) => {
    const why = mode === 'edit' ? rows.find((v) => v.id === id)?.lockedReason : '';
    if (why) message.warning(why);
    return Boolean(why);
  };
  const open = (mode: SalesFormMode, id: string | null = null, draft?: SalesVoucher) => {
    if (!blocked(mode, id)) setForm({ mode, id, draft });
  };
  useHotkey('f9', () => open('create'), form === null);

  const handleFetch = () => {
    const next = { params: toParams(period), status, invoice };
    if (JSON.stringify(next.params) === JSON.stringify(applied.params)) void list.refetch();
    setApplied(next);
  };

  const handleDelete = () => {
    if (!selected) return;
    if (selected.lockedReason) {
      message.warning(selected.lockedReason);
      return;
    }
    modal.confirm({
      title: 'Xóa chứng từ bán hàng',
      content: `Bạn có chắc muốn xóa chứng từ ${salesNumberOf(selected)} không?${selected.isIssueStock ? ' Hàng đã xuất sẽ được trả lại tồn.' : ''}`,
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
    if (api) exportGrid(api, 'chung-tu-ban-hang', 'Danh sách bán hàng');
  };

  const none = !selected;
  const actions: ToolbarAction[] = [
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, title: 'Thêm (F9)', onClick: () => open('create') },
    { key: 'view', label: 'Chi tiết', icon: <EyeOutlined />, disabled: none, onClick: () => open('view', selectedId) },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: none, onClick: () => open('edit', selectedId) },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, danger: true, disabled: none, onClick: handleDelete },
    { key: 'copy', label: 'Nhân bản', icon: <CopyOutlined />, disabled: none, onClick: () => selected && open('create', null, selected) },
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất bảng đang hiện ra file Excel', onClick: handleExport },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
  ];

  const totalRow = useMemo(() => {
    const sum = computeSalesTotals(rows.flatMap((v) => v.lines));
    return [
      {
        id: '__total__',
        totalLabel: `Số dòng = ${stats.count}`,
        totals: { ...sum, payableAmount: stats.sum },
        lines: [],
        employeeCode: '',
        employeeName: '',
      } as unknown as Row,
    ];
  }, [rows, stats]);
  const detailLines: SalesLineRow[] = selected?.lines ?? [];

  return (
    <div className="page">
      <Toolbar actions={actions} />
      <PeriodFilterBar value={period} onChange={setPeriod} onFetch={handleFetch} loading={list.isFetching}>
        <label>Trạng thái</label>
        <Select size="small" style={{ width: 140 }} value={status} options={STATUS_OPTIONS} onChange={setStatus} />
        <label>Lập HĐ</label>
        <Select size="small" style={{ width: 110 }} value={invoice} options={INVOICE_OPTIONS} onChange={setInvoice} />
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
        <DataGrid<SalesLineRow>
          rowData={detailLines}
          columnDefs={LINE_COLUMNS[selected?.type ?? 1]}
          defaultColDef={DETAIL_COL_DEF}
          getRowId={(p) => p.data.id}
          pinnedBottomRowData={salesTotalRow(detailLines)}
        />
      </div>

      {form && (
        <SalesVoucherFormModal
          mode={form.mode}
          id={form.id}
          draft={form.draft}
          ids={visibleIds()}
          onNavigate={(id) => {
            setSelectedId(id);
            setForm((current) => current && { mode: current.mode, id });
          }}
          onModeChange={(mode) => setForm((current) => (current && !blocked(mode, current.id) ? { mode, id: mode === 'create' ? null : current.id } : current))}
          onClose={() => setForm(null)}
        />
      )}
    </div>
  );
}
