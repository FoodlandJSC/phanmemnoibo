import { useCallback } from 'react';
import { SwapOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import { ACCOUNT_NATURE_LABEL, type Account, type AccountNature } from '@foodland/shared';
import { TreeCatalogPage } from '@/shared/catalog';
import { useAppApi } from '@/shared/ui';
import { AccountFormModal } from '../components/AccountFormModal';
import { useAccounts, useDeleteAccount, useSetAccountActive } from '../hooks/useAccounts';

const NO_ACCOUNTS: Account[] = [];
const extraColumns: ColDef[] = [
  { field: 'nature', headerName: 'Tính chất', width: 150, valueFormatter: (p) => ACCOUNT_NATURE_LABEL[p.value as AccountNature] ?? '' },
  { field: 'nameEn', headerName: 'Tên tiếng Anh', width: 260 },
  { field: 'description', headerName: 'Diễn giải', flex: 1, minWidth: 220 },
];

/** Danh mục Hệ thống tài khoản: cây tài khoản nhiều cấp, người dùng tự thêm tài khoản chi tiết. */
export function AccountsPage() {
  const { message } = useAppApi();
  const list = useAccounts();
  const { mutateAsync: remove } = useDeleteAccount();
  const { mutateAsync: setActive } = useSetAccountActive();
  const onSetActive = useCallback((id: string, isActive: boolean) => setActive({ id, isActive }), [setActive]);

  return (
    <TreeCatalogPage<Account>
      title="Hệ thống tài khoản"
      noun="tài khoản"
      codeHeader="Số tài khoản"
      nameHeader="Tên tài khoản"
      extraColumns={extraColumns}
      exportName="he-thong-tai-khoan"
      groups={list.data ?? NO_ACCOUNTS}
      loading={list.isFetching}
      onReload={() => void list.refetch()}
      onRemove={remove}
      onSetActive={onSetActive}
      extraActions={[
        {
          key: 'move-posting',
          label: 'Chuyển tài khoản hạch toán...',
          icon: <SwapOutlined />,
          onClick: () => message.info('Chức năng này chưa làm: chưa có chứng từ ghi sổ để chuyển.'),
        },
      ]}
      renderForm={(state, close) => <AccountFormModal {...state} onClose={close} />}
    />
  );
}
