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
import type { PurchaseVoucherListParams, StockVoucherRow } from '@foodland/shared';
import { usePurchaseVoucher, VoucherFormModal, type VoucherFormMode } from '@/features/purchasing/purchase-vouchers';
import { ReturnFormModal, type ReturnFormMode } from '@/features/purchasing/purchase-returns';
import { SalesReturnFormModal, type SalesReturnFormMode } from '@/features/sales/sales-returns';
import { DataGrid, useListGrid, withCreator } from '@/shared/grid';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import { PeriodFilterBar, Toolbar, useAppApi, type PeriodValue, type ToolbarAction } from '@/shared/ui';
import { stockIssuesApi } from '../api/stockIssuesApi';
import { stockVouchersApi } from '../api/stockVouchersApi';
import { IssueFormModal, type IssueFormMode, type IssueDraft } from '../components/IssueFormModal';
import { ReceiptFormModal, type ReceiptFormMode } from '../components/ReceiptFormModal';
import { SalesIssueFormModal, type SalesIssueFormMode } from '../components/SalesIssueFormModal';
import type { ReceiptDraft } from '../config/draft';
import { useCancelSalesIssue, useDeleteStockIssue } from '../hooks/useStockIssues';
import { useDeleteStockReceipt, useStockVouchers } from '../hooks/useStockVouchers';
import { exportGrid } from '@/shared/grid/exportGrid';

/**
 * `id` của lưới là `nguồn:id chứng từ`: mỗi nguồn (mua, bán, trả lại, phiếu kho) đánh số riêng nên id gốc có thể trùng nhau.
 * Mở, xóa, chuyển chứng từ thì dùng `docId`.
 */
type Row = StockVoucherRow & { docId: string; totalLabel?: string };
const keyOf = (source: StockVoucherRow['source'], docId: string) => `${source}:${docId}`;
type Line = StockVoucherRow['lines'][number] & { totalLabel?: string };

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

