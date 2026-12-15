/**
 * Mô phỏng backend của Báo cáo → Báo cáo đối chiếu (ảnh MISA ngày 14/12/2026).
 *
 * Tính được thật (có dữ liệu): đối chiếu chứng từ công nợ với chứng từ thanh toán, kho với sổ cái, CCDC với sổ cái,
 * kiểm tra nguyên nhân lệch sổ cái, tình hình phân bổ chi phí mua hàng. Các báo cáo còn lại cần chức năng phần mềm chưa có (đối chiếu chi phí mua,
 * bảng kê thuế, tài sản cố định, lệnh lắp ráp, tính giá thành, thủ kho ghi sổ riêng, bước ghi sổ) nên chỉ có khung
 * như MISA và không có dòng nào, xem `docs/HANDOVER.md`.
 */
import {
  computeSalesTotals,
  computeVoucherTotals,
  costJournal,
  isPurchaseCostVoucher,
  JOURNAL_TYPES,
  purchaseCostTotal,
  salesNumberOf,
  type ID,
  type ISODate,
  type PaperSheet,
  type PaperTable,
  type ReconcileReportId,
  type ReportColumn,
  type ReportParams,
  type ReportResult,
  type ReportRow,
} from '@foodland/shared';
import dayjs from './lib/dayjs';
import { fmtDate, ISO_DATE } from './lib/format';
import { accountsDb } from './source';
import { cashStore } from './source';
import { debtOffsetStore } from './source';
import { delay } from './delay';
import { debtContext } from './debtReportParts';
import { dayBefore, rangeText } from './financialReportsDb';
import type { Posting } from './generalLedger';
import { inventoryDb } from './source';
import { itemsDb } from './source';
import { inRange, load, type Data } from './ledgerReportsDb';
import { purchaseStore } from './source';
import { col, date, groupBy, money, sum } from './reportColumns';
import { salesStore } from './source';
import { stockMovements } from './stockLedger';
import { toolStore } from './source';

type Cells = ReportRow['cells'];
const row = (id: string, cells: Cells, extra: Partial<ReportRow> = {}): ReportRow => ({ id, cells, ...extra });
const text = (key: string, title: string, width: number, extra: Partial<ReportColumn> = {}) => col(key, title, { width, ...extra });
const amount = (key: string, title: string, width: number, extra: Partial<ReportColumn> = {}) => money(key, title, { width, parens: true, ...extra });
const day = (key: string, title: string, width: number, group?: string): ReportColumn => ({ ...date(key, title), width, group });
/** Cột số của mẫu in: số 0 để trống. */
const figure = (key: string, title: string, width: number, group?: string) => amount(key, title, width, { group, blankZero: true, sum: false });

const table = (title: string, subtitle: string, columns: ReportColumn[], rows: ReportRow[], extra: { note?: string; groupId?: string } = {}): ReportResult => ({
  kind: 'table',
  title,
  subtitle,
  note: extra.note,
  columns,
  groups: rows.length ? [{ id: extra.groupId ?? 'all', rows }] : [],
});

const SIGNS = ['Người lập', 'Kế toán trưởng'];
const startsWithAny = (account: string, prefixes: string[]) => prefixes.some((p) => account.startsWith(p));
const types = new Map(JOURNAL_TYPES.map((t) => [t.code, t.name]));

/** Mẫu in chỉ có khung, các dòng trống và dòng tổng như MISA khi báo cáo không có số liệu. */
function frameSheet(
  id: string,
  title: string,
  subtitle: string,
  table: Omit<PaperTable, 'rows'>,
  opts: { sums: string[]; signs?: string[]; blank?: boolean; middle?: ReportRow[] },
): PaperSheet {
  const span = table.columns.findIndex((c) => c.type === 'number');
  const total = (key: string, label: string) => row(key, {}, { strong: true, label, labelSpan: Math.max(span, 1) });
  return {
    id,
    title,
    subtitle,
    tables: [
      {
        ...table,
        rows: [...(opts.blank === false ? [] : [row('blank', {})]), ...opts.sums.map((label, i) => total(`sum${i}`, label)), ...(opts.middle ?? [])],
      },
    ],
    signs: opts.signs ?? [],
  };
}

const paper = (sheets: PaperSheet[]): ReportResult => ({ kind: 'paper', sheets });

/* ---------- Đối chiếu chứng từ công nợ và chứng từ thanh toán ---------- */

