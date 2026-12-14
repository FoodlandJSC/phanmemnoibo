import { useMemo, useState } from 'react';
import type { ColDef } from 'ag-grid-community';
import type { AccountObjectKind, PartnerOpeningRow } from '@foodland/shared';
import { useAccounts } from '@/features/catalog/accounts';
import { Input, Select } from '@/shared/ui';
import { openingApi } from '../api/openingApi';
import { amountColumn } from '../config/columns';
import { KIND_TEXT } from '../config/kinds';
import { useOpeningMutation, usePartnerEntries } from '../hooks/useOpening';
import { useDetailAccounts } from '../hooks/useDetailAccounts';
import { BalanceGridModal } from './BalanceGridModal';
import { PartnerDetailModal } from './PartnerDetailModal';

type Row = PartnerOpeningRow & { totalLabel?: string };

/** "Nhập số dư công nợ khách hàng / nhà cung cấp / nhân viên". */
export function PartnerBalanceModal({ kind, accountNo: initial, onClose }: { kind: AccountObjectKind; accountNo?: string; onClose: () => void }) {
  const accounts = useAccounts();
  const options = useDetailAccounts(accounts.data, kind);
  const [chosen, setChosen] = useState(initial ?? '');
  const accountNo = chosen || (options[0]?.code ?? '');
  const entries = usePartnerEntries(kind, accountNo);
  const save = useOpeningMutation((rows: PartnerOpeningRow[]) => openingApi.savePartners(kind, accountNo, rows));
  const text = KIND_TEXT[kind];

  const columns = useMemo<ColDef<Row>[]>(
    () => [
      { field: 'code', headerName: text.code, width: 160, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
      { field: 'name', headerName: text.name, flex: 1, minWidth: 220 },
      amountColumn<Row>('debit', true),
      amountColumn<Row>('credit', true),
      {
        colId: 'detail',
        headerName: 'Chi tiết công nợ',
        width: 180,
        filter: false,
        cellRenderer: (p: { node: { rowPinned?: unknown } }) => (p.node.rowPinned ? null : <a>Nhập chi tiết công nợ</a>),
      },
    ],
    [text],
  );

  return (
    <BalanceGridModal<Row>
      title={`Nhập số dư công nợ ${text.noun}`}
      header={
        <>
          <label>Số tài khoản</label>
          <Select size="small" style={{ width: 140 }} value={accountNo} options={options.map((a) => ({ value: a.code, label: a.code }))} onChange={setChosen} />
          <label>Loại tiền</label>
          <Input size="small" style={{ width: 80 }} value="VND" readOnly />
        </>
      }
      entries={entries.data}
      columns={columns}
      note={`Nhấn F6 để nhập chi tiết công nợ ${text.noun}`}
      renderDetail={(row, close, update) => <PartnerDetailModal row={row} onSaved={update} onClose={close} />}
      saving={save.isPending}
      onSave={(rows) => save.mutateAsync(rows)}
      onClose={onClose}
    />
  );
}
