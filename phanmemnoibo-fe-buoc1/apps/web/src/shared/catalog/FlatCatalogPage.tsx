import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { CopyOutlined, DeleteOutlined, EditOutlined, FileExcelOutlined, FilterOutlined, MessageOutlined, PlusOutlined, QuestionCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import { DataGrid, inactiveColumn, useListGrid } from '@/shared/grid';
import { useConfirmToggleActive } from '@/shared/hooks/useConfirmToggleActive';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { downloadCsv } from '@/shared/lib/download';
import { Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import type { CatalogFormMode } from './CatalogFormModal';

const GRID_DEFAULT_COL_DEF: ColDef = {};

interface FlatCatalogPageProps<T extends { id: string; isActive?: boolean }> {
  title: string;
  noun: string;
  exportName: string;
  rows: T[];
  loading: boolean;
  /** Phải là hằng số khai báo ngoài component. Dòng tổng ghi ở cột đầu. */
  columns: ColDef<T>[];
  nameOf: (row: T) => string;
  onReload: () => void;
  onRemove: (id: string) => Promise<unknown>;
  /** Có thì thêm cột "Ngừng theo dõi". */
  onSetActive?: (id: string, isActive: boolean) => Promise<unknown>;
  renderForm: (state: { mode: CatalogFormMode; source?: T }, close: () => void) => ReactNode;
  /** Nút riêng của danh mục, nhận dòng đang chọn. */
  extraActions?: (selected: T | undefined, open: (mode: CatalogFormMode, source?: T) => void) => ToolbarAction[];
}

/** Trang danh mục phẳng: Thêm, Nhân bản, Sửa, Xóa, Nạp, Xuất excel. */
export function FlatCatalogPage<T extends { id: string; isActive?: boolean }>({
  title,
  noun,
  exportName,
  rows,
  loading,
  columns,
  nameOf,
  onReload,
  onRemove,
  onSetActive,
  renderForm,
  extraActions,
}: FlatCatalogPageProps<T>) {
  type Row = T & { totalLabel?: string };
  const { message, modal } = useAppApi();
  const confirmToggle = useConfirmToggleActive();
  const { apiRef, selectedId, stats, gridProps } = useListGrid<Row>();
  const [form, setForm] = useState<{ mode: CatalogFormMode; source?: T } | null>(null);
  const selected = rows.find((r) => r.id === selectedId);

  const toggle = useCallback(
    (row: Row & { isActive: boolean }) => confirmToggle(nameOf(row), row.isActive, () => onSetActive!(row.id, !row.isActive)),
    [confirmToggle, nameOf, onSetActive],
  );
  const columnDefs = useMemo<ColDef<Row>[]>(() => {
    const [first, ...rest] = columns as ColDef<Row>[];
    const withTotal: ColDef<Row> = {
      ...first,
      valueFormatter: (p) => p.data?.totalLabel ?? (typeof first!.valueFormatter === 'function' ? first!.valueFormatter(p) : String(p.value ?? '')),
    };
    const inactive = onSetActive ? [inactiveColumn<Row & { isActive: boolean }>(toggle) as unknown as ColDef<Row>] : [];
    return [withTotal, ...rest, ...inactive];
  }, [columns, onSetActive, toggle]);
  const totalRow = useMemo(() => [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}` } as unknown as Row], [stats.count]);

  const open = (mode: CatalogFormMode, source?: T) => setForm({ mode, source });
  useHotkey('f9', () => open('create'), form === null);

  const handleDelete = () => {
    if (!selected) return;
    modal.confirm({
      title: `Xóa ${noun}`,
      content: `Bạn có chắc muốn xóa "${nameOf(selected)}" không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await onRemove(selected.id);
          message.success(`Đã xóa ${noun}.`);
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không xóa được.');
        }
      },
    });
  };

  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');
  const none = !selected;
  const actions: ToolbarAction[] = [
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, title: 'Thêm (F9)', onClick: () => open('create') },
    { key: 'copy', label: 'Nhân bản', icon: <CopyOutlined />, disabled: none, onClick: () => open('copy', selected) },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: none, onClick: () => open('edit', selected) },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, danger: true, disabled: none, onClick: handleDelete },
    ...(extraActions?.(selected, open) ?? []),
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, title: 'Tải lại danh sách', onClick: onReload },
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất file CSV (mở được bằng Excel)', onClick: () => apiRef.current && downloadCsv(exportName, apiRef.current.getDataAsCsv({ skipPinnedBottom: true }) ?? '') },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
    { key: 'feedback', label: 'Góp ý', icon: <MessageOutlined />, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
  ];

  return (
    <div className="page">
      <h1 className="page-title">{title}</h1>
      <Toolbar actions={actions} />
      <div className="page-grid">
        <DataGrid<Row>
          {...gridProps}
          rowData={rows as Row[]}
          columnDefs={columnDefs}
          defaultColDef={GRID_DEFAULT_COL_DEF}
          pinnedBottomRowData={totalRow}
          loading={loading}
          onRowDoubleClicked={(event) => event.data && !event.node.rowPinned && open('edit', event.data)}
        />
      </div>
      {form && renderForm(form, () => setForm(null))}
    </div>
  );
}