async function debtMatch(kind: 'receivable' | 'payable', params: ReportParams): Promise<ReportResult> {
  const ctx = await debtContext(params, kind);
  const receivable = kind === 'receivable';
  const main = receivable ? '131' : '331';
  const accounts = await accountsDb.list();
  const wanted = params.accountCodes.length ? params.accountCodes : [main];
  // Chứng từ công nợ phát sinh toàn bộ ở TK 131 (331); chọn tài khoản khác thì không có chứng từ.
  if (!wanted.some((code) => main.startsWith(code) || code.startsWith(main))) return paper([]);

  type Doc = { id: ID; partnerId: ID; date: ISODate; docNo: string; invoiceNo: string; amount: number; doc: NonNullable<ReportRow['doc']> };
  const docs: Doc[] = receivable
    ? salesStore.vouchers
        .filter((v) => !v.isPaid && v.postingDate >= params.from && v.postingDate <= params.to && ctx.byId.has(v.customerId))
        .map((v) => ({ id: v.id, partnerId: v.customerId, date: v.voucherDate, docNo: salesNumberOf(v), invoiceNo: v.invoiceNo, amount: computeSalesTotals(v.lines).payableAmount, doc: { kind: 'salesVoucher' as const, id: v.id } }))
    : purchaseStore.vouchers
        .filter((v) => !v.isPaid && v.postingDate >= params.from && v.postingDate <= params.to && ctx.byId.has(v.supplierId))
        .map((v) => ({ id: v.id, partnerId: v.supplierId, date: v.voucherDate, docNo: v.voucherNo, invoiceNo: v.invoiceNo, amount: computeVoucherTotals(v.lines, v.shippingPayee, v.shippingFee).payableAmount, doc: { kind: 'purchaseVoucher' as const, id: v.id } }));

  // [GIẢ ĐỊNH] Số thanh toán của hóa đơn gồm cả chiết khấu thanh toán; chưa tính trả lại hàng đối trừ công nợ.
  type Payment = { docId: ID; date: ISODate; no: string; amount: number; doc: NonNullable<ReportRow['doc']> };
  const payments: Payment[] = cashStore.vouchers
    .filter((v) => v.kind === (receivable ? 'receipt' : 'payment') && v.postingDate <= params.to)
    .flatMap((v) =>
      v.settlements
        .filter((s) => s.docId && s.amount + s.discount > 0)
        .map((s) => ({ docId: s.docId, date: v.voucherDate, no: v.voucherNo, amount: s.amount + s.discount, doc: { kind: 'cashVoucher' as const, id: v.id, cash: { kind: v.kind, method: v.method } } })),
    );
  // Đối trừ chứng từ và bù trừ công nợ cũng là thanh toán của hóa đơn.
  for (const o of debtOffsetStore.offsets) {
    if (o.kind !== kind || o.offsetDate > params.to) continue;
    for (const l of o.lines) payments.push({ docId: l.debtDocId, date: l.paymentDate, no: l.paymentNo, amount: l.amount, doc: { kind: l.paymentKind, id: l.paymentDocId } });
  }
  for (const n of debtOffsetStore.nettings) {
    if (n.date > params.to) continue;
    for (const l of receivable ? n.receivables : n.payables) payments.push({ docId: l.docId, date: n.date, no: n.voucherNo, amount: l.amount, doc: { kind: 'netting', id: n.id } });
  }
  const paidOf = groupBy(payments, (p) => p.docId);

  const accountName = accounts.find((a) => a.code === main)?.name ?? '';
  const columns: ReportColumn[] = [
    day('docDate', 'Ngày CT', 85, 'Chứng từ công nợ'),
    text('docNo', 'Số CT', 90, { group: 'Chứng từ công nợ', link: true }),
    text('invoiceNo', 'Số hóa đơn', 90, { group: 'Chứng từ công nợ' }),
    figure('amount', 'Số tiền', 100, 'Chứng từ công nợ'),
    day('payDate', 'Ngày CT', 85, 'Chứng từ thanh toán'),
    text('payNo', 'Số CT', 90, { group: 'Chứng từ thanh toán' }),
    figure('paid', 'Số tiền', 100, 'Chứng từ thanh toán'),
    figure('diff', 'Chênh lệch', 100),
  ];
  const byPartner = groupBy(docs, (d) => d.partnerId);
  const sheets = ctx.partners.flatMap((partner): PaperSheet[] => {
    const own = byPartner.get(partner.id);
    if (!own) return [];
    const rows = own
      .sort((a, b) => a.date.localeCompare(b.date) || a.docNo.localeCompare(b.docNo))
      .flatMap((d) => {
        const pays = paidOf.get(d.id) ?? [];
        const paid = sum(pays, (p) => p.amount);
        const lines = pays.length ? pays : [null];
        return [
          ...lines.map((p, i) =>
            row(
              `${d.id}|${i}`,
              {
                ...(i === 0 ? { docDate: d.date, docNo: d.docNo, invoiceNo: d.invoiceNo, amount: d.amount } : {}),
                ...(p ? { payDate: p.date, payNo: p.no, paid: p.amount } : {}),
              },
              { doc: i === 0 ? d.doc : p!.doc },
            ),
          ),
          row(`${d.id}|sum`, { amount: d.amount, paid, diff: d.amount - paid }, { strong: true, label: 'Cộng', labelSpan: 3 }),
        ];
      });
    const total = own.reduce((t, d) => t + d.amount, 0);
    const paidTotal = own.reduce((t, d) => t + sum(paidOf.get(d.id) ?? [], (p) => p.amount), 0);
    return [
      {
        id: partner.id,
        title: receivable ? 'Đối chiếu chứng từ công nợ phải thu và chứng từ thanh toán' : 'Đối chiếu chứng từ công nợ phải trả và chứng từ thanh toán',
        subtitle: rangeText(params.from, params.to),
        tables: [
          {
            lines: [
              { text: `Tài khoản:  ${main} - ${accountName}`, bold: true },
              { text: `${receivable ? 'Mã khách hàng' : 'Mã nhà cung cấp'}:  ${partner.code}          ${receivable ? 'Tên khách hàng' : 'Tên nhà cung cấp'}:  ${partner.name}`, bold: true },
            ],
            columns,
            rows: [...rows, row('total', { amount: total, paid: paidTotal, diff: total - paidTotal }, { strong: true, label: 'Tổng cộng', labelSpan: 3 })],
          },
        ],
        signs: SIGNS,
      },
    ];
  });
  return paper(sheets);
}

