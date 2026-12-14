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
import { CLOSING_SIDE_LABEL, CLOSING_TYPE_LABEL, type ClosingAccount } from '@foodland/shared';
import { DataGrid, inactiveColumn, useListGrid } from '@/shared/grid';
import { useConfirmToggleActive } from '@/shared/hooks/useConfirmToggleActive';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { downloadCsv } from '@/shared/lib/download';
import { Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import { ClosingAccountFormModal, type ClosingFormMode } from '../components/ClosingAccountFormModal';
import { useClosingAccounts, useDeleteClosingAccount, useSetClosingAccountActive } from '../hooks/useClosingAccounts';

type Row = ClosingAccount & { totalLabel?: string };

const GRID_DEFAULT_COL_DEF: ColDef = {};

/** Danh mục Tài khoản kết chuyển (cuối kỳ), cột theo ảnh MISA. */
export function ClosingAccountsPage() {
  const { message, modal } = useAppApi();
  const list = useClosingAccounts();
  const remove = useDeleteClosingAccount();
  const { mutateAsync: setActive } = useSetClosingAccountActive();
  const confirmToggle = useConfirmToggleActive();
  const { apiRef, selectedId, stats, gridProps } = useListGrid<Row>();
  const [form, setForm] = useState<{ mode: ClosingFormMode; source?: ClosingAccount } | null>(null);

  const selected = useMemo(() => list.data?.find((c) => c.id === selectedId), [list.data, selectedId]);
  const toggleActive = useCallback(
    (row: ClosingAccount) => confirmToggle(row.code, row.isActive, () => setActive({ id: row.id, isActive: !row.isActive })),
    [confirmToggle, setActive],
  );
  const columns = useMemo<ColDef<Row>[]>(
    () => [
      { field: 'order', headerName: 'Thứ tự kết chuyển', width: 150, type: 'rightAligned', filter: 'agNumberColumnFilter' },
      { field: 'code', headerName: 'Mã kết chuyển', width: 150, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
      { field: 'fromAccount', headerName: 'Kết chuyển từ', width: 140 },
      { field: 'toAccount', headerName: 'Kết chuyển đến', width: 140 },
      { colId: 'side', headerName: 'Bên kết chuyển', width: 140, valueGetter: (p) => (p.data?.side ? CLOSING_SIDE_LABEL[p.data.side] : '') },
      { field: 'description', headerName: 'Diễn giải', flex: 1, minWidth: 320 },
      { colId: 'type', headerName: 'Loại kết chuyển', width: 320, valueGetter: (p) => (p.data?.type ? CLOSING_TYPE_LABEL[p.data.type] : '') },
      inactiveColumn<Row>(toggleActive),
    ],
    [toggleActive],
  );
  const totalRow = useMemo(() => [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}` } as Row], [stats.count]);

  const openCreate = () => setForm({ mode: 'create' });
  useHotkey('f9', openCreate, form === null);

  const handleDelete = () => {
    if (!selected) return;
    modal.confirm({
      title: 'Xóa tài khoản kết chuyển',
      content: `Bạn có chắc muốn xóa "${selected.code}" không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(selected.id);
          message.success('Đã xóa tài khoản kết chuyển.');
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
    { key: 'copy', label: 'Nhân bản', icon: <CopyOutlined />, disabled: none, onClick: () => setForm({ mode: 'copy', source: selected }) },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: none, onClick: () => setForm({ mode: 'edit', source: selected }) },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, danger: true, disabled: none, onClick: handleDelete },
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, title: 'Tải lại danh sách', onClick: () => void list.refetch() },
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất file CSV (mở được bằng Excel)', onClick: () => apiRef.current && downloadCsv('tai-khoan-ket-chuyen', apiRef.current.getDataAsCsv({ skipPinnedBottom: true }) ?? '') },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
    { key: 'feedback', label: 'Góp ý', icon: <MessageOutlined />, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
  ];

  return (
    <div className="page">
      <h1 className="page-title">Tài khoản kết chuyển</h1>
      <Toolbar actions={actions} />
      <div className="page-grid">
        <DataGrid<Row>
          {...gridProps}
          rowData={list.data ?? []}
          columnDefs={columns}
          defaultColDef={GRID_DEFAULT_COL_DEF}
          pinnedBottomRowData={totalRow}
          loading={list.isFetching}
          onRowDoubleClicked={(event) => event.data && !event.node.rowPinned && setForm({ mode: 'edit', source: event.data })}
        />
      </div>
      {form && <ClosingAccountFormModal mode={form.mode} source={form.source} onClose={() => setForm(null)} />}
    </div>
  );
}
