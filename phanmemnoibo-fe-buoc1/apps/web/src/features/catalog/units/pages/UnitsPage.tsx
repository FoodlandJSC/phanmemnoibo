import { useCallback, useMemo, useState } from 'react';
import {
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  FileExcelOutlined,
  FilterOutlined,
  MessageOutlined,
  PlusOutlined,
  QuestionCircleOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import type { Unit } from '@foodland/shared';
import { DataGrid, inactiveColumn, useListGrid } from '@/shared/grid';
import { useConfirmToggleActive } from '@/shared/hooks/useConfirmToggleActive';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { downloadCsv } from '@/shared/lib/download';
import { Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import { UnitFormModal, type UnitFormMode } from '../components/UnitFormModal';
import { useDeleteUnit, useSaveUnit, useUnits } from '../hooks/useUnits';

type UnitRow = Unit & { totalLabel?: string };

const GRID_DEFAULT_COL_DEF: ColDef = {};

/** Danh mục Đơn vị tính. */
export function UnitsPage() {
  const { message, modal } = useAppApi();
  const list = useUnits();
  const remove = useDeleteUnit();
  const { mutateAsync: save } = useSaveUnit();
  const confirmToggle = useConfirmToggleActive();
  const { apiRef, selectedId, stats, gridProps } = useListGrid<UnitRow>();
  const [form, setForm] = useState<{ mode: UnitFormMode; source?: Unit } | null>(null);

  const selected = useMemo(() => list.data?.find((u) => u.id === selectedId), [list.data, selectedId]);

  const toggleActive = useCallback(
    ({ id, name, description, isActive }: Unit) =>
      confirmToggle(name, isActive, () => save({ id, input: { name, description, isActive: !isActive } })),
    [confirmToggle, save],
  );
  const columns = useMemo<ColDef<UnitRow>[]>(
    () => [
      { field: 'name', headerName: 'Đơn vị tính', width: 260, valueFormatter: (p) => p.data?.totalLabel ?? p.value },
      { field: 'description', headerName: 'Mô tả', flex: 1, minWidth: 240 },
      inactiveColumn<UnitRow>(toggleActive),
    ],
    [toggleActive],
  );
  const totalRow = useMemo(
    () => [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}` } as UnitRow],
    [stats.count],
  );

  const openCreate = () => setForm({ mode: 'create' });
  useHotkey('f9', openCreate, form === null);

  const handleDelete = () => {
    if (!selected) return;
    modal.confirm({
      title: 'Xóa đơn vị tính',
      content: `Bạn có chắc muốn xóa "${selected.name}" không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(selected.id);
          message.success('Đã xóa đơn vị tính.');
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không xóa được.');
        }
      },
    });
  };

  const handleExport = () => {
    const api = apiRef.current;
    if (api) downloadCsv('don-vi-tinh', api.getDataAsCsv({ skipPinnedBottom: true }) ?? '');
  };

  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');
  const none = !selected;

  const actions: ToolbarAction[] = [
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, title: 'Thêm (F9)', onClick: openCreate },
    { key: 'copy', label: 'Nhân bản', icon: <CopyOutlined />, disabled: none, onClick: () => setForm({ mode: 'copy', source: selected }) },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: none, onClick: () => setForm({ mode: 'edit', source: selected }) },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, danger: true, disabled: none, onClick: handleDelete },
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, title: 'Tải lại danh sách', onClick: () => void list.refetch() },
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất file CSV (mở được bằng Excel)', onClick: handleExport },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
    { key: 'feedback', label: 'Góp ý', icon: <MessageOutlined />, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
  ];

  return (
    <div className="page">
      <h1 className="page-title">Đơn vị tính</h1>
      <Toolbar actions={actions} />
      <div className="page-grid">
        <DataGrid<UnitRow>
          {...gridProps}
          rowData={list.data ?? []}
          columnDefs={columns}
          defaultColDef={GRID_DEFAULT_COL_DEF}
          pinnedBottomRowData={totalRow}
          loading={list.isFetching}
          onRowDoubleClicked={(event) =>
            event.data && !event.node.rowPinned && setForm({ mode: 'edit', source: event.data })
          }
        />
      </div>

      {form && <UnitFormModal mode={form.mode} source={form.source} onClose={() => setForm(null)} />}
    </div>
  );
}