/* ---------- Đối chiếu kho và sổ cái ---------- */

// [GIẢ ĐỊNH] Bỏ TK 1562 (chi phí thu mua): phí được chuyển vào TK kho nên số dư về 0, và sổ kho không có số lượng cho khoản này.
// Lấy cả TK 156 (gồm 1561, 1562 phí thu mua, 1567): giá lô đã gồm phí vận chuyển, chứng từ có thể ghi thẳng vào 156.
const INVENTORY_ROOTS = ['151', '152', '153', '154', '155', '156', '157', '158'];
const OPENING_REASONS = [
  'Số dư đầu kỳ lệch có thể do tổng số dư đầu kỳ của các tài khoản kho khác với tổng số tồn kho của các kho. Vui lòng kiểm tra lại trên Nghiệp vụ\\Nhập số dư ban đầu (đối chiếu số dư TK kho trên Số dư tài khoản và số tồn kho trên Tồn kho vật tư, hàng hóa).',
  'Số dư đầu kỳ lệch có thể do sai lệch từ các chứng từ phát sinh kỳ trước. Vui lòng xem báo cáo này của kỳ trước để xác định chính xác nguyên nhân.',
];
const DETAIL_COLUMNS: ReportColumn[] = [
  day('date', 'Ngày hạch toán', 110),
  day('docDate', 'Ngày chứng từ', 110),
  text('docNo', 'Số chứng từ', 110),
  text('description', 'Diễn giải', 200),
  text('reason', 'Nguyên nhân lệch', 330),
  text('docType', 'Loại chứng từ', 150),
];

