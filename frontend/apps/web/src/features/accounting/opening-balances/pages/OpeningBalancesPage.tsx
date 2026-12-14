import { useMemo, useState } from 'react';
import type { ColDef } from 'ag-grid-community';
import type { AccountObjectKind, BankOpeningRow, PartnerOpeningRow } from '@foodland/shared';
import { Tabs } from '@/shared/ui';
import { openingApi } from '../api/openingApi';
import { AccountsTab } from '../components/AccountsTab';
import { BankBalanceModal } from '../components/BankBalanceModal';
import { DetailTab } from '../components/DetailTab';
import { PartnerBalanceModal } from '../components/PartnerBalanceModal';
import { amountColumn } from '../config/columns';
import { KIND_TEXT } from '../config/kinds';
import { useOpeningMutation, useOpeningOverview } from '../hooks/useOpening';

type BankRow = BankOpeningRow & { totalLabel?: string };
type PartnerRow = PartnerOpeningRow & { totalLabel?: string };

const bankColumns: ColDef<BankRow>[] = [
  { field: 'bankAccountNo', headerName: 'Số TK ngân hàng', width: 220, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
  { field: 'bankName', headerName: 'Tên ngân hàng', flex: 1, minWidth: 260 },
  { field: 'accountNo', headerName: 'Số tài khoản', width: 140 },
  amountColumn<BankRow>('debit'),
  amountColumn<BankRow>('credit'),
];

const partnerColumns = (kind: AccountObjectKind): ColDef<PartnerRow>[] => [
  { field: 'accountNo', headerName: 'Số tài khoản', width: 140, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
  { field: 'code', headerName: KIND_TEXT[kind].code, width: 180 },
  { field: 'name', headerName: KIND_TEXT[kind].name, flex: 1, minWidth: 260 },
  amountColumn<PartnerRow>('debit'),
  amountColumn<PartnerRow>('credit'),
];

const COLUMNS = { customer: partnerColumns('customer'), vendor: partnerColumns('vendor'), employee: partnerColumns('employee') };

/**
 * Nghiệp vụ → Nhập số dư ban đầu. Tồn kho đầu kỳ nhập ở Kho → Tồn kho, CCDC đầu kỳ ở menu trái Công cụ dụng cụ.
 * Chi phí dở dang, Tài sản cố định, Chi phí trả trước chưa có ảnh nên chưa làm.
 */
export function OpeningBalancesPage() {
  const [tab, setTab] = useState('accounts');
  const overview = useOpeningOverview();
  const removeBank = useOpeningMutation(openingApi.removeBank);
  const removePartner = useOpeningMutation(openingApi.removePartner);
  const reload = () => void overview.refetch();

  const byKind = useMemo(() => {
    const rows = overview.data?.partners ?? [];
    return {
      customer: rows.filter((r) => r.kind === 'customer'),
      vendor: rows.filter((r) => r.kind === 'vendor'),
      employee: rows.filter((r) => r.kind === 'employee'),
    };
  }, [overview.data]);

  const partnerTab = (kind: AccountObjectKind, label: string) => ({
    key: kind,
    label,
    children: (
      <DetailTab<PartnerRow>
        scope={kind}
        rows={byKind[kind]}
        loading={overview.isLoading}
        columns={COLUMNS[kind]}
        describe={(r) => `"${r.name}" (TK ${r.accountNo})`}
        onRemove={(id) => removePartner.mutateAsync(id)}
        onReload={reload}
        withCheck={kind !== 'employee'}
        renderEntry={(close, selected) => <PartnerBalanceModal kind={kind} accountNo={selected?.accountNo} onClose={close} />}
      />
    ),
  });

  return (
    <div className="page opening-page">
      <h1 className="page-title">Nhập số dư ban đầu</h1>
      <Tabs
        size="small"
        activeKey={tab}
        onChange={setTab}
        destroyOnHidden
        items={[
          { key: 'accounts', label: 'Số dư tài khoản', children: <AccountsTab overview={overview.data} onReload={reload} /> },
          {
            key: 'banks',
            label: 'Số dư TK ngân hàng',
            children: (
              <DetailTab<BankRow>
                scope="banks"
                rows={overview.data?.banks ?? []}
                loading={overview.isLoading}
                columns={bankColumns}
                describe={(r) => `tài khoản ${r.bankAccountNo} (TK ${r.accountNo})`}
                onRemove={(id) => removeBank.mutateAsync(id)}
                onReload={reload}
                renderEntry={(close) => <BankBalanceModal onClose={close} />}
              />
            ),
          },
          partnerTab('customer', 'Công nợ khách hàng'),
          partnerTab('vendor', 'Công nợ nhà cung cấp'),
          partnerTab('employee', 'Công nợ nhân viên'),
        ]}
      />
    </div>
  );
}
