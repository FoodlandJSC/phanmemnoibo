import { useMemo, useState } from 'react';
import {
  AuditOutlined,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  FileExcelOutlined,
  FilterOutlined,
  PlusCircleOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import { type CashKind, type CashListParams, type CashListRow, type CashMethod, type CashVoucher } from '@foodland/shared';
import { useBankAccounts } from '@/features/catalog/bank-accounts';
import { DocViewer, type ViewedDoc } from '@/features/vouchers/doc-viewer';
import { DataGrid, useListGrid } from '@/shared/grid';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { downloadCsv } from '@/shared/lib/download';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import { PeriodFilterBar, Select, Toolbar, useAppApi, type PeriodValue, type ToolbarAction } from '@/shared/ui';
import { cashApi } from '../api/cashApi';
import { CASH_DIALOG_LABEL, CashActionDialog, type CashDialogKey } from '../components/CashActionDialog';
import { BankTransferFormModal, type BankTransferFormMode } from '../components/BankTransferFormModal';
import { CashVoucherFormModal, type CashFormMode } from '../components/CashVoucherFormModal';
import { useDeleteBankTransfer } from '../hooks/useBankTransfers';
import { useCashBalance, useCashList, useDeleteCash } from '../hooks/useCash';

type Row = CashListRow & { totalLabel?: string; summary?: string };
type DetailLine = CashListRow['lines'][number] & { totalLabel?: string };

type StatusFilter = 'all' | 'unposted' | 'posted';
const STATUS_OPTIONS = [
  { value: 'all', label: 'Tất cả' },
  { value: 'unposted', label: 'Chưa ghi sổ' },
  { value: 'posted', label: 'Đã ghi sổ' },
];
const KIND_OPTIONS = [
  { value: 'all', label: 'Tất cả' },
  { value: 'receipt', label: 'Phiếu thu' },
  { value: 'payment', label: 'Phiếu chi' },
];

const GRID_DEFAULT_COL_DEF: ColDef = {};
const DETAIL_COL_DEF: ColDef = { filter: false, floatingFilter: false };

const dateColumn = {
  cellDataType: 'dateString',
  valueFormatter: (p) => fmtDate(p.value as string | null),
  width: 130,
  cellStyle: { textAlign: 'center' },
  headerClass: 'header-center',
} satisfies ColDef<Row>;

/** Cột theo danh sách "Thu, chi tiền" của MISA. */
const cashColumns: ColDef<Row>[] = [
  { field: 'postingDate', headerName: 'Ngày hạch toán', ...dateColumn },
  { field: 'voucherDate', headerName: 'Ngày chứng từ', ...dateColumn },
  { field: 'voucherNo', headerName: 'Số chứng từ', width: 130, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
  { field: 'partnerName', headerName: 'Đối tượng', width: 220 },
  { field: 'description', headerName: 'Diễn giải', width: 320, valueFormatter: (p) => p.data?.summary ?? (p.value as string) },
  { field: 'amount', headerName: 'Số tiền', width: 140, type: 'rightAligned', filter: 'agNumberColumnFilter', valueFormatter: (p) => fmtNumber(p.value as number | null) },
  { field: 'reasonLabel', headerName: 'Lý do thu/chi', width: 190 },
  // Chưa có "Ghi sổ" nên cột ngày ghi sổ quỹ để trống.
  { colId: 'posted', headerName: 'Ngày ghi sổ quỹ', width: 140, valueGetter: () => '' },
  { colId: 'type', headerName: 'Loại chứng từ', width: 140, valueGetter: (p) => p.data?.docLabel ?? '' },
  { colId: 'cukcuk', headerName: 'Số chứng từ CUKCUK', flex: 1, minWidth: 180, valueGetter: () => '' },
];

/** Cột danh sách "Thu, chi tiền" của Ngân hàng theo ảnh MISA 07/12/2026. */
const bankColumns: ColDef<Row>[] = [
  { field: 'postingDate', headerName: 'Ngày hạch toán', ...dateColumn },
  { field: 'voucherNo', headerName: 'Số chứng từ', width: 130, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
  { field: 'bankAccountNo', headerName: 'Số tài khoản NH', width: 170 },
  { field: 'partnerName', headerName: 'Đối tượng', width: 240 },
  { field: 'description', headerName: 'Diễn giải', width: 330, valueFormatter: (p) => p.data?.summary ?? (p.value as string) },
  { field: 'amount', headerName: 'Số tiền', width: 140, type: 'rightAligned', filter: 'agNumberColumnFilter', valueFormatter: (p) => fmtNumber(p.value as number | null) },
  { field: 'reasonLabel', headerName: 'Lý do thu/chi', width: 170 },
  { colId: 'type', headerName: 'Loại chứng từ', width: 150, valueGetter: (p) => p.data?.docLabel ?? '' },
  { colId: 'cukcuk', headerName: 'Số chứng từ CUKCUK', flex: 1, minWidth: 180, valueGetter: () => '' },
];

const detailColumns: ColDef<DetailLine>[] = [
  { field: 'description', headerName: 'Diễn giải', width: 320, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
  { field: 'debitAccount', headerName: 'TK Nợ', width: 100 },
  { field: 'creditAccount', headerName: 'TK Có', width: 100 },
  { field: 'amount', headerName: 'Số tiền', width: 140, type: 'rightAligned', valueFormatter: (p) => fmtNumber(p.value as number | null) },
  { field: 'partnerCode', headerName: 'Đối tượng', width: 130 },
  { field: 'partnerName', headerName: 'Tên đối tượng', flex: 1, minWidth: 200 },
];

function initialPeriod(): PeriodValue {
  const [from, to] = getPeriodRange('thisMonth');
  return { period: 'thisMonth', from, to };
}
const toParams = (value: PeriodValue, method: CashMethod, bankAccountId: string): CashListParams => ({
  from: value.from.format(ISO_DATE),
  to: value.to.format(ISO_DATE),
  method,
  bankAccountId: bankAccountId || null,
});
// Chuyển tiền nội bộ không tính vào tổng số tiền của danh sách.
const amountOf = (row: Row) => (row.source === 'bankTransfer' ? 0 : row.amount);

type FormState = { mode: CashFormMode; id: string | null; kind: CashKind; draft?: CashVoucher };

/** Các loại phiếu của nút "Thêm", theo danh sách xổ xuống của MISA (Trả lương chưa làm: MISA đang không dùng Tiền lương). */
const ADD_ITEMS: CashDialogKey[] = ['receipt', 'collect', 'collect-batch', 'payment', 'pay', 'tax', 'insurance'];
/** Ngân hàng có thêm Chuyển tiền nội bộ. */
const BANK_ADD_ITEMS: CashDialogKey[] = [...ADD_ITEMS, 'transfer'];

/**
 * Quỹ → Thu/chi tiền (tiền mặt), cũng dùng cho Ngân hàng → Thu/chi tiền (tiền gửi) vì chỉ khác TK tiền.
 * Nút "Thêm" và các mục menu trái chỉ mở hộp thoại, không làm đổi lưới này.
 */
export function CashPage({ method = 'cash' }: { method?: CashMethod }) {
  const { message, modal } = useAppApi();
  const { apiRef, selectedId, setSelectedId, stats, visibleIds, gridProps } = useListGrid<Row>(amountOf);
  const [period, setPeriod] = useState<PeriodValue>(initialPeriod);
  const [status, setStatus] = useState<StatusFilter>('all');
  const [kind, setKind] = useState<CashKind | 'all'>('all');
  const [bankAccountId, setBankAccountId] = useState('');
  const bankAccounts = useBankAccounts();
  const [applied, setApplied] = useState(() => ({ params: toParams(initialPeriod(), method, ''), status: 'all' as StatusFilter, kind: 'all' as CashKind | 'all' }));
  const [form, setForm] = useState<FormState | null>(null);
  const [dialog, setDialog] = useState<CashDialogKey | null>(null);
  const [doc, setDoc] = useState<ViewedDoc | null>(null);
  const [transfer, setTransfer] = useState<{ mode: BankTransferFormMode; id: string } | null>(null);
  const removeTransfer = useDeleteBankTransfer();

  const list = useCashList(applied.params);
  const balance = useCashBalance(method, applied.params.bankAccountId);
  const remove = useDeleteCash();

  const rows = useMemo<Row[]>(
    () =>
      applied.status === 'posted'
        ? []
        : (list.data ?? []).filter((r) => applied.kind === 'all' || r.kind === applied.kind),
    [list.data, applied],
  );
  const selected = rows.find((r) => r.id === selectedId);
  const own = selected?.source === 'cash';
  const ownTransfer = selected?.source === 'bankTransfer';

  const open = (mode: CashFormMode, row?: Row) => {
    if (!row || row.source === 'cash') setForm({ mode, id: row?.id ?? null, kind: row?.kind ?? 'receipt' });
    else if (row.source === 'bankTransfer') setTransfer({ mode, id: row.id });
    else setDoc({ kind: row.source, id: row.id, mode } as ViewedDoc);
  };
  useHotkey('f9', () => setDialog('receipt'), form === null && dialog === null && doc === null);

  const handleFetch = () => {
    const next = { params: toParams(period, method, bankAccountId), status, kind };
    if (JSON.stringify(next.params) === JSON.stringify(applied.params)) void list.refetch();
    setApplied(next);
  };

  const handleDelete = () => {
    if (!selected || !(own || ownTransfer)) return;
    modal.confirm({
      title: `Xóa ${selected.docLabel.toLowerCase()}`,
      content: `Bạn có chắc muốn xóa phiếu ${selected.voucherNo} không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await (ownTransfer ? removeTransfer : remove).mutateAsync(selected.id);
          setSelectedId(null);
          message.success('Đã xóa phiếu.');
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không xóa được.');
        }
      },
    });
  };

  const handleDuplicate = async () => {
    if (!selected || !own) return;
    const source = await cashApi.get(selected.id);
    setForm({ mode: 'create', id: null, kind: source.kind, draft: source });
  };

  const none = !selected;
  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');
  const ownHint = selected && !own ? 'Phiếu sinh kèm chứng từ khác: sửa, xóa ở chứng từ đó' : undefined;
  const actions: ToolbarAction[] = [
    {
      key: 'add',
      label: 'Thêm',
      icon: <PlusCircleOutlined />,
      title: 'Thêm (F9: phiếu thu)',
      menu: (method === 'bank' ? BANK_ADD_ITEMS : ADD_ITEMS).map((key) => ({ key, label: CASH_DIALOG_LABEL[key], onClick: () => setDialog(key) })),
    },
    { key: 'view', label: 'Chi tiết', icon: <EyeOutlined />, disabled: none, onClick: () => open('view', selected) },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, title: ownHint, disabled: none || !(own || ownTransfer), onClick: () => open('edit', selected) },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, title: ownHint, danger: true, disabled: none || !(own || ownTransfer), onClick: handleDelete },
    { key: 'copy', label: 'Nhân bản', icon: <CopyOutlined />, title: ownHint, disabled: none || !own, onClick: () => void handleDuplicate() },
    { key: 'post', label: 'Ghi sổ', icon: <AuditOutlined />, disabled: none, onClick: notReady },
    { key: 'unpost', label: 'Bỏ ghi', icon: <UndoOutlined />, disabled: none, onClick: notReady },
    {
      key: 'export',
      label: 'Xuất excel',
      icon: <FileExcelOutlined />,
      title: 'Xuất file CSV (mở được bằng Excel)',
      onClick: () => apiRef.current && downloadCsv('thu-chi-tien', apiRef.current.getDataAsCsv({ skipPinnedBottom: true }) ?? ''),
    },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
  ];

  const totalRow = useMemo(() => {
    const sum = (k: CashKind) => rows.filter((r) => r.kind === k && r.source !== 'bankTransfer').reduce((total, r) => total + r.amount, 0);
    return [
      {
        id: '__total__',
        totalLabel: `Số dòng = ${stats.count}`,
        summary: `Tổng thu: ${fmtNumber(sum('receipt'))} · Tổng chi: ${fmtNumber(sum('payment'))}`,
        amount: stats.sum,
        lines: [],
      } as unknown as Row,
    ];
  }, [rows, stats]);
  const detailLines: DetailLine[] = selected?.lines ?? [];
  const detailTotal = [
    {
      id: '__total__',
      totalLabel: `Số dòng = ${detailLines.length}`,
      amount: detailLines.reduce((sum, l) => sum + l.amount, 0),
    } as unknown as DetailLine,
  ];

  return (
    <div className="page">
      <Toolbar
        actions={actions}
        extra={
          <span className="cash-balance">
            {method === 'cash' ? 'Tồn quỹ đến hiện tại' : 'Tổng số dư tiền gửi'} <b>{fmtNumber(balance.data ?? 0)} VND</b>
          </span>
        }
      />
      <PeriodFilterBar value={period} onChange={setPeriod} onFetch={handleFetch} loading={list.isFetching}>
        {method === 'bank' && (
          <>
            <label>TK ngân hàng</label>
            <Select
              size="small"
              style={{ width: 200 }}
              value={bankAccountId}
              options={[{ value: '', label: '<<Tất cả>>' }, ...(bankAccounts.data ?? []).map((a) => ({ value: a.id, label: a.accountNumber }))]}
              onChange={setBankAccountId}
            />
          </>
        )}
        <label>Trạng thái</label>
        <Select size="small" style={{ width: 130 }} value={status} options={STATUS_OPTIONS} onChange={setStatus} />
        <label>Loại</label>
        <Select size="small" style={{ width: 130 }} value={kind} options={KIND_OPTIONS} onChange={setKind} />
      </PeriodFilterBar>
      <div className="page-grid">
        <DataGrid<Row>
          {...gridProps}
          rowData={rows}
          columnDefs={method === 'bank' ? bankColumns : cashColumns}
          defaultColDef={GRID_DEFAULT_COL_DEF}
          pinnedBottomRowData={totalRow}
          loading={list.isFetching}
          onRowDoubleClicked={(event) => event.data && !event.node.rowPinned && open('view', event.data)}
        />
      </div>

      <div className="page-detail-tab">Chi tiết</div>
      <div className="page-detail">
        <DataGrid<DetailLine>
          rowData={detailLines}
          columnDefs={detailColumns}
          defaultColDef={DETAIL_COL_DEF}
          getRowId={(p) => p.data.id}
          pinnedBottomRowData={detailTotal}
        />
      </div>

      {form && (
        <CashVoucherFormModal
          mode={form.mode}
          id={form.id}
          kind={form.kind}
          method={method}
          draft={form.draft}
          ids={visibleIds()}
          onNavigate={(id) => {
            setSelectedId(id);
            setForm((current) => current && { ...current, id });
          }}
          onModeChange={(mode) => setForm((current) => current && { ...current, mode, id: mode === 'create' ? null : current.id, draft: undefined })}
          onClose={() => setForm(null)}
        />
      )}
      <CashActionDialog dialog={dialog} method={method} onClose={() => setDialog(null)} />
      {transfer && (
        <BankTransferFormModal
          mode={transfer.mode}
          id={transfer.id}
          ids={visibleIds()}
          onNavigate={(id) => {
            setSelectedId(id);
            setTransfer((current) => current && { ...current, id });
          }}
          onModeChange={(mode) => setTransfer((current) => current && { ...current, mode })}
          onClose={() => setTransfer(null)}
        />
      )}
      <DocViewer doc={doc} onChange={setDoc} onClose={() => setDoc(null)} />
    </div>
  );
}