async function stockLedgerCheck(data: Data, params: ReportParams): Promise<ReportResult> {
  const prefixes = params.accountCodes.length ? params.accountCodes : INVENTORY_ROOTS;
  const items = new Map((await itemsDb.list()).map((i) => [i.id, i]));
  const lots = new Map(inventoryDb.lots().map((l) => [l.id, l]));
  const warehouses = new Set(params.warehouseCodes);
  /** Giá trị một dòng sổ kho theo giá chưa thuế, cùng cách tính với sổ cái. */
  const valueOf = (m: Awaited<ReturnType<typeof stockMovements>>[number]) => {
    const lot = m.lotId ? lots.get(m.lotId) : undefined;
    if (!lot) return 0;
    const share = lot.vatShare ?? 0;
    return m.inValue - Math.round(m.inValue * share) - (m.outValue - Math.round(m.outValue * share));
  };
  const movements = (await stockMovements()).filter(
    (m) => startsWithAny(items.get(m.itemId)?.inventoryAccount || '1561', prefixes) && (!warehouses.size || warehouses.has(m.warehouseCode)),
  );
  // Chuyển kho không có bút toán; dòng mẫu không có chứng từ tính vào tồn đầu kỳ như sổ cái.
  const isOpening = (m: (typeof movements)[number]) => m.type === 'opening' || !m.doc;
  const isTransfer = (m: (typeof movements)[number]) => m.type === 'transferIn' || m.type === 'transferOut';
  const opening = sum(movements.filter(isOpening), valueOf);
  const moves = movements.filter((m) => !isOpening(m) && !isTransfer(m)).map((m) => ({ m, value: valueOf(m) }));

  const { book } = data;
  const monthly = params.statBy === 'month';
  const periods: { key: string; label: string; from: ISODate; to: ISODate }[] = [];
  for (let d = dayjs(params.from); !d.isAfter(dayjs(params.to)); d = d.add(1, 'day')) {
    const iso = d.format(ISO_DATE);
    const key = monthly ? iso.slice(0, 7) : iso;
    const last = periods[periods.length - 1];
    if (last && last.key === key) last.to = iso;
    else periods.push({ key, label: monthly ? `${iso.slice(5, 7)}/${iso.slice(0, 4)}` : fmtDate(iso), from: iso, to: iso });
  }

  const startLedger = book.net(prefixes, dayBefore(params.from));
  const startStock = opening + sum(moves.filter(({ m }) => m.date < params.from), (x) => x.value);
  const openingRow = (): ReportRow =>
    row(
      'open',
      { period: fmtDate(dayBefore(params.from)), debit: 0, credit: 0, balance: startLedger, stockIn: 0, stockOut: 0, stock: startStock, diffIn: 0, diffOut: 0, diffBalance: startLedger - startStock, detail: 'Xem chi tiết' },
      {
        strong: true,
        detail: {
          title: `Danh sách chứng từ có thể lệch giữa kho và sổ cái ${fmtDate(dayBefore(params.from))}`,
          columns: DETAIL_COLUMNS,
          rows: OPENING_REASONS.map((reason, i) => row(`r${i}`, { reason })),
        },
      },
    );

  const rows: ReportRow[] = [];
  let stockBalance = startStock;
  for (const p of periods) {
    const inPeriod = moves.filter(({ m }) => m.date >= p.from && m.date <= p.to);
    const stockIn = sum(inPeriod.filter((x) => x.value > 0), (x) => x.value);
    const stockOut = sum(inPeriod.filter((x) => x.value < 0), (x) => -x.value);
    stockBalance += stockIn - stockOut;
    const debit = book.turnover(prefixes, 'debit', p.from, p.to);
    const credit = book.turnover(prefixes, 'credit', p.from, p.to);
    const balance = book.net(prefixes, p.to);
    if (!debit && !credit && !stockIn && !stockOut) continue;
    const diffs = { diffIn: debit - stockIn, diffOut: credit - stockOut, diffBalance: balance - stockBalance };

    // Chứng từ có giá trị khác nhau giữa sổ cái và sổ kho trong kỳ.
    const ledgerOf = new Map<string, number>();
    const meta = new Map<string, { date: ISODate; docDate: ISODate; description: string; docType: string }>();
    for (const e of data.entries.filter(inRange(p.from, p.to))) {
      const net = (startsWithAny(e.debit, prefixes) ? e.amount : 0) - (startsWithAny(e.credit, prefixes) ? e.amount : 0);
      if (!net) continue;
      ledgerOf.set(e.source.docNo, (ledgerOf.get(e.source.docNo) ?? 0) + net);
      meta.set(e.source.docNo, { date: e.date, docDate: e.source.docDate, description: e.source.reason, docType: types.get(e.source.type) ?? '' });
    }
    const stockOf = new Map<string, number>();
    for (const { m, value } of inPeriod) {
      stockOf.set(m.docNo, (stockOf.get(m.docNo) ?? 0) + value);
      if (!meta.has(m.docNo)) meta.set(m.docNo, { date: m.date, docDate: m.voucherDate, description: m.description, docType: m.type === 'purchase' ? 'Mua hàng chưa thanh toán' : m.type === 'sale' ? 'Phiếu xuất kho' : 'Phiếu nhập kho' });
    }
    const odd = [...new Set([...ledgerOf.keys(), ...stockOf.keys()])].filter((no) => (ledgerOf.get(no) ?? 0) !== (stockOf.get(no) ?? 0));
    const detailRows = odd.map((no) =>
      row(no, {
        ...meta.get(no),
        docNo: no,
        reason: (ledgerOf.get(no) ?? 0) > (stockOf.get(no) ?? 0) ? 'Giá trị ghi sổ cái lớn hơn giá trị theo sổ kho (hoặc chưa có chứng từ nhập, xuất kho).' : 'Giá trị theo sổ kho lớn hơn giá trị ghi sổ cái (hoặc chưa ghi sổ).',
      }),
    );
    const differs = diffs.diffIn !== 0 || diffs.diffOut !== 0 || diffs.diffBalance !== 0;
    rows.push(
      row(
        p.key,
        { period: p.label, debit, credit, balance, stockIn, stockOut, stock: stockBalance, ...diffs, detail: differs ? 'Xem chi tiết' : '' },
        differs
          ? {
              detail: {
                title: `Danh sách chứng từ có thể lệch giữa kho và sổ cái ${p.label}`,
                columns: DETAIL_COLUMNS,
                rows: detailRows.length ? detailRows : [row('carry', { reason: OPENING_REASONS[1]! })],
              },
            }
          : {},
      ),
    );
  }
  const first = openingRow();
  const shown = [first, ...rows].filter((r) => !params.onlyDiff || r.cells.diffIn !== 0 || r.cells.diffOut !== 0 || r.cells.diffBalance !== 0);
  const columns: ReportColumn[] = [
    text('period', 'Kỳ đối chiếu', 100),
    amount('debit', 'Phát sinh Nợ', 105, { group: 'Theo sổ cái' }),
    amount('credit', 'Phát sinh Có', 105, { group: 'Theo sổ cái' }),
    amount('balance', 'Số dư', 105, { group: 'Theo sổ cái', sum: false }),
    amount('stockIn', 'Nhập kho', 105, { group: 'Theo số kho' }),
    amount('stockOut', 'Xuất kho', 105, { group: 'Theo số kho' }),
    amount('stock', 'Tồn kho', 105, { group: 'Theo số kho', sum: false }),
    amount('diffIn', 'PS Nợ - Nhập kho', 105, { group: 'Chênh lệch' }),
    amount('diffOut', 'PS Có - Xuất kho', 105, { group: 'Chênh lệch' }),
    amount('diffBalance', 'Số dư - Tồn kho', 105, { group: 'Chênh lệch', sum: false }),
    text('detail', 'Chi tiết chênh lệch', 105, { detail: true }),
  ];
  return table('Báo cáo đối chiếu kho và sổ cái', `Kỳ đối chiếu: ${monthly ? 'Tháng' : 'Ngày'}; ${rangeText(params.from, params.to)}`, columns, shown);
}

