import { useCallback, useMemo, useState } from 'react';
import { CopyOutlined, DeleteOutlined, EditOutlined, FileExcelOutlined, FilterOutlined, MessageOutlined, PlusOutlined, QuestionCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import type { Bank } from '@foodland/shared';
import { DataGrid, inactiveColumn, useListGrid } from '@/shared/grid';
import { useConfirmToggleActive } from '@/shared/hooks/useConfirmToggleActive';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { downloadCsv } from '@/shared/lib/download';
import { Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import { BankFormModal, type BankFormMode } from '../components/BankFormModal';
import { BankLogo } from '../components/BankLogo';
import { useBanks, useDeleteBank, useSetBankActive } from '../hooks/useBanks';

type Row = Bank & { totalLabel?: string };

const GRID_DEFAULT_COL_DEF: ColDef = {};

/** Danh mục Ngân hàng. */
export function BanksPage() {
  const { message, modal } = useAppApi();
  const list = useBanks();
  const remove = useDeleteBank();
  const { mutateAsync: setActive } = useSetBankActive();
  const confirmToggle = useConfirmToggleActive();
  const { apiRef, selectedId, stats, gridProps } = useListGrid<Row>();
  const [form, setForm] = useState<{ mode: BankFormMode; source?: Bank } | null>(null);

  const selected = useMemo(() => list.data?.find((b) => b.id === selectedId), [list.data, selectedId]);
  const toggleActive = useCallback(
    (row: Bank) => confirmToggle(row.shortName, row.isActive, () => setActive({ id: row.id, isActive: !row.isActive })),
    [confirmToggle, setActive],
  );
  const columns = useMemo<ColDef<Row>[]>(
    () => [
      { colId: 'logo', headerName: 'Logo', width: 120, filter: false, sortable: false, cellRenderer: (p: { data?: Row; node: { rowPinned?: unknown } }) => (p.node.rowPinned ? null : <BankLogo bank={p.data} />) },
      { field: 'shortName', headerName: 'Tên viết tắt', width: 170, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
      { field: 'fullName', headerName: 'Tên đầy đủ', width: 420 },
      { field: 'description', headerName: 'Diễn giải', flex: 1, minWidth: 200 },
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
      title: 'Xóa ngân hàng',
      content: `Bạn có chắc muốn xóa "${selected.shortName}" không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(selected.id);
          message.success('Đã xóa ngân hàng.');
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
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất file CSV (mở được bằng Excel)', onClick: () => apiRef.current && downloadCsv('ngan-hang', apiRef.current.getDataAsCsv({ skipPinnedBottom: true, columnKeys: ['shortName', 'fullName', 'description', 'inactive'] }) ?? '') },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
    { key: 'feedback', label: 'Góp ý', icon: <MessageOutlined />, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
  ];

  return (
    <div className="page">
      <h1 className="page-title">Ngân hàng</h1>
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
      {form && <BankFormModal mode={form.mode} source={form.source} onClose={() => setForm(null)} />}
    </div>
  );
}
