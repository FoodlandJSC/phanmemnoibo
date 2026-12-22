import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { debtAging, overdueDaysOf, type AgingKey, type DebtDoc, type DebtKind, type DebtRow } from '@foodland/shared';
import { useDebts, type DebtFocus } from '@/features/accounting/debts';
import { DocViewer, type ViewedDoc } from '@/features/vouchers/doc-viewer';
import { full } from '@/shared/charts/ec';
import { fmtDate } from '@/shared/lib/format';
import { Button } from '@/shared/ui';
import { DrillModal, type DrillColumn } from './DrillModal';

/** Đang xem: các đối tượng của một cột tuổi nợ, hoặc các hóa đơn còn nợ của một đối tượng. */
export type DebtView = { type: 'bucket'; key: AgingKey } | { type: 'partner'; partnerId: string; from?: AgingKey };

const sum = (list: number[]) => list.reduce((total, n) => total + n, 0);

/** Cột tuổi nợ của một hóa đơn, cùng cách chia với biểu đồ tuổi nợ trên Bàn làm việc. */
function agingKeyOf(doc: DebtDoc, asOf: string): AgingKey {
  const a = debtAging([doc], asOf);
  if (a.noDue > 0) return 'noDue';
  if (sum(a.before) > 0) return 'notDue';
  if (a.overdue[0]! > 0) return 'd30';
  return a.overdue[1]! > 0 ? 'd60' : 'over60';
}

interface PartnerLine {
  row: DebtRow;
  amount: number;
  invoices: number;
  maxDays: number;
}

const PAGE: Record<DebtKind, { path: string; name: string; partner: string }> = {
  receivable: { path: '/ban-hang/cong-no', name: 'Công nợ phải thu', partner: 'Khách hàng' },
  payable: { path: '/mua-hang/cong-no', name: 'Công nợ phải trả', partner: 'Nhà cung cấp' },
};

const BUCKET_TITLE: Record<AgingKey, string> = {
  notDue: 'có hóa đơn chưa đến hạn',
  noDue: 'có hóa đơn không có hạn nợ',
  d30: 'nợ quá hạn 1–30 ngày',
  d60: 'nợ quá hạn 31–60 ngày',
  over60: 'nợ quá hạn trên 60 ngày',
};

const OPENABLE = new Set(['salesVoucher', 'purchaseVoucher', 'salesReturn', 'purchaseReturn']);