/* ---------- Đối chiếu sổ theo dõi CCDC, chi phí trả trước và sổ cái ---------- */

async function toolLedgerCheck(data: Data, params: ReportParams): Promise<ReportResult> {
  const account = params.accountNo || '242';
  const names = new Map((await accountsDb.list()).map((a) => [a.code, a.name]));
  // Sổ theo dõi: số phân bổ của từng chứng từ phân bổ CCDC vào tài khoản này (bên Có).
  const tracked = toolStore.costVouchers
    .filter((v) => v.postingDate >= params.from && v.postingDate <= params.to)
    .map((v) => ({ v, value: sum(costJournal(v).filter((l) => l.creditAccount.startsWith(account)), (l) => l.amount) }))
    .filter((x) => x.value);
  const booked = groupBy(
    data.entries.filter((e) => e.source.type === 'PBCC' && e.credit.startsWith(account) && e.date >= params.from && e.date <= params.to),
    (e: Posting) => e.source.docNo,
  );
  const docNos = [...new Set([...tracked.map((x) => x.v.voucherNo), ...booked.keys()])].sort();
  const lines = docNos.map((no) => {
    const own = tracked.find((x) => x.v.voucherNo === no);
    const ledger = booked.get(no) ?? [];
    const ledgerValue = sum(ledger, (e) => e.amount);
    return { no, own, first: ledger[0], ledgerValue, diff: (own?.value ?? 0) - ledgerValue };
  });
  const shown = lines.filter((l) => !params.onlyDiff || l.diff !== 0);
  const columns: ReportColumn[] = [
    day('date', 'Ngày ghi sổ', 80, 'Sổ theo dõi CCDC, chi phí trả trước'),
    day('docDate', 'Ngày CT', 80, 'Sổ theo dõi CCDC, chi phí trả trước'),
    text('docNo', 'Số CT', 90, { group: 'Sổ theo dõi CCDC, chi phí trả trước', link: true }),
    text('docType', 'Loại chứng từ', 130, { group: 'Sổ theo dõi CCDC, chi phí trả trước' }),
    figure('value', 'Số tiền', 100, 'Sổ theo dõi CCDC, chi phí trả trước'),
    day('ledgerDate', 'Ngày HT', 80, 'Sổ cái'),
    day('ledgerDocDate', 'Ngày CT', 80, 'Sổ cái'),
    text('ledgerNo', 'Số CT', 90, { group: 'Sổ cái' }),
    text('description', 'Diễn giải', 160, { group: 'Sổ cái' }),
    figure('ledgerValue', 'Số tiền', 100, 'Sổ cái'),
    figure('diff', 'Chênh lệch', 100),
  ];
  const body = shown.map((l) =>
    row(
      l.no,
      {
        ...(l.own ? { date: l.own.v.postingDate, docDate: l.own.v.voucherDate, docNo: l.no, docType: 'Phân bổ công cụ dụng cụ', value: l.own.value } : {}),
        ...(l.first ? { ledgerDate: l.first.date, ledgerDocDate: l.first.source.docDate, ledgerNo: l.no, description: l.first.source.reason, ledgerValue: l.ledgerValue } : {}),
        diff: l.diff,
      },
      { doc: l.first?.source.doc },
    ),
  );
  const total = (key: 'value' | 'ledgerValue' | 'diff') => sum(shown, (l) => (key === 'value' ? (l.own?.value ?? 0) : key === 'ledgerValue' ? l.ledgerValue : l.diff));
  const sums = { value: total('value'), ledgerValue: total('ledgerValue'), diff: total('diff') };
  return paper([
    {
      id: account,
      title: 'Báo cáo đối chiếu sổ theo dõi CCDC, chi phí trả trước và sổ cái',
      subtitle: rangeText(params.from, params.to),
      tables: [
        {
          lines: [{ text: `Tài khoản:  ${[account, names.get(account)].filter(Boolean).join(' - ')}`, bold: true }],
          columns,
          rows: [
            ...(body.length ? body : [row('blank', {})]),
            row('sum', sums, { strong: true, label: 'Cộng', labelSpan: 4 }),
            row('total', sums, { strong: true, label: 'Tổng cộng', labelSpan: 4 }),
          ],
        },
      ],
      signs: [],
    },
  ]);
}

/* ---------- Kiểm tra nguyên nhân lệch sổ cái (Chứng từ ghi sổ) ---------- */

