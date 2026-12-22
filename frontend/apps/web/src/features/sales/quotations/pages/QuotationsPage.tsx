import { useMemo, useState } from 'react';
import { CopyOutlined, DeleteOutlined, EditOutlined, EyeOutlined, FileExcelOutlined, FilterOutlined, MailOutlined, PlusOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import { computeQuotationTotals, type Quotation, type QuotationListParams } from '@foodland/shared';
import { DataGrid, useListGrid, withCreator } from '@/shared/grid';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { fmtDate, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import { PeriodFilterBar, Toolbar, useAppApi, type PeriodValue, type ToolbarAction } from '@/shared/ui';
import { QuotationFormModal, type QuotationFormMode } from '../components/QuotationFormModal';
import { quotationColumns, quotationTotalRow, type QuotationLineRow } from '../config/lineColumns';
import { useDeleteQuotation, useQuotations } from '../hooks/useQuotations';
import { exportGrid } from '@/shared/grid/exportGrid';

type Row = Quotation & { totalLabel?: string };

const GRID_DEFAULT_COL_DEF: ColDef = {};
const DETAIL_COL_DEF: ColDef = { filter: false, floatingFilter: false };
const LINE_COLUMNS = quotationColumns({ editable: false });

const dateColumn = {
  cellDataType: 'dateString',
  valueFormatter: (p) => fmtDate(p.value as string | null),
  width: 140,
  cellStyle: { textAlign: 'center' },
  headerClass: 'header-center',
} satisfies ColDef<Row>;

/** Cột theo danh sách "Báo giá" của MISA. */
const columns: ColDef<Row>[] = [
  { field: 'quoteDate', headerName: 'Ngày báo giá', ...dateColumn },
  { field: 'quoteNo', headerName: 'Số báo giá', width: 130, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
  { field: 'validUntil', headerName: 'Hiệu lực đến', ...dateColumn },
  { field: 'customerName', headerName: 'Khách hàng', width: 260 },
  { field: 'address', headerName: 'Địa chỉ', width: 260 },
  { field: 'taxCode', headerName: 'Mã số thuế', width: 140 },
  { field: 'note', headerName: 'Ghi chú', flex: 1, minWidth: 200 },
];

function initialPeriod(): PeriodValue {
  const [from, to] = getPeriodRange('monthToDate');
  return { period: 'monthToDate', from, to };
}
const toParams = (value: PeriodValue): QuotationListParams => ({
  from: value.from.format(ISO_DATE),
  to: value.to.format(ISO_DATE),
});
const payableOf = (q: Row) => computeQuotationTotals(q.lines).payableAmount;

type FormState = { mode: QuotationFormMode; id: string | null; draft?: Quotation };

/** Bán hàng → Báo giá: danh sách báo giá, dưới là dòng hàng của báo giá đang chọn. */
export function QuotationsPage() {
  const { message, modal } = useAppApi();
  const { apiRef, selectedId, setSelectedId, stats, visibleIds, gridProps } = useListGrid<Row>(payableOf);
  const [period, setPeriod] = useState<PeriodValue>(initialPeriod);
  const [applied, setApplied] = useState(() => toParams(initialPeriod()));
  const [form, setForm] = useState<FormState | null>(null);

  const list = useQuotations(applied);
  const remove = useDeleteQuotation();
  const rows: Row[] = list.data ?? [];
  const selected = rows.find((q) => q.id === selectedId);

  const open = (mode: QuotationFormMode, id: string | null = null, draft?: Quotation) => setForm({ mode, id, draft });
  useHotkey('f9', () => open('create'), form === null);

  const handleFetch = () => {
    const next = toParams(period);
    if (JSON.stringify(next) === JSON.stringify(applied)) void list.refetch();
    else setApplied(next);
  };

  const handleDelete = () => {
    if (!selected) return;
    modal.confirm({
      title: 'Xóa báo giá',
      content: `Bạn có chắc muốn xóa báo giá ${selected.quoteNo} không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(selected.id);
          setSelectedId(null);
          message.success('Đã xóa báo giá.');
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không xóa được.');
        }
      },
    });
  };

  const handleExport = () => {
    const api = apiRef.current;
    if (api) exportGrid(api, 'bao-gia', 'Danh sách báo giá');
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

  const totalRow = useMemo(
    () => [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}`, lines: [] } as unknown as Row],
    [stats],
  );
  const detailLines: QuotationLineRow[] = selected?.lines ?? [];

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

      <div className="page-detail-tab">Chi tiết</div>
      <div className="page-detail">
        <DataGrid<QuotationLineRow>
          rowData={detailLines}
          columnDefs={LINE_COLUMNS}
          defaultColDef={DETAIL_COL_DEF}
          getRowId={(p) => p.data.id}
          pinnedBottomRowData={quotationTotalRow(detailLines)}
        />
      </div>

      {form && (
        <QuotationFormModal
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
