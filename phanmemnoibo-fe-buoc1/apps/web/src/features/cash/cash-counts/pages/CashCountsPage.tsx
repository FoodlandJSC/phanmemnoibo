import { useMemo, useState } from 'react';
import { DeleteOutlined, EyeOutlined, FileExcelOutlined, FilterOutlined, MessageOutlined, PlusOutlined, QuestionCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import type { CashCount } from '@foodland/shared';
import { DataGrid, useListGrid } from '@/shared/grid';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { downloadCsv } from '@/shared/lib/download';
import { fmtDate } from '@/shared/lib/format';
import { Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import { CashCountFlow } from '../components/CashCountFlow';
import { denominationColumns, denominationTotalRow, type DenominationRow } from '../config/denominationColumns';
import { useCashCounts, useDeleteCashCount } from '../hooks/useCashCounts';

type Row = CashCount & { totalLabel?: string };

const GRID_DEFAULT_COL_DEF: ColDef = {};
const DETAIL_COL_DEF: ColDef = { filter: false, floatingFilter: false };
const DETAIL_COLUMNS = denominationColumns(false);

const dateColumn = {
  cellDataType: 'dateString',
  valueFormatter: (p) => fmtDate(p.value as string | null),
  width: 130,
  cellStyle: { textAlign: 'center' },
  headerClass: 'header-center',
} satisfies ColDef<Row>;

/** Cột theo danh sách "Kiểm kê" của Quỹ trong MISA. */
const columns: ColDef<Row>[] = [
  { field: 'countDate', headerName: 'Ngày', ...dateColumn },
  { field: 'countTime', headerName: 'Giờ', width: 100 },
  { field: 'countNo', headerName: 'Số', width: 130, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
  { field: 'toDate', headerName: 'Kiểm kê đến ngày', ...dateColumn, width: 160 },
  { field: 'currencyCode', headerName: 'Loại tiền', width: 110 },
  { field: 'purpose', headerName: 'Mục đích', flex: 1, minWidth: 240 },
  { field: 'conclusion', headerName: 'Kết luận', width: 240 },
  {
    colId: 'resolved',
    headerName: 'Đã xử lý',
    width: 120,
    valueGetter: (p) => (p.node?.rowPinned ? '' : p.data?.isResolved ? 'Có' : 'Không'),
    cellStyle: { textAlign: 'center' },
    headerClass: 'header-center',
  },
];

type FlowState = { mode: 'new' } | { mode: 'view'; id: string };

/** Quỹ → Kiểm kê: danh sách biên bản kiểm kê quỹ, phía dưới là mệnh giá của biên bản đang chọn. */
export function CashCountsPage() {
  const { message, modal } = useAppApi();
  const list = useCashCounts();
  const remove = useDeleteCashCount();
  const { apiRef, selectedId, setSelectedId, stats, visibleIds, gridProps } = useListGrid<Row>();
  const [flow, setFlow] = useState<FlowState | null>(null);

  const selected = list.data?.find((c) => c.id === selectedId);
  const totalRow = useMemo(() => [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}` } as Row], [stats.count]);
  const detail = selected?.denominations ?? [];

  const openCreate = () => setFlow({ mode: 'new' });
  useHotkey('f9', openCreate, flow === null);

  const handleDelete = () => {
    if (!selected) return;
    modal.confirm({
      title: 'Xóa biên bản kiểm kê quỹ',
      content: `Bạn có chắc muốn xóa "${selected.countNo}" không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(selected.id);
          setSelectedId(null);
          message.success('Đã xóa biên bản.');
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
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, danger: true, disabled: none, onClick: handleDelete },
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, title: 'Tải lại danh sách', onClick: () => void list.refetch() },
    {
      key: 'export',
      label: 'Xuất excel',
      icon: <FileExcelOutlined />,
      title: 'Xuất file CSV (mở được bằng Excel)',
      onClick: () => apiRef.current && downloadCsv('kiem-ke-quy', apiRef.current.getDataAsCsv({ skipPinnedBottom: true }) ?? ''),
    },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
    { key: 'feedback', label: 'Góp ý', icon: <MessageOutlined />, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
  ];

  return (
    <div className="page">
      <Toolbar actions={actions} />
      <div className="page-grid">
        <DataGrid<Row>
          {...gridProps}
          rowData={list.data ?? []}
          columnDefs={columns}
          defaultColDef={GRID_DEFAULT_COL_DEF}
          pinnedBottomRowData={totalRow}
          loading={list.isFetching}
          onRowDoubleClicked={(event) => event.data && !event.node.rowPinned && setFlow({ mode: 'view', id: event.data.id })}
        />
      </div>

      <div className="page-detail-tab">Chi tiết</div>
      <div className="page-detail">
        <DataGrid<DenominationRow>
          rowData={detail}
          columnDefs={DETAIL_COLUMNS}
          defaultColDef={DETAIL_COL_DEF}
          getRowId={(p) => p.data.id}
          pinnedBottomRowData={denominationTotalRow(detail)}
        />
      </div>

      {flow && (
        <CashCountFlow
          key={flow.mode === 'new' ? 'new' : flow.id}
          initial={flow.mode === 'new' ? { mode: 'new' } : { mode: 'view', id: flow.id }}
          ids={visibleIds()}
          onNavigate={setSelectedId}
          onClose={() => setFlow(null)}
        />
      )}
    </div>
  );
}