/** Cột theo danh sách "Nhập, xuất kho" của MISA. */
const columns: ColDef<Row>[] = [
  { field: 'postingDate', headerName: 'Ngày hạch toán', ...dateColumn },
  { field: 'voucherDate', headerName: 'Ngày chứng từ', ...dateColumn },
  { field: 'voucherNo', headerName: 'Số chứng từ', width: 130, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
  { field: 'description', headerName: 'Diễn giải', flex: 1, minWidth: 220 },
  { field: 'totalAmount', headerName: 'Tổng tiền', width: 140, filter: 'agNumberColumnFilter', ...money },
  { field: 'person', headerName: 'Người giao/Người nhận', width: 200 },
  { field: 'objectName', headerName: 'Đối tượng', width: 220 },
  // Chỉ có ý nghĩa với phiếu xuất.
  { colId: 'salesVoucher', headerName: 'Đã lập CT bán hàng', width: 160, valueGetter: (p) => (p.data?.source === 'sales' ? 'Đã lập' : '') },
  // [GIẢ ĐỊNH] Phiếu vào sổ kho ngay khi lưu (chưa có thao tác "Ghi sổ" riêng) nên ngày ghi sổ kho = ngày hạch toán.
  { colId: 'stockPosting', headerName: 'Ngày ghi sổ kho', ...dateColumn, valueGetter: (p) => p.data?.postingDate },
  { field: 'typeName', headerName: 'Loại chứng từ', width: 240 },
];

const lineColumns: ColDef<Line>[] = [
  { field: 'itemCode', headerName: 'Mã hàng', width: 150, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
  { field: 'itemName', headerName: 'Tên hàng', flex: 1, minWidth: 220 },
  { field: 'warehouseCode', headerName: 'Kho', width: 100 },
  { field: 'unit', headerName: 'ĐVT', width: 80 },
  { field: 'quantity', headerName: 'Số lượng', width: 110, ...money },
  { field: 'unitPrice', headerName: 'Đơn giá', width: 130, ...money },
  { field: 'amount', headerName: 'Thành tiền', width: 140, ...money },
  { field: 'lotNo', headerName: 'Số lô', width: 110 },
  { field: 'expiryDate', headerName: 'Hạn sử dụng', width: 130, valueFormatter: (p) => fmtDate(p.value as string | null) },
];

function initialPeriod(): PeriodValue {
  const [from, to] = getPeriodRange('monthToDate');
  return { period: 'monthToDate', from, to };
}
const toParams = (value: PeriodValue): PurchaseVoucherListParams => ({
  from: value.from.format(ISO_DATE),
  to: value.to.format(ISO_DATE),
});
const totalOf = (v: Row) => v.totalAmount;

type ReceiptState = { mode: ReceiptFormMode; id: string | null; draft?: ReceiptDraft };
type IssueState = { mode: IssueFormMode; id: string | null; draft?: IssueDraft };

/** Kho → Nhập/xuất kho. Lập trực tiếp: phiếu nhập (3 loại) và phiếu xuất loại Bán hàng, Khác. */
export function StockVouchersPage() {
  const { message, modal } = useAppApi();
  const { apiRef, selectedId, setSelectedId, stats, visibleIds, gridProps } = useListGrid<Row>(totalOf);
  const [period, setPeriod] = useState<PeriodValue>(initialPeriod);
  const [applied, setApplied] = useState(() => toParams(initialPeriod()));
  const [receipt, setReceipt] = useState<ReceiptState | null>(null);
  const [issue, setIssue] = useState<IssueState | null>(null);
  const [purchase, setPurchase] = useState<{ mode: VoucherFormMode; id: string | null } | null>(null);

  const list = useStockVouchers(applied);
  const rows = useMemo<Row[]>(() => (list.data ?? []).map((v) => ({ ...v, id: keyOf(v.source, v.id), docId: v.id })), [list.data]);
  const [sales, setSales] = useState<{ mode: SalesIssueFormMode; id: string | null } | null>(null);
  const [returned, setReturned] = useState<{ mode: ReturnFormMode; id: string | null } | null>(null);
  const [salesReturn, setSalesReturn] = useState<{ mode: SalesReturnFormMode; id: string | null } | null>(null);
  const purchaseRecord = usePurchaseVoucher(purchase?.id ?? null);
  const remove = useDeleteStockReceipt();
  const removeIssue = useDeleteStockIssue();
  const cancelSalesIssue = useCancelSalesIssue();
  const selected = rows.find((v) => v.id === selectedId);
  const closed = receipt === null && issue === null && purchase === null && sales === null && returned === null && salesReturn === null;

  const openCreate = () => setReceipt({ mode: 'create', id: null });
  // Phiếu xuất mới mở ở loại 1 Bán hàng như MISA; đổi loại ở ô loại phiếu xuất.
  const openCreateIssue = () => setSales({ mode: 'create', id: null });
  useHotkey('f9', openCreate, closed);

  const open = (row: Row, mode: 'view' | 'edit') => {
    if (row.source === 'purchase') setPurchase({ mode, id: row.docId });
    else if (row.source === 'sales') setSales({ mode, id: row.docId });
    else if (row.source === 'purchaseReturn') setReturned({ mode, id: row.docId });
    else if (row.source === 'salesReturn') setSalesReturn({ mode, id: row.docId });
    else if (row.source === 'issue') setIssue({ mode, id: row.docId });
    else setReceipt({ mode, id: row.docId });
  };

  const idsOf = (source: StockVoucherRow['source']) => {
    const byKey = new Map(rows.map((v) => [v.id, v]));
    return visibleIds().flatMap((key) => {
      const v = byKey.get(key);
      return v?.source === source ? [v.docId] : [];
    });
  };

  const handleFetch = () => {
    const next = toParams(period);
    if (JSON.stringify(next) === JSON.stringify(applied)) void list.refetch();
    else setApplied(next);
  };

  const handleDuplicate = async () => {
    if (!selected) return;
    if (selected.source === 'issue') {
      const source = await stockIssuesApi.get(selected.docId);
      // Số, ngày chứng từ lấy mới; tham chiếu và phiếu nhập đã chọn không chép theo.
      setIssue({ mode: 'create', id: null, draft: { ...source, referenceNote: '' } });
      return;
    }
    const source = await stockVouchersApi.get(selected.docId);
    // Số và ngày chứng từ lấy mới; tham chiếu không chép theo.
    setReceipt({ mode: 'create', id: null, draft: { ...source, referenceNote: '' } });
  };

  const handleDelete = () => {
    if (!selected) return;
    modal.confirm({
      title: selected.source === 'issue' || selected.source === 'sales' ? 'Xóa phiếu xuất kho' : 'Xóa phiếu nhập kho',
      content:
        selected.source === 'sales'
          ? `Bạn có chắc muốn xóa phiếu ${selected.voucherNo} không? Hàng đã xuất sẽ trả lại tồn; chứng từ bán hàng vẫn giữ, chuyển về "Chưa xuất".`
          : `Bạn có chắc muốn xóa phiếu ${selected.voucherNo} không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          if (selected.source === 'issue') await removeIssue.mutateAsync(selected.docId);
          else if (selected.source === 'sales') await cancelSalesIssue.mutateAsync(selected.docId);
          else await remove.mutateAsync(selected.docId);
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
    if (api) exportGrid(api, 'nhap-xuat-kho', 'Danh sách nhập, xuất kho');
  };

  const none = !selected;
  // Phiếu sinh từ chứng từ mua, trả lại thì sửa, xóa ở chứng từ đó. Phiếu xuất bán hàng lập, sửa, xóa được ngay ở Kho.
  const notOwn = none || (selected.source !== 'receipt' && selected.source !== 'issue' && selected.source !== 'sales');
  // Nhân bản không áp dụng cho phiếu xuất bán hàng: mỗi chứng từ bán chỉ có một phiếu xuất.
  const noCopy = notOwn || selected.source === 'sales';
  const ownHint =
    selected?.source === 'purchase'
      ? 'Phiếu nhập mua hàng: sửa, xóa tại Mua hàng'
      : selected?.source === 'purchaseReturn'
        ? 'Phiếu xuất trả hàng: sửa, xóa tại Mua hàng → Trả lại hàng mua'
        : selected?.source === 'salesReturn'
          ? 'Phiếu nhập hàng bán trả lại: sửa, xóa tại Bán hàng → Trả lại hàng bán'
          : undefined;
  const actions: ToolbarAction[] = [
    {
      key: 'add',
      label: 'Thêm',
      icon: <PlusOutlined />,
      title: 'Thêm phiếu nhập (F9)',
      onClick: openCreate,
      menu: [
        { key: 'receipt', label: 'Phiếu nhập kho (F9)', onClick: openCreate },
        { key: 'issue', label: 'Phiếu xuất kho', onClick: openCreateIssue },
      ],
    },
    { key: 'view', label: 'Chi tiết', icon: <EyeOutlined />, disabled: none, onClick: () => selected && open(selected, 'view') },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, title: ownHint, disabled: notOwn, onClick: () => selected && open(selected, 'edit') },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, title: ownHint, danger: true, disabled: notOwn, onClick: handleDelete },
    { key: 'copy', label: 'Nhân bản', icon: <CopyOutlined />, title: ownHint ?? (selected?.source === 'sales' ? 'Mỗi chứng từ bán chỉ có một phiếu xuất' : undefined), disabled: noCopy, onClick: () => void handleDuplicate() },
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất bảng đang hiện ra file Excel', onClick: handleExport },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
  ];

  const totalRow = useMemo(
    () => [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}`, totalAmount: stats.sum, lines: [] } as unknown as Row],
    [stats],
  );
  const lines: Line[] = selected?.lines ?? [];
  const lineTotal = [
    {
      id: '__total__',
      totalLabel: `Số dòng = ${lines.length}`,
      quantity: lines.reduce((sum, l) => sum + l.quantity, 0),
      amount: lines.reduce((sum, l) => sum + l.amount, 0),
    } as unknown as Line,
  ];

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
          onRowDoubleClicked={(event) => event.data && !event.node.rowPinned && open(event.data, 'view')}
        />
      </div>

      <div className="page-detail-tab">Chi tiết</div>
      <div className="page-detail">
        <DataGrid<Line>
          rowData={lines}
          columnDefs={lineColumns}
          defaultColDef={DETAIL_COL_DEF}
          getRowId={(p) => p.data.id}
          pinnedBottomRowData={lineTotal}
        />
      </div>

      {receipt && (
        <ReceiptFormModal
          mode={receipt.mode}
          id={receipt.id}
          draft={receipt.draft}
          ids={idsOf('receipt')}
          onNavigate={(id) => {
            setSelectedId(keyOf('receipt', id));
            setReceipt((current) => current && { mode: current.mode, id });
          }}
          onModeChange={(mode) =>
            setReceipt((current) => current && { mode, id: mode === 'create' ? null : current.id })
          }
          onClose={() => setReceipt(null)}
        />
      )}
      {issue && (
        <IssueFormModal
          mode={issue.mode}
          id={issue.id}
          draft={issue.draft}
          ids={idsOf('issue')}
          onNavigate={(id) => {
            setSelectedId(keyOf('issue', id));
            setIssue((current) => current && { mode: current.mode, id });
          }}
          onModeChange={(mode) => setIssue((current) => current && { mode, id: mode === 'create' ? null : current.id })}
          onSwitchType={() => {
            setIssue(null);
            setSales({ mode: 'create', id: null });
          }}
          onClose={() => setIssue(null)}
        />
      )}
      {sales && (
        <SalesIssueFormModal
          mode={sales.mode}
          id={sales.id}
          ids={idsOf('sales')}
          onSwitchType={() => {
            setSales(null);
            setIssue({ mode: 'create', id: null });
          }}
          onNavigate={(id) => {
            setSelectedId(keyOf('sales', id));
            setSales((current) => current && { ...current, id });
          }}
          onModeChange={(mode) => setSales((current) => current && { mode, id: mode === 'create' ? null : current.id })}
          onClose={() => setSales(null)}
        />
      )}
      {salesReturn && (
        <SalesReturnFormModal
          mode={salesReturn.mode}
          id={salesReturn.id}
          ids={idsOf('salesReturn')}
          onNavigate={(id) => {
            setSelectedId(keyOf('salesReturn', id));
            setSalesReturn((current) => current && { ...current, id });
          }}
          onModeChange={(mode) => setSalesReturn((current) => current && { mode, id: mode === 'create' ? null : current.id })}
          onClose={() => setSalesReturn(null)}
        />
      )}
      {returned && (
        <ReturnFormModal
          mode={returned.mode}
          id={returned.id}
          ids={idsOf('purchaseReturn')}
          onNavigate={(id) => {
            setSelectedId(keyOf('purchaseReturn', id));
            setReturned((current) => current && { ...current, id });
          }}
          onModeChange={(mode) => setReturned((current) => current && { mode, id: mode === 'create' ? null : current.id })}
          onClose={() => setReturned(null)}
        />
      )}
      {purchase && (
        <VoucherFormModal
          mode={purchase.mode}
          record={purchaseRecord.data}
          loading={purchaseRecord.isFetching}
          ids={idsOf('purchase')}
          onNavigate={(id) => {
            setSelectedId(keyOf('purchase', id));
            setPurchase((current) => current && { ...current, id });
          }}
          onModeChange={(mode) =>
            setPurchase((current) => current && { mode, id: mode === 'create' ? null : current.id })
          }
          onClose={() => setPurchase(null)}
        />
      )}
    </div>
  );
}