function ledgerCauseCheck(data: Data, params: ReportParams): ReportResult {
  const posted = data.entries.filter(inRange(params.from, params.to));
  const first: PaperTable = {
    lines: [{ text: '1. Các chứng từ ghi sổ có tháng khác với tháng của chứng từ gốc được chọn', bold: true }],
    columns: [
      day('date', 'Ngày chứng từ', 80, 'Chứng từ ghi sổ'),
      text('docNo', 'Số chứng từ', 70, { group: 'Chứng từ ghi sổ' }),
      text('description', 'Diễn giải', 140, { group: 'Chứng từ ghi sổ' }),
      figure('amount', 'Số tiền', 90, 'Chứng từ ghi sổ'),
      day('srcDate', 'Ngày hạch toán', 80, 'Chứng từ gốc'),
      day('srcDocDate', 'Ngày chứng từ', 80, 'Chứng từ gốc'),
      text('srcNo', 'Số chứng từ', 80, { group: 'Chứng từ gốc' }),
      text('srcDescription', 'Diễn giải', 160, { group: 'Chứng từ gốc' }),
      text('debit', 'TK Nợ', 55, { group: 'Chứng từ gốc' }),
      text('credit', 'TK Có', 55, { group: 'Chứng từ gốc' }),
      figure('srcAmount', 'Số tiền', 90, 'Chứng từ gốc'),
    ],
    // Phần mềm chưa lập chứng từ ghi sổ nên không có dòng nào.
    rows: [row('blank', {}), row('sum', {}, { strong: true, label: 'Cộng', labelSpan: 3 }), row('total', {}, { strong: true, label: 'Tổng cộng', labelSpan: 3 })],
  };
  const second: PaperTable = {
    lines: [{ text: '2. Các chứng từ chưa được lập chứng từ ghi sổ', bold: true }],
    columns: [
      day('date', 'Ngày hạch toán', 85),
      day('docDate', 'Ngày chứng từ', 85),
      text('docNo', 'Số chứng từ', 90, { link: true }),
      text('description', 'Diễn giải', 330),
      text('debit', 'TK Nợ', 60),
      text('credit', 'TK Có', 60),
      figure('amount', 'Số tiền', 100),
    ],
    rows: posted.map((e, i) =>
      row(`${i}`, { date: e.date, docDate: e.source.docDate, docNo: e.source.docNo, description: e.source.description, debit: e.debit, credit: e.credit, amount: e.amount }, { doc: e.source.doc }),
    ),
  };
  return paper([{ id: 'cause', title: 'Báo cáo kiểm tra nguyên nhân lệch sổ cái (Hình thức chứng từ ghi sổ)', subtitle: rangeText(params.from, params.to), tables: [first, second], signs: [] }]);
}

/* ---------- Báo cáo chưa có dữ liệu nguồn: chỉ có khung ---------- */

const subtitleOfMonth = (params: ReportParams) => {
  const month = Number(params.from.slice(5, 7));
  return params.timeStep === 'quarter' ? `Quý ${Math.ceil(month / 3)} năm ${params.from.slice(0, 4)}` : `Tháng ${String(month).padStart(2, '0')} năm ${params.from.slice(0, 4)}`;
};

/**
 * Tình hình phân bổ chi phí mua hàng: mỗi chứng từ chi phí (mua không qua kho, dòng TK 1562) trong kỳ và các chứng từ mua
 * hàng nhận phân bổ từ tab "Chi phí". Chênh lệch = tổng chi phí − số đã phân bổ.
 */
const purchaseCostAllocation = (_: Data, params: ReportParams) => {
  const rows: ReportRow[] = [];
  const cost = purchaseStore.vouchers
    .filter((v) => isPurchaseCostVoucher(v) && v.postingDate >= params.from && v.postingDate <= params.to)
    .sort((a, b) => a.postingDate.localeCompare(b.postingDate) || a.voucherNo.localeCompare(b.voucherNo));
  let totalCost = 0;
  let totalAllocated = 0;
  for (const v of cost) {
    const total = purchaseCostTotal(v);
    const targets = purchaseStore.vouchers.flatMap((p) => (p.costLinks ?? []).filter((l) => l.costVoucherId === v.id).map((l) => ({ voucher: p, amount: l.amount })));
    const allocated = sum(targets, (t) => t.amount);
    totalCost += total;
    totalAllocated += allocated;
    const head: Cells = { date: v.postingDate, docDate: v.voucherDate, docNo: v.voucherNo, amount: total, diff: total - allocated };
    const doc = { kind: 'purchaseVoucher' as const, id: v.id };
    if (!targets.length) rows.push(row(v.id, head, { doc }));
    targets.forEach((t, i) =>
      rows.push(
        row(`${v.id}-${t.voucher.id}`, { ...(i === 0 ? head : {}), purchaseDate: t.voucher.postingDate, purchaseDocDate: t.voucher.voucherDate, purchaseNo: t.voucher.voucherNo, purchaseAmount: t.amount }, { doc }),
      ),
    );
  }
  rows.push(row('sum', { amount: totalCost, purchaseAmount: totalAllocated, diff: totalCost - totalAllocated }, { strong: true, label: 'Tổng cộng', labelSpan: 3 }));
  const columns = [
    day('date', 'Ngày hạch toán', 90, 'Chứng từ chi phí mua hàng'),
    day('docDate', 'Ngày chứng từ', 90, 'Chứng từ chi phí mua hàng'),
    text('docNo', 'Số chứng từ', 90, { group: 'Chứng từ chi phí mua hàng' }),
    figure('amount', 'Số tiền', 100, 'Chứng từ chi phí mua hàng'),
    day('purchaseDate', 'Ngày hạch toán', 90, 'Chứng từ mua hàng được phân bổ'),
    day('purchaseDocDate', 'Ngày chứng từ', 90, 'Chứng từ mua hàng được phân bổ'),
    text('purchaseNo', 'Số chứng từ', 90, { group: 'Chứng từ mua hàng được phân bổ' }),
    figure('purchaseAmount', 'Số tiền', 100, 'Chứng từ mua hàng được phân bổ'),
    figure('diff', 'Chênh lệch', 100),
  ];
  return paper([
    { id: 'allocation', title: 'Tình hình phân bổ chi phí mua hàng', subtitle: rangeText(params.from, params.to), tables: [{ columns, rows }], signs: SIGNS },
  ]);
};

