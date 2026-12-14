import { useMemo, useState } from 'react';
import type { ColDef } from 'ag-grid-community';
import type { CompanyBankAccount } from '@foodland/shared';
import { DataGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { Alert, Button, DatePicker, Modal, Spin } from '@/shared/ui';
import { useBankBalance, useBankHistory } from '../hooks/useBankAccounts';

const NOTE = 'Chưa kết nối ngân hàng điện tử thật: số liệu được mô phỏng từ sổ sách, kèm vài giao dịch chỉ ngân hàng có (lãi, phí) chưa ghi sổ.';

/** "Tra cứu số dư tài khoản": số dư theo sổ sách so với số ngân hàng báo. */
export function BankBalanceLookup({ account, onClose }: { account: CompanyBankAccount; onClose: () => void }) {
  const query = useBankBalance(account.id);
  const info = query.data;
  const row = (label: string, value: string, strong = false) => (
    <div className={`lookup-row${strong ? ' strong' : ''}`}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
  return (
    <Modal
      open
      title="Tra cứu số dư tài khoản"
      width={520}
      onCancel={onClose}
      footer={[
        <Button key="again" loading={query.isFetching} onClick={() => void query.refetch()}>
          Tra cứu lại
        </Button>,
        <Button key="close" type="primary" onClick={onClose}>
          Đóng
        </Button>,
      ]}
    >
      <Alert type="info" showIcon message={NOTE} style={{ marginBottom: 12 }} />
      {!info ? (
        <Spin />
      ) : (
        <div className="lookup-box">
          {row('Số tài khoản', info.accountNumber)}
          {row('Ngân hàng', info.bankName)}
          {row('Chủ tài khoản', info.holder)}
          {row('Thời điểm tra cứu', info.queriedAt)}
          {row('Số dư theo sổ sách', `${fmtNumber(info.bookBalance)} đ`)}
          {row(`Giao dịch ngân hàng chưa ghi sổ (${info.unbookedCount})`, `${fmtNumber(info.unbookedNet)} đ`)}
          {row('Số dư ngân hàng báo', `${fmtNumber(info.bankBalance)} đ`, true)}
        </div>
      )}
    </Modal>
  );
}

const money = { type: 'rightAligned', valueFormatter: (p: { value?: number }) => (p.value ? fmtNumber(p.value) : '') } as const;
const columns: ColDef[] = [
  { field: 'date', headerName: 'Ngày giao dịch', width: 140, valueFormatter: (p) => fmtDate(p.value as string) },
  { field: 'content', headerName: 'Nội dung giao dịch', flex: 1, minWidth: 260 },
  { field: 'debit', headerName: 'Ghi nợ (tiền ra)', width: 150, ...money },
  { field: 'credit', headerName: 'Ghi có (tiền vào)', width: 150, ...money },
  { field: 'balance', headerName: 'Số dư', width: 150, type: 'rightAligned', valueFormatter: (p) => fmtNumber(p.value as number) },
  { field: 'voucherNo', headerName: 'Số chứng từ', width: 130 },
  { field: 'booked', headerName: 'Ghi sổ', width: 110, valueFormatter: (p) => (p.value ? 'Đã ghi sổ' : 'Chưa ghi sổ'), cellClass: (p) => (p.value ? '' : 'lookup-unbooked') },
];
const COL_DEF: ColDef = { sortable: false, filter: false, floatingFilter: false };

/** "Tra cứu lịch sử giao dịch": sao kê của ngân hàng trong khoảng ngày, đánh dấu giao dịch chưa ghi sổ. */
export function BankHistoryLookup({ account, onClose }: { account: CompanyBankAccount; onClose: () => void }) {
  const [from, setFrom] = useState(() => dayjs().subtract(2, 'month').startOf('month'));
  const [to, setTo] = useState(() => dayjs());
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const query = useBankHistory(account.id, range);
  const rows = useMemo(() => query.data ?? [], [query.data]);
  const unbooked = rows.filter((r) => !r.booked).length;
  return (
    <Modal open title={`Tra cứu lịch sử giao dịch - ${account.accountNumber}`} width="min(1100px, 96vw)" onCancel={onClose} footer={<Button onClick={onClose}>Đóng</Button>}>
      <Alert type="info" showIcon message={NOTE} style={{ marginBottom: 12 }} />
      <div className="cost-pick-filter">
        <label>Từ ngày</label>
        <DatePicker allowClear={false} format="DD/MM/YYYY" value={from} onChange={(d) => d && setFrom(d)} />
        <label>Đến ngày</label>
        <DatePicker allowClear={false} format="DD/MM/YYYY" value={to} onChange={(d) => d && setTo(d)} />
        <Button type="primary" loading={query.isFetching} onClick={() => setRange({ from: from.format(ISO_DATE), to: to.format(ISO_DATE) })}>
          Tra cứu
        </Button>
        {range && !query.isFetching && <span className="lookup-count">{rows.length} giao dịch, {unbooked} chưa ghi sổ</span>}
      </div>
      <div className="transfer-grid" style={{ height: 360 }}>
        <DataGrid rowData={rows} columnDefs={columns} defaultColDef={COL_DEF} getRowId={(p) => p.data.id} loading={query.isFetching} />
      </div>
    </Modal>
  );
}
