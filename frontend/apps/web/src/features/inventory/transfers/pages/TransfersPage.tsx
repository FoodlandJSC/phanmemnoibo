import { useMemo, useState } from 'react';
import { CopyOutlined, DeleteOutlined, EditOutlined, EyeOutlined, FileExcelOutlined, FilterOutlined, PlusOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import type { PurchaseVoucherListParams, StockTransferLine, StockTransferRow } from '@foodland/shared';
import { DataGrid, DetailGrid, useListGrid, withCreator } from '@/shared/grid';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import { PeriodFilterBar, Toolbar, useAppApi, type PeriodValue, type ToolbarAction } from '@/shared/ui';
import { transfersApi } from '../api/transfersApi';
import { TransferFormModal, type TransferDraft, type TransferFormMode } from '../components/TransferFormModal';
import { useDeleteTransfer, useTransfers } from '../hooks/useTransfers';
import { exportGrid } from '@/shared/grid/exportGrid';

type Row = StockTransferRow & { totalLabel?: string };

const GRID_DEFAULT_COL_DEF: ColDef = {};
const DETAIL_COL_DEF: ColDef = { filter: false, floatingFilter: false };

const dateColumn = {
  cellDataType: 'dateString',
  valueFormatter: (p) => fmtDate(p.value as string | null),
  width: 150,
  cellStyle: { textAlign: 'center' },
  headerClass: 'header-center',
} satisfies ColDef<Row>;

const money = {
  type: 'rightAligned',
  valueFormatter: (p: { value: unknown }) => fmtNumber(p.value as number),
};

const columns: ColDef<Row>[] = [
  { field: 'postingDate', headerName: 'Ngày hạch toán', ...dateColumn },
  { field: 'voucherDate', headerName: 'Ngày chứng từ', ...dateColumn },
  { field: 'transferNo', headerName: 'Số chứng từ', width: 130, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
  { field: 'description', headerName: 'Diễn giải', flex: 1, minWidth: 220 },
  { field: 'fromWarehouses', headerName: 'Kho xuất', width: 150 },
  { field: 'toWarehouses', headerName: 'Kho nhập', width: 150 },
  { field: 'totalAmount', headerName: 'Giá trị chuyển', width: 150, filter: 'agNumberColumnFilter', ...money },
  { field: 'transporterName', headerName: 'Người vận chuyển', width: 200 },
];

const lineColumns: ColDef<StockTransferLine>[] = [
  { field: 'itemCode', headerName: 'Mã hàng', width: 150 },
  { field: 'itemName', headerName: 'Tên hàng', flex: 1, minWidth: 220 },
  { field: 'fromWarehouse', headerName: 'Xuất tại kho', width: 120 },
  { field: 'toWarehouse', headerName: 'Nhập tại kho', width: 120 },
  { field: 'unit', headerName: 'ĐVT', width: 80 },
  { field: 'quantity', headerName: 'Số lượng', width: 110, ...money },
  { field: 'unitPrice', headerName: 'Đơn giá', width: 130, ...money },
  { field: 'amount', headerName: 'Thành tiền', width: 140, ...money },
  { field: 'receiptNo', headerName: 'Số phiếu nhập', width: 140 },
  { field: 'lotNo', headerName: 'Số lô', width: 110 },
  { field: 'expiryDate', headerName: 'Hạn sử dụng', width: 130, valueFormatter: (p) => fmtDate(p.value as string | null) },
];
const lineId = (line: StockTransferLine) => line.id;

function initialPeriod(): PeriodValue {
  const [from, to] = getPeriodRange('monthToDate');
  return { period: 'monthToDate', from, to };
}
const toParams = (value: PeriodValue): PurchaseVoucherListParams => ({
  from: value.from.format(ISO_DATE),
  to: value.to.format(ISO_DATE),
});
const totalOf = (v: Row) => v.totalAmount;

type FormState = { mode: TransferFormMode; id: string | null; draft?: TransferDraft };

/** Kho → Chuyển kho: chuyển hàng qua lại giữa các kho; tổng tồn không đổi nên không tính là nhập, xuất. */
export function TransfersPage() {
  const { message, modal } = useAppApi();
  const { apiRef, selectedId, setSelectedId, stats, visibleIds, gridProps } = useListGrid<Row>(totalOf);
  const [period, setPeriod] = useState<PeriodValue>(initialPeriod);
  const [applied, setApplied] = useState(() => toParams(initialPeriod()));
  const [form, setForm] = useState<FormState | null>(null);

  const list = useTransfers(applied);
  const remove = useDeleteTransfer();
  const selected = list.data?.find((t) => t.id === selectedId);

  const openCreate = () => setForm({ mode: 'create', id: null });
  useHotkey('f9', openCreate, form === null);

  const handleFetch = () => {
    const next = toParams(period);
    if (JSON.stringify(next) === JSON.stringify(applied)) void list.refetch();
    else setApplied(next);
  };

  const handleDuplicate = async () => {
    if (!selected) return;
    const source = await transfersApi.get(selected.id);
    // Số, ngày lấy mới; tham chiếu và phiếu nhập đã chọn không chép theo (số còn lại đã khác).
    setForm({ mode: 'create', id: null, draft: { ...source, referenceNote: '' } });
  };

  const handleDelete = () => {
    if (!selected) return;
    modal.confirm({
      title: 'Xóa phiếu chuyển kho',
      content: `Bạn có chắc muốn xóa phiếu ${selected.transferNo} không? Hàng sẽ trở về kho xuất.`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(selected.id);
          setSelectedId(null);
          message.success('Đã xóa phiếu.');
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không xóa được.');
        }
      },
    });
  };

  const handleExport = () => {
    const api = apiRef.current;
    if (api) exportGrid(api, 'chuyen-kho', 'Danh sách chuyển kho');
  };

  const none = !selected;
  const actions: ToolbarAction[] = [
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, title: 'Thêm phiếu chuyển kho (F9)', onClick: openCreate },
    { key: 'view', label: 'Chi tiết', icon: <EyeOutlined />, disabled: none, onClick: () => selected && setForm({ mode: 'view', id: selected.id }) },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: none, onClick: () => selected && setForm({ mode: 'edit', id: selected.id }) },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, danger: true, disabled: none, onClick: handleDelete },
    { key: 'copy', label: 'Nhân bản', icon: <CopyOutlined />, disabled: none, onClick: () => void handleDuplicate() },
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất bảng đang hiện ra file Excel', onClick: handleExport },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
  ];

  const totalRow = useMemo(
    () => [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}`, totalAmount: stats.sum, lines: [] } as unknown as Row],
    [stats],
  );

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
          onRowDoubleClicked={(event) => event.data && !event.node.rowPinned && setForm({ mode: 'view', id: event.data.id })}
        />
      </div>

      <div className="page-detail-tab">Chi tiết</div>
      <div className="page-detail">
        <DetailGrid<StockTransferLine>
          rows={selected?.lines ?? []}
          columns={lineColumns}
          labelField="itemCode"
          sumFields={['quantity', 'amount']}
          defaultColDef={DETAIL_COL_DEF}
          getRowId={lineId}
        />
      </div>

      {form && (
        <TransferFormModal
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
