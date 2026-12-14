import { useMemo } from 'react';
import { PlusOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import { uid, type BankOpeningRow } from '@foodland/shared';
import { useAccounts } from '@/features/catalog/accounts';
import { Button, Input } from '@/shared/ui';
import { openingApi } from '../api/openingApi';
import { amountColumn } from '../config/columns';
import { useDetailAccounts } from '../hooks/useDetailAccounts';
import { useBankEntries, useOpeningMutation } from '../hooks/useOpening';
import { BalanceGridModal } from './BalanceGridModal';

type Row = BankOpeningRow & { totalLabel?: string };

/** "Nhập số dư tài khoản ngân hàng". `accountNo` là số tài khoản ngầm định cho dòng chưa có số dư. */
export function BankBalanceModal({ accountNo, onClose }: { accountNo?: string; onClose: () => void }) {
  const accounts = useAccounts();
  const options = useDetailAccounts(accounts.data, 'bank');
  const entries = useBankEntries(accountNo ?? '1121');
  const save = useOpeningMutation(openingApi.saveBanks);

  const columns = useMemo<ColDef<Row>[]>(
    () => [
      { field: 'bankAccountNo', headerName: 'Số TK ngân hàng', width: 200, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
      { field: 'bankName', headerName: 'Tên ngân hàng', flex: 1, minWidth: 240 },
      {
        field: 'accountNo',
        headerName: 'Số tài khoản',
        width: 130,
        editable: (p) => !p.node.rowPinned,
        cellEditor: 'agSelectCellEditor',
        cellEditorParams: { values: options.map((a) => a.code) },
        cellClass: (p) => (p.node.rowPinned ? '' : 'cell-editable'),
      },
      amountColumn<Row>('debit', true),
      amountColumn<Row>('credit', true),
    ],
    [options],
  );

  return (
    <BalanceGridModal<Row>
      title="Nhập số dư tài khoản ngân hàng"
      header={
        <>
          <label>Loại tiền</label>
          <Input size="small" style={{ width: 80 }} value="VND" readOnly />
        </>
      }
      entries={entries.data}
      columns={columns}
      note="Chọn một dòng rồi bấm Thêm dòng nếu tài khoản ngân hàng đó có số dư ở số tài khoản khác."
      extraButtons={(rows, setRows, selected) => (
        <Button
          icon={<PlusOutlined />}
          disabled={!selected}
          onClick={() => {
            if (!selected) return;
            const index = rows.indexOf(selected);
            setRows([...rows.slice(0, index + 1), { ...selected, id: `ob-${uid()}`, debit: 0, credit: 0 }, ...rows.slice(index + 1)]);
          }}
        >
          Thêm dòng
        </Button>
      )}
      saving={save.isPending}
      onSave={(rows) => save.mutateAsync(rows)}
      onClose={onClose}
    />
  );
}
