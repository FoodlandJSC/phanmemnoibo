import { useCallback, useMemo, useState } from 'react';
import { CopyOutlined, DeleteOutlined, EditOutlined, FileExcelOutlined, FilterOutlined, HistoryOutlined, MessageOutlined, PlusOutlined, QuestionCircleOutlined, ReloadOutlined, WalletOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import { BANK_DEFAULT_LABEL, type CompanyBankAccount } from '@foodland/shared';
import { DataGrid, inactiveColumn, useListGrid } from '@/shared/grid';
import { useConfirmToggleActive } from '@/shared/hooks/useConfirmToggleActive';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { downloadCsv } from '@/shared/lib/download';
import { Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import { BankBalanceLookup, BankHistoryLookup } from '../components/BankLookupModal';
import { BankAccountFormModal, type BankAccountFormMode } from '../components/BankAccountFormModal';
import { useBankAccounts, useDeleteBankAccount, useSetBankAccountActive } from '../hooks/useBankAccounts';

type Row = CompanyBankAccount & { totalLabel?: string };

const GRID_DEFAULT_COL_DEF: ColDef = {};

/** Danh mục Tài khoản ngân hàng của công ty. */
export function BankAccountsPage() {
  const { message, modal } = useAppApi();
  const list = useBankAccounts();
  const remove = useDeleteBankAccount();
  const { mutateAsync: setActive } = useSetBankAccountActive();
  const confirmToggle = useConfirmToggleActive();
  const { apiRef, selectedId, stats, gridProps } = useListGrid<Row>();
  const [form, setForm] = useState<{ mode: BankAccountFormMode; source?: CompanyBankAccount } | null>(null);
  const [lookup, setLookup] = useState<{ kind: 'balance' | 'history'; account: CompanyBankAccount } | null>(null);

  const selected = useMemo(() => list.data?.find((a) => a.id === selectedId), [list.data, selectedId]);
  const toggleActive = useCallback(
    (row: CompanyBankAccount) => confirmToggle(row.accountNumber, row.isActive, () => setActive({ id: row.id, isActive: !row.isActive })),
    [confirmToggle, setActive],
  );
  const columns = useMemo<ColDef<Row>[]>(
    () => [
      { field: 'accountNumber', headerName: 'Số tài khoản', width: 220, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
      { field: 'bankName', headerName: 'Tên ngân hàng', width: 340 },
      { field: 'branch', headerName: 'Chi nhánh', width: 220 },
      { field: 'holder', headerName: 'Chủ tài khoản', width: 240 },
      { colId: 'defaultFor', headerName: 'Ngầm định khi', flex: 1, minWidth: 160, valueGetter: (p) => (p.data?.defaultFor ? BANK_DEFAULT_LABEL[p.data.defaultFor] : '') },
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
      title: 'Xóa tài khoản ngân hàng',
      content: `Bạn có chắc muốn xóa "${selected.accountNumber}" không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(selected.id);
          message.success('Đã xóa tài khoản.');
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
    { key: 'balance', label: 'Tra cứu số dư tài khoản', icon: <WalletOutlined />, disabled: none, onClick: () => selected && setLookup({ kind: 'balance', account: selected }) },
    { key: 'history', label: 'Tra cứu lịch sử giao dịch', icon: <HistoryOutlined />, disabled: none, onClick: () => selected && setLookup({ kind: 'history', account: selected }) },
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất file CSV (mở được bằng Excel)', onClick: () => apiRef.current && downloadCsv('tai-khoan-ngan-hang', apiRef.current.getDataAsCsv({ skipPinnedBottom: true }) ?? '') },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
    { key: 'feedback', label: 'Góp ý', icon: <MessageOutlined />, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
  ];

  return (
    <div className="page">
      <h1 className="page-title">Tài khoản ngân hàng</h1>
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
      {lookup?.kind === 'balance' && <BankBalanceLookup account={lookup.account} onClose={() => setLookup(null)} />}
      {lookup?.kind === 'history' && <BankHistoryLookup account={lookup.account} onClose={() => setLookup(null)} />}
      {form && <BankAccountFormModal mode={form.mode} source={form.source} onClose={() => setForm(null)} />}
    </div>
  );
}
