import { useMemo, useState } from 'react';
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
import type { DefaultAccount, DefaultAccountDetail } from '@foodland/shared';
import { DataGrid, DetailGrid, useListGrid } from '@/shared/grid';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { downloadCsv } from '@/shared/lib/download';
import { Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import { DefaultAccountFormModal, type DefaultAccountFormMode } from '../components/DefaultAccountFormModal';
import { useDefaultAccounts, useDeleteDefaultAccount } from '../hooks/useDefaultAccounts';

type Row = DefaultAccount & { totalLabel?: string };
type DetailRow = DefaultAccountDetail & { filterText: string };

const GRID_DEFAULT_COL_DEF: ColDef = {};
const DETAIL_COL_DEF: ColDef = { filter: false, floatingFilter: false };

const columns: ColDef<Row>[] = [{ field: 'name', headerName: 'Tên loại chứng từ', flex: 1, minWidth: 420, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) }];
const detailColumns: ColDef<DetailRow>[] = [
  { field: 'column', headerName: 'Tên cột', width: 160 },
  { field: 'filterText', headerName: 'Lọc tài khoản', width: 520 },
  { field: 'defaultAccount', headerName: 'TK ngầm định', flex: 1, minWidth: 200 },
];

/**
 * Danh mục Tài khoản ngầm định: trên là loại chứng từ, dưới là chi tiết (Tên cột, Lọc tài khoản, TK ngầm định). MISA chỉ cho Sửa;
 * ở đây có thêm Thêm, Nhân bản, Xóa để người dùng tự nhập khi chuyển dữ liệu từ phần mềm cũ `[XÁC NHẬN]` 07/12/2026.
 */
export function DefaultAccountsPage() {
  const { message, modal } = useAppApi();
  const list = useDefaultAccounts();
  const remove = useDeleteDefaultAccount();
  const { apiRef, selectedId, setSelectedId, stats, gridProps } = useListGrid<Row>();
  const [form, setForm] = useState<{ mode: DefaultAccountFormMode; source?: DefaultAccount } | null>(null);

  const selected = useMemo(() => list.data?.find((d) => d.id === selectedId), [list.data, selectedId]);
  const totalRow = useMemo(() => [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}` } as Row], [stats.count]);
  const details = useMemo<DetailRow[]>(() => (selected?.details ?? []).map((d) => ({ ...d, filterText: d.filterAccounts.join('; ') })), [selected]);

  const openCreate = () => setForm({ mode: 'create' });
  useHotkey('f9', openCreate, form === null);

  const handleDelete = () => {
    if (!selected) return;
    modal.confirm({
      title: 'Xóa loại chứng từ',
      content: `Bạn có chắc muốn xóa "${selected.name}" không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(selected.id);
          setSelectedId(null);
          message.success('Đã xóa loại chứng từ.');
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
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất file CSV (mở được bằng Excel)', onClick: () => apiRef.current && downloadCsv('tai-khoan-ngam-dinh', apiRef.current.getDataAsCsv({ skipPinnedBottom: true }) ?? '') },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
    { key: 'feedback', label: 'Góp ý', icon: <MessageOutlined />, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
  ];

  return (
    <div className="page">
      <h1 className="page-title">Tài khoản ngầm định</h1>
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

      <div className="page-detail-tab">Chi tiết</div>
      <div className="page-detail">
        <DetailGrid<DetailRow> rows={details} columns={detailColumns} labelField="column" defaultColDef={DETAIL_COL_DEF} getRowId={(row) => row.id} />
      </div>

      {form && <DefaultAccountFormModal mode={form.mode} source={form.source} onClose={() => setForm(null)} />}
    </div>
  );
}
