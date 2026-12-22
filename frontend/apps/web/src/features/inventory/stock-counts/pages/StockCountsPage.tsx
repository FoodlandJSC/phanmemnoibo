import { useMemo, useState } from 'react';
import {
  DeleteOutlined,
  EyeOutlined,
  FileExcelOutlined,
  FilterOutlined,
  MessageOutlined,
  PlusOutlined,
  QuestionCircleOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import type { StockCount } from '@foodland/shared';
import { useAllWarehouses } from '@/features/catalog/warehouses';
import { DataGrid, useListGrid, withCreator } from '@/shared/grid';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { fmtDate } from '@/shared/lib/format';
import { Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import { StockCountFormModal, type CountFormMode } from '../components/StockCountFormModal';
import { buildCountColumns, countTotalRow, type CountLineRow } from '../config/lineColumns';
import { useDeleteStockCount, useStockCounts } from '../hooks/useStockCounts';
import { exportGrid } from '@/shared/grid/exportGrid';

type Row = StockCount & { totalLabel?: string };

const GRID_DEFAULT_COL_DEF: ColDef = {};
const DETAIL_COL_DEF: ColDef = { filter: false, floatingFilter: false };

const dateColumn = {
  cellDataType: 'dateString',
  valueFormatter: (p) => fmtDate(p.value as string | null),
  width: 150,
  cellStyle: { textAlign: 'center' },
  headerClass: 'header-center',
} satisfies ColDef<Row>;

/** Kho → Kiểm kê: danh sách bảng kiểm kê, phía dưới là vật tư của bảng đang chọn. */
export function StockCountsPage() {
  const { message, modal } = useAppApi();
  const list = useStockCounts();
  const warehouses = useAllWarehouses();
  const remove = useDeleteStockCount();
  const { apiRef, selectedId, setSelectedId, stats, visibleIds, gridProps } = useListGrid<Row>();
  const [form, setForm] = useState<{ mode: CountFormMode; id?: string } | null>(null);

  const selected = list.data?.find((c) => c.id === selectedId);
  const warehouseName = useMemo(() => {
    const names = new Map((warehouses.data ?? []).map((w) => [w.code, w.name]));
    return (code: string) => names.get(code) ?? code;
  }, [warehouses.data]);

  const columns = useMemo<ColDef<Row>[]>(
    () => [
      { field: 'countDate', headerName: 'Ngày', ...dateColumn },
      { field: 'countTime', headerName: 'Giờ', width: 100 },
      { field: 'countNo', headerName: 'Số', width: 130, valueFormatter: (p) => p.data?.totalLabel ?? p.value },
      {
        colId: 'warehouse',
        headerName: 'Tên kho',
        width: 170,
        valueGetter: (p) =>
          p.node?.rowPinned ? '' : p.data?.warehouseCode ? warehouseName(p.data.warehouseCode) : '<<Tất cả>>',
      },
      { field: 'toDate', headerName: 'Đến ngày', ...dateColumn },
      { field: 'purpose', headerName: 'Mục đích', flex: 1, minWidth: 220 },
      { field: 'conclusion', headerName: 'Kết luận', width: 200 },
      {
        colId: 'processed',
        headerName: 'Đã xử lý',
        width: 120,
        valueGetter: (p) => (p.node?.rowPinned ? '' : p.data?.isProcessed ? 'Có' : 'Không'),
        cellStyle: { textAlign: 'center' },
        headerClass: 'header-center',
      },
    ],
    [warehouseName],
  );
  const detailColumns = useMemo(() => buildCountColumns({ editable: false, warehouseName }), [warehouseName]);
  const totalRow = useMemo(() => [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}` } as Row], [stats.count]);

  const openCreate = () => setForm({ mode: 'create' });
  useHotkey('f9', openCreate, form === null);

  const handleDelete = () => {
    if (!selected) return;
    modal.confirm({
      title: 'Xóa bảng kiểm kê',
      content: `Bạn có chắc muốn xóa "${selected.countNo}" không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        await remove.mutateAsync(selected.id);
        message.success('Đã xóa bảng kiểm kê.');
      },
    });
  };

  const handleExport = () => {
    const api = apiRef.current;
    if (api) exportGrid(api, 'kiem-ke', 'Danh sách kiểm kê kho');
  };

  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');
  const none = !selected;
  const view = (id: string) => setForm({ mode: 'view', id });

  const actions: ToolbarAction[] = [
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, title: 'Thêm (F9)', onClick: openCreate },
    { key: 'view', label: 'Chi tiết', icon: <EyeOutlined />, disabled: none, onClick: () => view(selected!.id) },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, danger: true, disabled: none, onClick: handleDelete },
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, title: 'Tải lại danh sách', onClick: () => void list.refetch() },
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất bảng đang hiện ra file Excel', onClick: handleExport },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
    { key: 'feedback', label: 'Góp ý', icon: <MessageOutlined />, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
  ];

  return (
    <div className="page">
      <h1 className="page-title">Kiểm kê</h1>
      <Toolbar actions={actions} />
      <div className="page-grid">
        <DataGrid<Row>
          {...gridProps}
          rowData={list.data ?? []}
          columnDefs={withCreator(columns)}
          defaultColDef={GRID_DEFAULT_COL_DEF}
          pinnedBottomRowData={totalRow}
          loading={list.isFetching}
          onRowDoubleClicked={(event) => event.data && !event.node.rowPinned && view(event.data.id)}
        />
      </div>

      <div className="page-detail-tab">Chi tiết</div>
      <div className="page-detail">
        <DataGrid<CountLineRow>
          rowData={selected?.lines ?? []}
          columnDefs={detailColumns}
          defaultColDef={DETAIL_COL_DEF}
          getRowId={(p) => p.data.id}
          pinnedBottomRowData={countTotalRow(selected?.lines ?? [])}
        />
      </div>

      {form && (
        <StockCountFormModal
          mode={form.mode}
          record={form.mode === 'create' ? undefined : list.data?.find((c) => c.id === form.id)}
          ids={visibleIds()}
          onNavigate={(id) => {
            setSelectedId(id);
            setForm((current) => current && { ...current, id });
          }}
          onModeChange={(mode) => setForm((current) => current && { ...current, mode })}
          onClose={() => setForm(null)}
        />
      )}
    </div>
  );
}
