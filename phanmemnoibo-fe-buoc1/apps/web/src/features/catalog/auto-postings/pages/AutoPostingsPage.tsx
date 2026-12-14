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
import { AUTO_POSTING_DOC_LABEL, type AutoPosting } from '@foodland/shared';
import { DataGrid, useListGrid } from '@/shared/grid';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { downloadCsv } from '@/shared/lib/download';
import { Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import { AutoPostingFormModal, type AutoPostingFormMode } from '../components/AutoPostingFormModal';
import { useAutoPostings, useDeleteAutoPosting } from '../hooks/useAutoPostings';

type Row = AutoPosting & { totalLabel?: string };

const GRID_DEFAULT_COL_DEF: ColDef = {};

/** Danh mục Định khoản tự động, cột theo ảnh MISA: Loại chứng từ, Tên định khoản, TK Nợ, TK Có. */
export function AutoPostingsPage() {
  const { message, modal } = useAppApi();
  const list = useAutoPostings();
  const remove = useDeleteAutoPosting();
  const { apiRef, selectedId, stats, gridProps } = useListGrid<Row>();
  const [form, setForm] = useState<{ mode: AutoPostingFormMode; source?: AutoPosting } | null>(null);

  const selected = useMemo(() => list.data?.find((p) => p.id === selectedId), [list.data, selectedId]);
  const columns = useMemo<ColDef<Row>[]>(
    () => [
      { colId: 'docType', headerName: 'Loại chứng từ', width: 170, valueGetter: (p) => (p.data?.docType ? AUTO_POSTING_DOC_LABEL[p.data.docType] : '') },
      { field: 'name', headerName: 'Tên định khoản', flex: 1, minWidth: 420, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
      { field: 'debitAccount', headerName: 'TK Nợ', width: 160 },
      { field: 'creditAccount', headerName: 'TK Có', width: 160 },
    ],
    [],
  );
  const totalRow = useMemo(() => [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}` } as Row], [stats.count]);

  const openCreate = () => setForm({ mode: 'create' });
  useHotkey('f9', openCreate, form === null);

  const handleDelete = () => {
    if (!selected) return;
    modal.confirm({
      title: 'Xóa định khoản tự động',
      content: `Bạn có chắc muốn xóa "${selected.name}" không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(selected.id);
          message.success('Đã xóa định khoản tự động.');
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
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất file CSV (mở được bằng Excel)', onClick: () => apiRef.current && downloadCsv('dinh-khoan-tu-dong', apiRef.current.getDataAsCsv({ skipPinnedBottom: true }) ?? '') },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
    { key: 'feedback', label: 'Góp ý', icon: <MessageOutlined />, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
  ];

  return (
    <div className="page">
      <h1 className="page-title">Định khoản tự động</h1>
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
      {form && <AutoPostingFormModal mode={form.mode} source={form.source} onClose={() => setForm(null)} />}
    </div>
  );
}