const purchaseCostCheck = (_: Data, params: ReportParams) =>
  paper([
    frameSheet(
      'cost',
      'Đối chiếu chi phí mua trên chứng từ mua hàng và chứng từ chi phí',
      rangeText(params.from, params.to),
      {
        columns: [
          day('date', 'Ngày hạch toán', 90, 'Chứng từ mua hàng'),
          day('docDate', 'Ngày chứng từ', 90, 'Chứng từ mua hàng'),
          text('docNo', 'Số chứng từ', 90, { group: 'Chứng từ mua hàng' }),
          text('account', 'TK kho/chi phí', 80, { group: 'Chứng từ mua hàng' }),
          figure('amount', 'Số tiền', 100, 'Chứng từ mua hàng'),
          day('costDate', 'Ngày hạch toán', 90, 'Chứng từ chi phí mua hàng'),
          day('costDocDate', 'Ngày chứng từ', 90, 'Chứng từ chi phí mua hàng'),
          text('costNo', 'Số chứng từ', 90, { group: 'Chứng từ chi phí mua hàng' }),
          text('costAccount', 'TK chi phí', 80, { group: 'Chứng từ chi phí mua hàng' }),
          figure('costAmount', 'Số tiền', 100, 'Chứng từ chi phí mua hàng'),
          figure('diff', 'Chênh lệch', 100),
        ],
      },
      { sums: ['Tổng cộng'], blank: false, signs: SIGNS },
    ),
  ]);

const assetLedgerCheck = (_: Data, params: ReportParams) =>
  paper([
    frameSheet(
      'asset',
      'Báo cáo đối chiếu sổ tài sản và sổ cái',
      rangeText(params.from, params.to),
      {
        lines: [{ text: 'Tài khoản:', bold: true }],
        columns: [
          day('date', 'Ngày ghi sổ', 80, 'Sổ tài sản'),
          day('docDate', 'Ngày CT', 80, 'Sổ tài sản'),
          text('docNo', 'Số CT', 90, { group: 'Sổ tài sản' }),
          text('docType', 'Loại chứng từ', 130, { group: 'Sổ tài sản' }),
          figure('value', 'Số tiền', 100, 'Sổ tài sản'),
          day('ledgerDate', 'Ngày HT', 80, 'Sổ cái'),
          day('ledgerDocDate', 'Ngày CT', 80, 'Sổ cái'),
          text('ledgerNo', 'Số CT', 90, { group: 'Sổ cái' }),
          text('description', 'Diễn giải', 160, { group: 'Sổ cái' }),
          figure('ledgerValue', 'Số tiền', 100, 'Sổ cái'),
          figure('diff', 'Chênh lệch', 100),
        ],
      },
      { sums: ['Cộng', 'Tổng cộng'] },
    ),
  ]);

const taxLedgerCheck = (_: Data, params: ReportParams) => {
  const sheet = frameSheet(
    'tax',
    'Báo cáo đối chiếu bảng kê thuế và sổ cái',
    subtitleOfMonth(params),
    {
      lines: [{ text: 'Tài khoản:', bold: true }],
      columns: [
        day('date', 'Ngày hạch toán', 80, 'Sổ cái'),
        day('docDate', 'Ngày chứng từ', 80, 'Sổ cái'),
        text('docNo', 'Số chứng từ', 80, { group: 'Sổ cái' }),
        text('docType', 'Loại chứng từ', 80, { group: 'Sổ cái' }),
        text('description', 'Diễn giải', 130, { group: 'Sổ cái' }),
        figure('amount', 'Số tiền', 90, 'Sổ cái'),
        day('invoiceDate', 'Ngày HĐ', 80, 'Thuế'),
        text('invoiceNo', 'Số HĐ', 80, { group: 'Thuế' }),
        text('goodsGroup', 'Nhóm HHDV', 90, { group: 'Thuế' }),
        text('rate', 'Thuế suất (%)', 70, { group: 'Thuế' }),
        figure('taxAmount', 'Số tiền', 90, 'Thuế'),
        text('declared', 'Kỳ kê khai lên bảng kê', 100, { group: 'Thuế' }),
        figure('diff', 'Chênh lệch', 90),
      ],
    },
    { sums: ['Cộng'], middle: [row('cause', {}, { strong: true, label: 'Nguyên nhân chênh lệch', labelSpan: 5 }), row('total', {}, { strong: true, label: 'Tổng cộng', labelSpan: 5 })] },
  );
  return paper([sheet]);
};

const emptyTable = (title: string, subtitle: (params: ReportParams) => string, columns: ReportColumn[], note?: string) => (_: Data, params: ReportParams) =>
  table(title, subtitle(params), columns, [], { note });