export function DebtDrill({ kind, asOf, initial, onClose }: { kind: DebtKind; asOf: string; initial: DebtView; onClose: () => void }) {
  const navigate = useNavigate();
  const debts = useDebts(kind, asOf);
  const [view, setView] = useState<DebtView>(initial);
  const [doc, setDoc] = useState<ViewedDoc | null>(null);
  const page = PAGE[kind];

  const bucketLines = useMemo<PartnerLine[]>(() => {
    if (view.type !== 'bucket') return [];
    const lines: PartnerLine[] = [];
    for (const row of debts.data ?? []) {
      const docs = row.docs.filter((d) => d.outstanding > 0 && agingKeyOf(d, asOf) === view.key);
      if (docs.length === 0) continue;
      lines.push({ row, amount: sum(docs.map((d) => d.outstanding)), invoices: docs.length, maxDays: Math.max(...docs.map((d) => overdueDaysOf(d, asOf))) });
    }
    return lines.sort((a, b) => b.amount - a.amount);
  }, [debts.data, view, asOf]);

  const partner = view.type === 'partner' ? (debts.data ?? []).find((r) => r.partnerId === view.partnerId) : undefined;
  const invoices = useMemo(
    () =>
      (partner?.docs ?? [])
        .filter((d) => d.outstanding > 0)
        .sort((a, b) => overdueDaysOf(b, asOf) - overdueDaysOf(a, asOf) || (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31')),
    [partner, asOf],
  );

  const bucketLabel = view.type === 'bucket' ? `${page.partner} ${BUCKET_TITLE[view.key]}` : '';
  const openFocus: DebtFocus | undefined =
    view.type === 'bucket'
      ? { label: bucketLabel, partnerIds: bucketLines.map((l) => l.row.partnerId), asOf }
      : partner
        ? { label: partner.name, partnerIds: [partner.partnerId], asOf }
        : undefined;
  const openPage = (
    <Button size="small" disabled={!openFocus} onClick={() => navigate(page.path, { state: openFocus })}>
      Mở trang {page.name}
    </Button>
  );

  const partnerColumns: DrillColumn<PartnerLine>[] = [
    {
      key: 'name',
      title: page.partner,
      render: (l) => (
        <>
          <div>{l.row.name}</div>
          <small className="fa-sub">{l.row.code}</small>
        </>
      ),
      sort: (a, b) => a.row.name.localeCompare(b.row.name, 'vi'),
    },
    { key: 'invoices', title: 'Số hóa đơn', num: true, render: (l) => full(l.invoices), sort: (a, b) => a.invoices - b.invoices },
    { key: 'days', title: 'Quá hạn lâu nhất', num: true, render: (l) => (l.maxDays > 0 ? `${full(l.maxDays)} ngày` : '—'), sort: (a, b) => a.maxDays - b.maxDays },
    { key: 'amount', title: 'Còn nợ trong nhóm này', num: true, render: (l) => full(l.amount), sort: (a, b) => a.amount - b.amount },
    { key: 'balance', title: 'Tổng còn nợ', num: true, render: (l) => full(l.row.balance) },
  ];

  const invoiceColumns: DrillColumn<DebtDoc>[] = [
    {
      key: 'no',
      title: 'Chứng từ',
      render: (d) =>
        OPENABLE.has(d.docKind) ? (
          <a onClick={() => setDoc({ kind: d.docKind, id: d.docId, mode: 'view' } as ViewedDoc)}>{d.voucherNo}</a>
        ) : (
          d.voucherNo || 'Số dư đầu kỳ'
        ),
    },
    { key: 'invoice', title: 'Số hóa đơn', render: (d) => d.invoiceNo || '—' },
    { key: 'date', title: 'Ngày chứng từ', render: (d) => fmtDate(d.voucherDate), sort: (a, b) => a.voucherDate.localeCompare(b.voucherDate) },
    { key: 'due', title: 'Hạn thanh toán', render: (d) => (d.dueDate ? fmtDate(d.dueDate) : 'Không có hạn'), sort: (a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') },
    {
      key: 'late',
      title: 'Tình trạng',
      render: (d) => {
        const days = overdueDaysOf(d, asOf);
        return days > 0 ? <b className="fa-down">Quá hạn {full(days)} ngày</b> : d.dueDate ? 'Chưa đến hạn' : 'Không có hạn nợ';
      },
      sort: (a, b) => overdueDaysOf(a, asOf) - overdueDaysOf(b, asOf),
    },
    { key: 'amount', title: 'Giá trị', num: true, render: (d) => full(d.amount) },
    { key: 'outstanding', title: 'Còn nợ', num: true, render: (d) => full(d.outstanding), sort: (a, b) => a.outstanding - b.outstanding },
  ];

  const viewer = <DocViewer doc={doc} onChange={setDoc} onClose={() => setDoc(null)} />;
  if (view.type === 'bucket') {
    return (
      <>
        <DrillModal
          title={`${page.partner} ${BUCKET_TITLE[view.key]}`}
          note={`Các ${page.partner.toLowerCase()} có hóa đơn còn nợ thuộc nhóm này, xếp theo số tiền. Bấm vào một dòng để xem các hóa đơn đang nợ.`}
          extra={openPage}
          onClose={onClose}
          loading={debts.isFetching}
          columns={partnerColumns}
          rows={bucketLines}
          rowKey={(l) => l.row.partnerId}
          onRowClick={(l) => setView({ type: 'partner', partnerId: l.row.partnerId, from: view.key })}
          footer={`${full(bucketLines.length)} ${page.partner.toLowerCase()}, tổng ${full(sum(bucketLines.map((l) => l.amount)))} đ`}
        />
        {viewer}
      </>
    );
  }
  return (
    <>
      <DrillModal
        title={partner ? `${partner.name} đang nợ những hóa đơn nào` : page.partner}
        note={partner ? `Các hóa đơn còn nợ tính đến ${fmtDate(asOf)}, hóa đơn quá hạn lâu nhất ở trên cùng. Bấm số chứng từ để xem chứng từ gốc.` : undefined}
        onBack={view.from ? () => setView({ type: 'bucket', key: view.from! }) : undefined}
        extra={openPage}
        onClose={onClose}
        loading={debts.isFetching}
        columns={invoiceColumns}
        rows={invoices}
        rowKey={(d) => d.id}
        emptyText="Không còn hóa đơn nào còn nợ."
        footer={
          partner && (
            <>
              Còn nợ theo hóa đơn {full(partner.invoiceOutstanding)} đ
              {partner.other !== 0 && `; thu (trả) trước và giảm trừ chưa gắn hóa đơn ${full(partner.other)} đ`}; còn phải {kind === 'receivable' ? 'thu' : 'trả'} {full(partner.balance)} đ
            </>
          )
        }
      />
      {viewer}
    </>
  );
}
