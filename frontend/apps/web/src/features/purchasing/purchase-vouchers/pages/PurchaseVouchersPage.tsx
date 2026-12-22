import { useMemo, useState } from 'react';
import {
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  FileExcelOutlined,
  FilterOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import {
  computeVoucherTotals,
  PURCHASE_VOUCHER_TYPE_LABEL,
  type PurchaseVoucher,
  type PurchaseVoucherListParams,
} from '@foodland/shared';
import { DataGrid, useListGrid, withCreator } from '@/shared/grid';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import { PeriodFilterBar, Toolbar, useAppApi, type PeriodValue, type ToolbarAction } from '@/shared/ui';
import { VoucherFormModal, type VoucherFormMode } from '../components/VoucherFormModal';
import { goodsColumns, voucherTotalRow, type VoucherLineRow } from '../config/lineColumns';
import { useDeletePurchaseVoucher, usePurchaseVoucher, usePurchaseVouchers } from '../hooks/usePurchaseVouchers';
import { exportGrid } from '@/shared/grid/exportGrid';

type Totals = { goods: number; discount: number; vat: number; shipping: number; payable: number };
type Row = PurchaseVoucher & { totalLabel?: string; totals?: Totals };

const GRID_DEFAULT_COL_DEF: ColDef = {};
const DETAIL_COL_DEF: ColDef = { filter: false, floatingFilter: false };
// Lưới chi tiết của danh sách hiện Tiền hàng ở chỗ cột Giá trị nhập kho (yêu cầu 16/12/2026).
const LINE_COLUMNS = goodsColumns({ type: 'stock', editable: false }).map((c) =>
  'field' in c && c.field === 'stockValue' ? { ...c, field: 'amount' as const, headerName: 'Tiền hàng' } : c,
);

/** Tiền hàng − chiết khấu + thuế + phí vận chuyển = tổng thanh toán, cả khi phí trả riêng bên vận chuyển. */
function totalsOf(v: Row): Totals {
  if (v.totals) return v.totals;
  const t = computeVoucherTotals(v.lines, v.shippingPayee, v.shippingFee);
  return {
    goods: t.goodsAmount,
    discount: t.discountAmount,
    vat: t.vatAmount,
    shipping: t.shippingAmount,
    payable: t.totalAmount,
  };
}
const payableOf = (v: Row) => totalsOf(v).payable;
const numberOf = (v: PurchaseVoucher) => (v.isPaid && v.type === 'direct' ? v.cashNo : v.voucherNo);

function amountColumn(key: keyof Totals, headerName: string, width: number): ColDef<Row> {
  return {
    colId: key,
    headerName,
    width,
    type: 'rightAligned',
    filter: 'agNumberColumnFilter',
    valueGetter: (p) => (p.data ? totalsOf(p.data)[key] : null),
    valueFormatter: (p) => fmtNumber(p.value as number),
  };
}

/**
 * [GIẢ ĐỊNH] Chưa có ảnh danh sách chứng từ mua của MISA.
 * Các cột tiền đứng liền nhau: Tiền hàng − Chiết khấu + Thuế + Phí vận chuyển = Tổng thanh toán.
 * Không có cột Giá trị nhập kho (bỏ theo yêu cầu 16/12/2026).
 */
const columns: ColDef<Row>[] = [
  {
    field: 'postingDate',
    headerName: 'Ngày hạch toán',
    width: 130,
    cellDataType: 'dateString',
    valueFormatter: (p) => fmtDate(p.value as string | null),
    cellStyle: { textAlign: 'center' },
    headerClass: 'header-center',
  },
  { colId: 'number', headerName: 'Số chứng từ', width: 110, valueGetter: (p) => (p.data?.totalLabel ?? (p.data ? numberOf(p.data) : '')) },
  { field: 'invoiceNo', headerName: 'Số hóa đơn', width: 100 },
  { field: 'supplierName', headerName: 'Nhà cung cấp', width: 215 },
  amountColumn('goods', 'Tiền hàng', 115),
  amountColumn('discount', 'Chiết khấu', 105),
  amountColumn('vat', 'Tiền thuế GTGT', 130),
  {
    colId: 'shipping',
    headerName: 'Phí vận chuyển',
    width: 135,
    type: 'rightAligned',
    filter: 'agNumberColumnFilter',
    valueGetter: (p) => (p.data ? (p.data.totals?.shipping ?? p.data.shippingFee) : null),
    // Ghi rõ phí trả riêng cho bên vận chuyển (không phải nợ nhà cung cấp).
    valueFormatter: (p) => {
      const fee = p.value as number;
      if (!fee) return '0';
      return p.data?.shippingPayee === 'carrier' ? `${fmtNumber(fee)} (trả riêng)` : fmtNumber(fee);
    },
  },
  amountColumn('payable', 'Tổng tiền thanh toán', 165),
  { field: 'description', headerName: 'Diễn giải', flex: 1, minWidth: 220 },
  { colId: 'type', headerName: 'Loại chứng từ', width: 240, valueGetter: (p) => (p.data?.type ? PURCHASE_VOUCHER_TYPE_LABEL[p.data.type] : '') },
  { colId: 'paid', headerName: 'Thanh toán', width: 150, valueGetter: (p) => (p.node?.rowPinned ? '' : p.data?.isPaid ? 'Thanh toán ngay' : 'Chưa thanh toán') },
];

function initialPeriod(): PeriodValue {
  const [from, to] = getPeriodRange('monthToDate');
  return { period: 'monthToDate', from, to };
}
const toParams = (value: PeriodValue): PurchaseVoucherListParams => ({
  from: value.from.format(ISO_DATE),
  to: value.to.format(ISO_DATE),
});

/** Mua hàng → Mua hàng hóa/dịch vụ: danh sách chứng từ mua, dưới là dòng hàng của chứng từ đang chọn. */
export function PurchaseVouchersPage() {
  const { message, modal } = useAppApi();
  const { apiRef, selectedId, setSelectedId, stats, visibleIds, gridProps } = useListGrid<Row>(payableOf);
  const [period, setPeriod] = useState<PeriodValue>(initialPeriod);
  const [applied, setApplied] = useState(() => toParams(initialPeriod()));
  const [form, setForm] = useState<{ mode: VoucherFormMode; id: string | null } | null>(null);

  const list = usePurchaseVouchers(applied);
  const record = usePurchaseVoucher(form?.id ?? null);
  const remove = useDeletePurchaseVoucher();
  const selected = list.data?.find((v) => v.id === selectedId);

  const open = (mode: VoucherFormMode, id: string | null = null) => setForm({ mode, id });
  useHotkey('f9', () => open('create'), form === null);

  const handleFetch = () => {
    const next = toParams(period);
    if (JSON.stringify(next) === JSON.stringify(applied)) void list.refetch();
    else setApplied(next);
  };

  const handleDelete = () => {
    if (!selected) return;
    modal.confirm({
      title: 'Xóa chứng từ mua hàng',
      content: `Bạn có chắc muốn xóa chứng từ ${numberOf(selected)} không?`,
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
    if (api) exportGrid(api, 'chung-tu-mua-hang', 'Danh sách mua hàng');
  };

  const none = !selected;
  const actions: ToolbarAction[] = [
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, title: 'Thêm (F9)', onClick: () => open('create') },
    { key: 'view', label: 'Chi tiết', icon: <EyeOutlined />, disabled: none, onClick: () => open('view', selectedId) },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: none, onClick: () => open('edit', selectedId) },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, danger: true, disabled: none, onClick: handleDelete },
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất bảng đang hiện ra file Excel', onClick: handleExport },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
  ];

  const totalRow = useMemo(() => {
    const ids = new Set(visibleIds());
    const totals: Totals = { goods: 0, discount: 0, vat: 0, shipping: 0, payable: 0 };
    for (const voucher of list.data ?? []) {
      if (!ids.has(voucher.id)) continue;
      const row = totalsOf(voucher);
      for (const key of Object.keys(totals) as (keyof Totals)[]) totals[key] += row[key];
    }
    return [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}`, totals, lines: [] } as unknown as Row];
  }, [stats, list.data, visibleIds]);
  const detailLines = (selected?.lines ?? []) as VoucherLineRow[];

  return (
    <div className="page">
      <Toolbar actions={actions} />
      <PeriodFilterBar value={period} onChange={setPeriod} onFetch={handleFetch} loading={list.isFetching} />
      <div className="page-grid">
        <DataGrid<Row>
          {...gridProps}
          rowData={list.data ?? []}
          columnDefs={withCreator(columns)}
          defaultColDef={GRID_DEFAULT_COL_DEF}
          pinnedBottomRowData={totalRow}
          loading={list.isFetching}
          onRowDoubleClicked={(event) => event.data && !event.node.rowPinned && open('view', event.data.id)}
        />
      </div>

      <div className="page-detail-tab">Chi tiết</div>
      <div className="page-detail">
        <DataGrid<VoucherLineRow>
          rowData={detailLines}
          columnDefs={LINE_COLUMNS}
          defaultColDef={DETAIL_COL_DEF}
          getRowId={(p) => p.data.id}
          pinnedBottomRowData={voucherTotalRow(detailLines)}
        />
      </div>

      {form && (
        <VoucherFormModal
          mode={form.mode}
          record={record.data}
          loading={record.isFetching}
          ids={visibleIds()}
          onNavigate={(id) => {
            setSelectedId(id);
            setForm((current) => current && { ...current, id });
          }}
          onModeChange={(mode) => setForm((current) => current && { mode, id: mode === 'create' ? null : current.id })}
          onClose={() => setForm(null)}
        />
      )}
    </div>
  );
}