const purchaseInvoiceColumns = (group: string, last: ReportColumn[]): ReportColumn[] => [
  text(`${group}No`, 'Số HĐ', 90, { group }),
  day(`${group}Date`, 'Ngày HĐ', 90, group),
  text(`${group}Series`, 'Ký hiệu HĐ', 90, { group }),
  text(`${group}Form`, 'Mẫu số hóa đơn', 100, { group }),
  text(`${group}Goods`, 'Nhóm HHDV mua vào', 130, { group }),
  text(`${group}Seller`, 'Người bán', 160, { group }),
  text(`${group}Tax`, 'MST', 100, { group }),
  amount(`${group}Value`, 'Giá trị chưa thuế', 120, { group }),
  amount(`${group}Vat`, 'Tiền thuế', 110, { group }),
  ...last,
];

const REPORTS: Record<ReconcileReportId, (data: Data, params: ReportParams) => ReportResult | Promise<ReportResult>> = {
  purchaseCostAllocation,
  purchaseCostCheck,
  payableMatch: (_, params) => debtMatch('payable', params),
  receivableMatch: (_, params) => debtMatch('receivable', params),
  purchaseInvoiceCheck: emptyTable(
    'Đối chiếu thông tin hóa đơn trên bảng kê mua vào và chứng từ',
    subtitleOfMonth,
    [
      text('docNo', 'Số CT', 90),
      day('docDate', 'Ngày CT', 90),
      day('postingDate', 'Ngày HT', 90),
      ...purchaseInvoiceColumns('declared', [text('period', 'Kỳ kê khai', 90, { group: 'declared' })]).map((c) => ({ ...c, group: 'Thông tin trên bảng kê mua vào' })),
      ...purchaseInvoiceColumns('voucher', []).map((c) => ({ ...c, group: 'Thông tin trên chứng từ' })),
    ],
  ),
  taxLedgerCheck,
  stockLedgerCheck,
  assemblyCheck: emptyTable('Đối chiếu giá trị nhập, xuất kho của lệnh lắp ráp, tháo dỡ', (p) => rangeText(p.from, p.to), [
    day('orderDate', 'Ngày lệnh LR/TD', 110),
    text('orderNo', 'Số lệnh LR/TD', 110),
    text('receiptNo', 'Số phiếu nhập', 110),
    amount('receiptValue', 'Giá trị nhập', 120),
    text('issueNo', 'Số phiếu xuất', 110),
    amount('issueValue', 'Giá trị xuất', 120),
    amount('diff', 'Chênh lệch', 120),
    text('docType', 'Loại chứng từ', 160),
  ]),
  stockKeeperCheck: emptyTable('Đối chiếu nhập xuất giữa kế toán và thủ kho', (p) => `Kho: <<Tất cả>>; ${rangeText(p.from, p.to)}`, [
    text('itemName', 'Tên hàng', 200),
    day('date', 'Ngày hạch toán', 100),
    day('docDate', 'Ngày chứng từ', 100),
    day('keeperDate', 'Ngày ghi sổ kho', 100),
    text('docNo', 'Số chứng từ', 110, { link: true }),
    text('description', 'Diễn giải', 240),
    text('unit', 'ĐVT', 60),
    ...(['Số lượng nhập', 'Số lượng xuất'] as const).flatMap((group) => {
      const key = group === 'Số lượng nhập' ? 'in' : 'out';
      return [
        amount(`${key}Account`, 'Số kế toán', 100, { group }),
        amount(`${key}Keeper`, 'Số kho', 100, { group }),
        amount(`${key}Diff`, 'Chênh lệch', 100, { group }),
      ];
    }),
  ]),
  assetLedgerCheck,
  toolLedgerCheck,
  costPeriodCheck: emptyTable(
    'Báo cáo đối chiếu giá thành và giá trị nhập kho',
    (p) => rangeText(p.from, p.to),
    [text('costObject', 'Đối tượng THCP', 220), amount('value', 'Giá trị nhập kho', 140), amount('cost', 'Giá thành', 140), amount('diff', 'Chênh lệch', 140)],
  ),
  ledgerCauseCheck,
  unpostedVouchers: emptyTable(
    'Liệt kê các chứng từ đã ghi sổ nhưng không lên số liệu trên sổ',
    (p) => rangeText(p.from, p.to),
    [
      text('docType', 'Loại chứng từ', 160),
      day('date', 'Ngày hạch toán', 100),
      day('docDate', 'Ngày chứng từ', 100),
      text('docNo', 'Số chứng từ', 110, { link: true }),
      text('description', 'Diễn giải', 300),
      text('debit', 'TK Nợ', 80),
      text('credit', 'TK Có', 80),
      amount('amount', 'Số tiền', 140),
    ],
    'Hướng dẫn xử lý: Thực hiện bỏ ghi và ghi sổ lại chứng từ hoặc vào Tiện ích/Bảo trì dữ liệu',
  ),
};

export const reconcileReportsDb = {
  async run(id: ReconcileReportId, params: ReportParams): Promise<ReportResult> {
    await delay(100);
    return REPORTS[id](await load({ ...params, currency: '' }), params);
  },
};
