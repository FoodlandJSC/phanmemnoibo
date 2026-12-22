import { useMemo, useState } from 'react';
import { CopyOutlined, DeleteOutlined, EditOutlined, EyeOutlined, FileExcelOutlined, FilterOutlined, MailOutlined, PlusOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import {
  SALES_ORDER_STATUS_LABEL,
  type SalesOrder,
  type SalesOrderListParams,
  type SalesOrderVoucher,
} from '@foodland/shared';
import { useEmployees } from '@/features/catalog/employees';
import { DataGrid, DetailGrid, useListGrid, withCreator } from '@/shared/grid';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import { PeriodFilterBar, Tabs, Toolbar, useAppApi, type PeriodValue, type ToolbarAction } from '@/shared/ui';
import { OrderHistory } from '../components/OrderHistory';
import { SalesOrderFormModal, type SalesOrderFormMode } from '../components/SalesOrderFormModal';
import { salesOrderColumns, salesOrderTotalRow, type SalesOrderLineRow } from '../config/lineColumns';
import { useDeleteSalesOrder, useSalesOrders } from '../hooks/useSalesOrders';
import { exportGrid } from '@/shared/grid/exportGrid';
import { LinkedDocs } from '@/features/vouchers/linked-docs';

type Row = SalesOrder & { totalLabel?: string; employeeName: string };

const GRID_DEFAULT_COL_DEF: ColDef = {};
const DETAIL_COL_DEF: ColDef = { filter: false, floatingFilter: false };
const LINE_COLUMNS = salesOrderColumns({ editable: false });

const dateColumn = {
  cellDataType: 'dateString',
  valueFormatter: (p) => fmtDate(p.value as string | null),
  width: 140,
  cellStyle: { textAlign: 'center' },
  headerClass: 'header-center',
} satisfies ColDef<Row>;
const money = {
  type: 'rightAligned',
  filter: 'agNumberColumnFilter',
  width: 170,
  valueFormatter: (p: { value: unknown }) => fmtNumber(p.value as number | null),
};

/** Cột theo danh sách "Đơn đặt hàng" của MISA. */
const columns: ColDef<Row>[] = [
  {
    field: 'status',
    headerName: 'Tình trạng',
    width: 140,
    valueFormatter: (p) => (p.value ? SALES_ORDER_STATUS_LABEL[p.value as SalesOrder['status']] : ''),
  },
  { field: 'orderDate', headerName: 'Ngày đơn hàng', ...dateColumn },
  { field: 'orderNo', headerName: 'Số đơn hàng', width: 130, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
  { field: 'deliveryDate', headerName: 'Ngày giao hàng', ...dateColumn },
  { field: 'customerName', headerName: 'Khách hàng', width: 260 },
  { field: 'description', headerName: 'Diễn giải', width: 220 },
  { field: 'totalAmount', headerName: 'Giá trị đơn hàng', ...money },
  { field: 'invoicedAmount', headerName: 'Giá trị đã xuất hóa đơn', ...money },
  { field: 'employeeName', headerName: 'Nhân viên bán hàng', flex: 1, minWidth: 180 },
];

const voucherColumns: ColDef<SalesOrderVoucher>[] = [
  { field: 'postingDate', headerName: 'Ngày hạch toán', width: 140, valueFormatter: (p) => fmtDate(p.value as string) },
  { field: 'voucherDate', headerName: 'Ngày chứng từ', width: 140, valueFormatter: (p) => fmtDate(p.value as string) },
  { field: 'voucherNo', headerName: 'Số chứng từ', width: 150 },
  { field: 'invoiceNo', headerName: 'Số hóa đơn', width: 150 },
  {
    field: 'payableAmount',
    headerName: 'Tổng tiền thanh toán',
    flex: 1,
    minWidth: 180,
    type: 'rightAligned',
    valueFormatter: (p) => fmtNumber(p.value as number),
  },
];

function initialPeriod(): PeriodValue {
  const [from, to] = getPeriodRange('monthToDate');
  return { period: 'monthToDate', from, to };
}
const toParams = (value: PeriodValue): SalesOrderListParams => ({
  from: value.from.format(ISO_DATE),
  to: value.to.format(ISO_DATE),
});
const totalOf = (o: Row) => o.totalAmount;

type FormState = { mode: SalesOrderFormMode; id: string | null; draft?: SalesOrder };

/** Bán hàng → Đơn đặt hàng: danh sách đơn, dưới là dòng hàng và chứng từ bán của đơn đang chọn. */
export function SalesOrdersPage() {
  const { message, modal } = useAppApi();
  const { apiRef, selectedId, setSelectedId, stats, visibleIds, gridProps } = useListGrid<Row>(totalOf);
  const [period, setPeriod] = useState<PeriodValue>(initialPeriod);
  const [applied, setApplied] = useState(() => toParams(initialPeriod()));
  const [form, setForm] = useState<FormState | null>(null);

  const list = useSalesOrders(applied);
  const employees = useEmployees();
  const remove = useDeleteSalesOrder();

  const rows = useMemo<Row[]>(() => {
    const names = new Map((employees.data ?? []).map((e) => [e.id, e.name]));
    return (list.data ?? []).map((o) => ({ ...o, employeeName: names.get(o.salesPersonId ?? '') ?? '' }));
  }, [list.data, employees.data]);
  const selected = rows.find((o) => o.id === selectedId);

  /** Đơn đã giao xong và qua ngày thì không sửa (quy định tổ bán): báo lý do thay vì mở form sửa. */
  const blocked = (mode: SalesOrderFormMode, id: string | null) => {
    const why = mode === 'edit' ? rows.find((o) => o.id === id)?.lockedReason : '';
    if (why) message.warning(why);
    return Boolean(why);
  };
  const open = (mode: SalesOrderFormMode, id: string | null = null, draft?: SalesOrder) => {
    if (!blocked(mode, id)) setForm({ mode, id, draft });
  };
  useHotkey('f9', () => open('create'), form === null);

  const handleFetch = () => {
    const next = toParams(period);
    if (JSON.stringify(next) === JSON.stringify(applied)) void list.refetch();
    else setApplied(next);
  };

  const handleDelete = () => {
    if (!selected) return;
    modal.confirm({
      title: 'Xóa đơn đặt hàng',
      content: `Bạn có chắc muốn xóa đơn ${selected.orderNo} không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(selected.id);
          setSelectedId(null);
          message.success('Đã xóa đơn đặt hàng.');
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không xóa được.');
        }
      },
    });
  };

  const handleExport = () => {
    const api = apiRef.current;
    if (api) exportGrid(api, 'don-dat-hang', 'Danh sách đơn đặt hàng');
  };

  const none = !selected;
  const actions: ToolbarAction[] = [
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, title: 'Thêm (F9)', onClick: () => open('create') },
    { key: 'view', label: 'Chi tiết', icon: <EyeOutlined />, disabled: none, onClick: () => open('view', selectedId) },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: none, onClick: () => open('edit', selectedId) },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, danger: true, disabled: none, onClick: handleDelete },
    { key: 'copy', label: 'Nhân bản', icon: <CopyOutlined />, disabled: none, onClick: () => selected && open('create', null, selected) },
    { key: 'send', label: 'Gửi email, Zalo', icon: <MailOutlined />, disabled: none, onClick: () => message.info('Chức năng này chưa làm ở bước đầu.') },
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất bảng đang hiện ra file Excel', onClick: handleExport },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
  ];

  const totalRow = useMemo(() => {
    const invoiced = rows.reduce((sum, o) => sum + o.invoicedAmount, 0);
    return [
      { id: '__total__', totalLabel: `Số dòng = ${stats.count}`, totalAmount: stats.sum, invoicedAmount: invoiced, lines: [], vouchers: [] } as unknown as Row,
    ];
  }, [rows, stats]);
  const detailLines: SalesOrderLineRow[] = selected?.lines ?? [];

  return (
    <div className="page">
      <Toolbar actions={actions} />
      <PeriodFilterBar value={period} onChange={setPeriod} onFetch={handleFetch} loading={list.isFetching} />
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

      <div className="page-detail detail-tabs">
        <Tabs
          size="small"
          items={[
            {
              key: 'lines',
              label: 'Hàng hóa, dịch vụ',
              children: (
                <DataGrid<SalesOrderLineRow>
                  rowData={detailLines}
                  columnDefs={LINE_COLUMNS}
                  defaultColDef={DETAIL_COL_DEF}
                  getRowId={(p) => p.data.id}
                  pinnedBottomRowData={salesOrderTotalRow(detailLines)}
                />
              ),
            },
            {
              key: 'sales',
              label: 'Bán hàng',
              children: (
                <DetailGrid<SalesOrderVoucher>
                  rows={selected?.vouchers ?? []}
                  columns={voucherColumns}
                  labelField="voucherNo"
                  sumFields={['payableAmount']}
                  defaultColDef={DETAIL_COL_DEF}
                  getRowId={(row) => row.id}
                />
              ),
            },
            {
              key: 'links',
              label: 'Tham chiếu',
              children: (
                <div className="linked-panel">
                  <LinkedDocs kind="salesOrder" id={selected && !selected.id.startsWith('__') ? selected.id : null} />
                </div>
              ),
            },
            {
              key: 'history',
              label: 'Lịch sử',
              children: <OrderHistory orderId={selected && !selected.id.startsWith('__') ? selected.id : null} />,
            },
          ]}
        />
      </div>

      {form && (
        <SalesOrderFormModal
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
