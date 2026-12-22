/** Mô phỏng các truy vấn báo cáo công nợ phải trả (Mua hàng → Báo cáo → Công nợ) của backend. */
import {
  computeVoucherTotals,
  isOverdue,
  type ID,
  type ISODate,
  type PaperSheet,
  type PayableReportId,
  type ReportColumn,
  type ReportParams,
  type ReportResult,
  type ReportRow,
} from '@foodland/shared';
import dayjs from './lib/dayjs';
import { fmtDate, fmtNumber, ISO_DATE } from './lib/format';
import { cashStore } from './source';
import { clone, delay } from './delay';
import {
  agingCells,
  agingColumns,
  balanceColumns,
  debtContext,
  ledgerGroups,
  mergeEntries,
  openDocs,
  sheetPartner,
  split,
  sides,
  turnover,
  turnoverCells,
  turnoverColumns,
  NO_GROUP,
  type DebtContext,
  type Entry,
} from './debtReportParts';
import { debtsDb } from './source';
import { openingStore, partnerOpeningDocs } from './source';
import { payableEntries } from './payableLedger';
import { purchaseReturnStore } from './source';
import { purchaseStore } from './source';
import { blank, col, date, groupBy, money, sum } from './reportColumns';

const ACCOUNT = '331';
const CODE = col('code', 'Mã nhà cung cấp', { width: 100 });
const NAME = col('name', 'Tên nhà cung cấp', { width: 240 });
const VOUCHER = col('voucherNo', 'Số chứng từ', { width: 110, link: true });
const supplierName = (name: string) => `Tên nhà cung cấp: ${name}`;
const period = (p: ReportParams) => `Từ ngày ${fmtDate(p.from)} đến ngày ${fmtDate(p.to)}`;
const asOf = (p: ReportParams) => `Tài khoản: ${ACCOUNT}; Đến ngày ${fmtDate(p.to)}`;

function summary(ctx: DebtContext): ReportResult {
  const rows = turnover(ctx, payableEntries(ctx.params.to)).map((t): ReportRow => ({
    id: t.partner.id,
    cells: { code: t.partner.code, name: t.partner.name, account: ACCOUNT, ...turnoverCells(t) },
  }));
  return { kind: 'table', columns: [CODE, NAME, col('account', 'TK công nợ', { width: 70 }), ...turnoverColumns], groups: [{ id: 'all', rows }] };
}

const MERGED_LABEL: Partial<Record<Entry['category'], string>> = { goods: 'Tiền hàng', vat: 'Thuế GTGT', shipping: 'Phí vận chuyển', return: 'Hàng mua trả lại' };
const mergedLabel = (e: Entry) => MERGED_LABEL[e.category] ?? e.description;

function detail(ctx: DebtContext): ReportResult {
  const balanceCells = (value: number) => ({ balanceDebit: sides(value).debit, balanceCredit: sides(value).credit });
  const { merge, mergeTax } = ctx.params;
  return {
    kind: 'table',
    columns: [
      date('postingDate', 'Ngày hạch toán'),
      date('date', 'Ngày chứng từ'),
      VOUCHER,
      col('description', 'Diễn giải', { width: 195 }),
      col('account', 'TK công nợ', { width: 70 }),
      col('contra', 'TK đối ứng', { width: 70 }),
      money('debit', 'Nợ', { group: 'Phát sinh' }),
      money('credit', 'Có', { group: 'Phát sinh' }),
      ...balanceColumns('balance', 'Số dư', { sum: false }),
    ],
    groups: ledgerGroups(
      ctx,
      payableEntries(ctx.params.to),
      (e, balance) => ({ postingDate: e.postingDate, date: e.voucherDate, voucherNo: e.voucherNo, description: e.description, account: ACCOUNT, contra: e.account, debit: e.debit, credit: e.credit, ...balanceCells(balance) }),
      (balance) => ({ description: 'Số dư đầu kỳ', account: ACCOUNT, ...balanceCells(balance) }),
      (moves) =>
        mergeEntries(
          moves,
          (e) => ((e.category === 'vat' ? mergeTax : merge) ? `${e.docId}|${e.category}|${e.account}` : null),
          mergedLabel,
        ),
      (partner) => supplierName(partner.name),
    ),
  };
}

/* ---------- Theo hóa đơn ---------- */

interface Invoice {
  doc: NonNullable<ReportRow['doc']>;
  id: ID;
  supplierId: ID;
  buyerId: ID | null;
  postingDate: ISODate;
  voucherDate: ISODate;
  voucherNo: string;
  invoiceNo: string;
  dueDate: ISODate | null;
  description: string;
  amount: number;
  /** Đã trả trước ngày nhập số dư đầu kỳ. */
  paidBefore: number;
}

/** Mọi hóa đơn mua chịu (kể cả hóa đơn trong số dư đầu kỳ). */
function invoices(): Invoice[] {
  const result: Invoice[] = [];
  for (const v of purchaseStore.vouchers) {
    if (v.isPaid) continue;
    result.push({
      doc: { kind: 'purchaseVoucher', id: v.id },
      id: v.id,
      supplierId: v.supplierId,
      buyerId: v.buyerId,
      postingDate: v.postingDate,
      voucherDate: v.voucherDate,
      voucherNo: v.voucherNo,
      invoiceNo: v.invoiceNo,
      dueDate: v.dueDate,
      description: v.description,
      amount: computeVoucherTotals(v.lines, v.shippingPayee, v.shippingFee).payableAmount,
      paidBefore: 0,
    });
  }
  for (const row of openingStore.partners) {
    if (row.kind !== 'vendor' || !row.accountNo.startsWith('331')) continue;
    for (const doc of partnerOpeningDocs(row)) {
      if (doc.owed <= 0) continue;
      result.push({
        doc: { kind: 'opening', id: doc.id },
        id: doc.id,
        supplierId: row.partnerId,
        buyerId: doc.employeeId,
        postingDate: doc.date,
        voucherDate: doc.date,
        voucherNo: doc.docNo,
        invoiceNo: doc.invoiceNo,
        dueDate: doc.dueDate,
        description: 'Số dư đầu kỳ',
        amount: doc.amount,
        paidBefore: doc.amount - doc.owed,
      });
    }
  }
  return result.sort((a, b) => a.postingDate.localeCompare(b.postingDate) || a.voucherNo.localeCompare(b.voucherNo));
}

/** Khoản đầu kỳ và chứng từ mua có thể trùng ID số nên khóa kèm loại. */
const settledKey = (kind: string, id: ID) => `${kind}:${id}`;

/** Trả lại, chiết khấu thanh toán và số đã trả của từng hóa đơn đến hết ngày `to`. */
function settledUpTo(to: ISODate) {
  const result = new Map<ID, { returned: number; reduced: number; paid: number }>();
  const of = (id: ID) => {
    const found = result.get(id) ?? { returned: 0, reduced: 0, paid: 0 };
    result.set(id, found);
    return found;
  };
  const voucherOfLine = new Map(purchaseStore.vouchers.flatMap((v) => v.lines.map((l) => [l.id, v] as const)));
  for (const r of purchaseReturnStore.returns) {
    if (r.settlement !== 'offsetDebt' || r.postingDate > to) continue;
    for (const line of r.lines) {
      const voucher = voucherOfLine.get(line.purchaseVoucherLineId ?? '');
      if (voucher && !voucher.isPaid && voucher.postingDate <= to) of(settledKey('purchaseVoucher', voucher.id)).returned += line.amount + line.vatAmount;
    }
  }
  for (const v of cashStore.vouchers) {
    if (v.kind !== 'payment' || v.postingDate > to) continue;
    for (const s of v.settlements) {
      if (s.docKind !== 'purchaseVoucher' && s.docKind !== 'opening') continue;
      const key = settledKey(s.docKind, s.docId);
      of(key).paid += s.amount;
      of(key).reduced += s.discount;
    }
  }
  return result;
}

async function invoiceReport(ctx: DebtContext): Promise<ReportResult> {
  const { from, to, statBy, employeeId } = ctx.params;
  const openIds = new Set<ID>();
  if (statBy === 'periodAndOpen') {
    const rows = await debtsDb.list('payable', dayjs(from).subtract(1, 'day').format(ISO_DATE));
    for (const row of rows) for (const doc of row.docs) if (doc.outstanding > 0) openIds.add(doc.docId);
  }
  const settled = settledUpTo(to);
  const listed = invoices().filter((i) => ((i.postingDate >= from && i.postingDate <= to) || openIds.has(i.doc.id)) && (!employeeId || i.buyerId === employeeId));
  const bySupplier = groupBy(listed, (i) => i.supplierId);
  return {
    kind: 'table',
    columns: [
      { ...date('postingDate', 'Ngày hạch toán'), width: 86 },
      { ...date('date', 'Ngày chứng từ'), width: 86 },
      { ...VOUCHER, width: 90 },
      col('invoiceNo', 'Số hóa đơn', { width: 80 }),
      col('description', 'Diễn giải', { width: 130 }),
      { ...date('dueDate', 'Hạn thanh toán'), width: 86 },
      money('amount', 'Giá trị hóa đơn', { width: 105 }),
      blank('fxDifference', 'CL tỷ giá do đánh giá lại NT', 90),
      money('returned', 'Trả lại/giảm giá', { width: 90 }),
      money('reduced', 'CK thanh toán/giảm trừ khác', { width: 100 }),
      money('paid', 'Số đã trả', { width: 100 }),
      money('left', 'Số còn phải trả', { width: 105 }),
    ],
    groups: ctx.partners.flatMap((partner) => {
      const own = bySupplier.get(partner.id);
      if (!own) return [];
      const rows = own.map((i): ReportRow => {
        const part = settled.get(settledKey(i.doc.kind, i.id)) ?? { returned: 0, reduced: 0, paid: 0 };
        const paid = part.paid + i.paidBefore;
        return {
          id: i.id,
          doc: i.doc,
          cells: {
            postingDate: i.postingDate,
            date: i.voucherDate,
            voucherNo: i.voucherNo,
            invoiceNo: i.invoiceNo,
            description: i.description,
            dueDate: i.dueDate,
            amount: i.amount,
            returned: part.returned,
            reduced: part.reduced,
            paid,
            left: i.amount - part.returned - part.reduced - paid,
          },
        };
      });
      return [{ id: partner.id, title: supplierName(partner.name), rows }];
    }),
  };
}

/* ---------- Mẫu in ---------- */

const cell = (key: string, title: string, width: number, extra: Partial<ReportColumn> = {}): ReportColumn => ({ key, title, width, ...extra });
const num = (key: string, title: string, width: number, extra: Partial<ReportColumn> = {}): ReportColumn => ({ key, title, width, type: 'number', blankZero: true, ...extra });

/** Chi tiết theo mặt hàng: mỗi nhà cung cấp một trang; số dư dương là còn phải trả. */
function items(ctx: DebtContext): ReportResult {
  const columns: ReportColumn[] = [
    cell('postingDate', 'Ngày hạch toán', 80, { type: 'date' }),
    cell('date', 'Ngày chứng từ', 80, { type: 'date' }),
    cell('voucherNo', 'Số chứng từ', 80, { link: true }),
    cell('description', 'Diễn giải', 190),
    cell('account', 'TK đối ứng', 48),
    cell('unit', 'Đơn vị tính', 52),
    num('quantity', 'Số lượng', 58, { type: 'quantity' }),
    num('price', 'Đơn giá', 74),
    num('payable', 'Số phải trả', 86),
    num('returned', 'Trả lại/Giảm giá', 74),
    num('reduced', 'CK thanh toán/Giảm trừ khác', 78),
    num('paid', 'Số đã trả', 86),
    num('balance', 'Số dư', 90, { blankZero: false }),
  ];
  const byPartner = groupBy(payableEntries(ctx.params.to), (e) => e.partnerId);
  const sheets = ctx.partners.flatMap((partner): PaperSheet[] => {
    const parts = split(byPartner.get(partner.id) ?? [], ctx.params.from);
    if (!parts.opening && !parts.moves.length) return [];
    const moves = ctx.params.merge ? mergeEntries(parts.moves, (e) => (e.category === 'vat' ? `${e.docId}|vat` : null), mergedLabel) : parts.moves;
    const opening = -parts.opening;
    const of = (category: Entry['category'][], side: 'debit' | 'credit') => sum(moves.filter((e) => category.includes(e.category)), (e) => e[side]);
    const payable = sum(moves, (e) => e.credit);
    const returned = of(['return'], 'debit');
    const reduced = of(['paymentDiscount'], 'debit');
    const paid = of(['cash'], 'debit');
    const closing = opening + payable - returned - reduced - paid;
    let balance = opening;
    const total = (id: string, description: string): ReportRow => ({ id, strong: true, cells: { description, payable, returned, reduced, paid, balance: closing } });
    return [
      {
        id: partner.id,
        title: 'Chi tiết công nợ phải trả theo mặt hàng',
        subtitle: period(ctx.params),
        heading: `Tài khoản: ${ACCOUNT} - Phải trả cho người bán`,
        tables: [
          {
            caption: `Mã nhà cung cấp: ${partner.code} · Tên nhà cung cấp: ${partner.name}`,
            columns,
            letters: ['A', 'B', 'C', 'D', 'E', 'F', '1', '2', '3', '4', '5', '6', '7'],
            rows: [
              { id: 'open', cells: { description: 'Số dư đầu kỳ', balance: opening } },
              ...moves.map((e): ReportRow => {
                balance += e.credit - e.debit;
                return {
                  id: e.id,
                  doc: { kind: e.docKind, id: e.docId },
                  cells: {
                    postingDate: e.postingDate,
                    date: e.voucherDate,
                    voucherNo: e.voucherNo,
                    description: e.description,
                    account: e.account,
                    unit: e.unit ?? '',
                    quantity: e.quantity ?? null,
                    price: e.unitPrice ?? null,
                    payable: e.credit,
                    returned: e.category === 'return' ? e.debit : 0,
                    reduced: e.category === 'paymentDiscount' ? e.debit : 0,
                    paid: e.category === 'cash' ? e.debit : 0,
                    balance,
                  },
                };
              }),
              total('sum', 'Cộng'),
              total('total', 'Tổng cộng'),
            ],
          },
        ],
        notes: [
          `Công nợ đầu kỳ: ${fmtNumber(opening)}`,
          `Số phát sinh trong kỳ: ${fmtNumber(payable - returned - reduced)}`,
          `Số đã thanh toán: ${fmtNumber(paid)}`,
          `Công nợ còn lại: ${fmtNumber(closing)}`,
          'Số phải trả đã trừ chiết khấu trên hóa đơn. Số dư âm là đã trả trước.',
        ],
        signDate: true,
        signs: ['Người lập', 'Kế toán trưởng', 'Giám đốc'],
      },
    ];
  });
  return { kind: 'paper', sheets };
}

const BY_INVOICE_NOTE = 'Tính theo hóa đơn còn nợ, chưa trừ tiền đã trả trước và giảm trừ chưa gắn hóa đơn.';

/** Cột tuổi nợ cho mẫu in: đủ các khoảng như MISA, khoảng không có số thì để trống. */
const paperAgingColumns = (ctx: DebtContext) => agingColumns(ctx.params.ranges).map((c) => ({ ...c, width: 78, blankZero: true }));

const sumCells = (rows: ReportRow[], columns: ReportColumn[]) =>
  Object.fromEntries(columns.filter((c) => c.sum).map((c) => [c.key, sum(rows, (r) => Number(r.cells[c.key]) || 0)]));

async function aging(ctx: DebtContext): Promise<ReportResult> {
  const list = await openDocs(ctx, 'payable');
  if (!list.length) return { kind: 'paper', sheets: [] };
  const money = paperAgingColumns(ctx);
  const columns: ReportColumn[] = [cell('code', 'Mã nhà cung cấp', 54), cell('name', 'Tên nhà cung cấp', 100), cell('address', 'Địa chỉ', 70), ...money];
  const groups = [...groupBy(list, (r) => r.partner.groupCodes[0])].sort(([a], [b]) => ctx.groupName(a).localeCompare(ctx.groupName(b), 'vi'));
  const rows: ReportRow[] = [];
  const dataRows: ReportRow[] = [];
  for (const [code, own] of groups) {
    rows.push({ id: `g-${code ?? 'none'}`, banner: `Mã nhóm NCC: ${code ?? NO_GROUP} · Tên nhóm NCC: ${ctx.groupName(code)}`, cells: {} });
    for (const { partner, docs } of own) {
      const row = { id: partner.id, cells: { code: partner.code, name: partner.name, address: partner.address, ...agingCells(docs, ctx.params.to, ctx.params.ranges) } };
      rows.push(row);
      dataRows.push(row);
    }
  }
  rows.push({ id: 'total', strong: true, cells: { name: 'Tổng cộng', ...sumCells(dataRows, money) } });
  return {
    kind: 'paper',
    sheets: [{ id: 'aging', title: 'Phân tích công nợ phải trả theo tuổi nợ', subtitle: asOf(ctx.params), tables: [{ columns, rows }], notes: [BY_INVOICE_NOTE], signs: [] }],
  };
}

async function agingDetail(ctx: DebtContext): Promise<ReportResult> {
  const list = await openDocs(ctx, 'payable');
  const money = paperAgingColumns(ctx);
  const columns: ReportColumn[] = [
    cell('date', 'Ngày chứng từ', 74, { type: 'date' }),
    cell('voucherNo', 'Số chứng từ', 68, { link: true }),
    cell('invoiceDate', 'Ngày hóa đơn', 74, { type: 'date' }),
    cell('invoiceNo', 'Số hóa đơn', 54),
    cell('description', 'Diễn giải', 90),
    ...money,
  ];
  const sheets = list.map(({ partner, docs }): PaperSheet => {
    const rows = docs.map((d): ReportRow => ({
      id: d.id,
      doc: { kind: d.docKind, id: d.docId },
      cells: {
        date: d.voucherDate,
        voucherNo: d.voucherNo,
        invoiceDate: d.invoiceDate,
        invoiceNo: d.invoiceNo,
        description: d.description ?? '',
        ...agingCells([d], ctx.params.to, ctx.params.ranges),
      },
    }));
    return {
      id: partner.id,
      title: 'Chi tiết công nợ phải trả theo tuổi nợ',
      subtitle: asOf(ctx.params),
      tables: [{ caption: `Mã nhà cung cấp: ${partner.code} · Tên nhà cung cấp: ${partner.name}`, columns, rows: [...rows, { id: 'total', strong: true, cells: { description: 'Tổng cộng', ...sumCells(rows, money) } }] }],
      notes: [BY_INVOICE_NOTE],
      signDate: true,
      signs: ['Người lập biểu', 'Kế toán trưởng', 'Giám đốc'],
    };
  });
  return { kind: 'paper', sheets };
}

/** Biên bản đối chiếu: số dương là công ty còn phải trả. */
async function confirmation(ctx: DebtContext): Promise<ReportResult> {
  const { from, to, hideZero } = ctx.params;
  const yearStart = dayjs(to).startOf('year').format(ISO_DATE);
  const byPartner = groupBy(payableEntries(to), (e) => e.partnerId);
  const aged = new Map((await openDocs(ctx, 'payable')).map((r) => [r.partner.id, r.docs]));
  return {
    kind: 'confirmation',
    sheets: ctx.partners.flatMap((partner) => {
      const entries = byPartner.get(partner.id) ?? [];
      const parts = split(entries, from);
      const { moves } = parts;
      const opening = -parts.opening;
      if (!parts.opening && !moves.length) return [];
      const of = (categories: Entry['category'][], side: 'debit' | 'credit') => sum(moves.filter((e) => categories.includes(e.category)), (e) => e[side]);
      const fromSales = of(['goods', 'vat', 'shipping'], 'credit');
      const otherIncrease = sum(moves, (e) => e.credit) - fromSales;
      const paid = of(['cash'], 'debit');
      const paymentDiscount = of(['paymentDiscount'], 'debit');
      const otherDecrease = sum(moves, (e) => e.debit) - paid - paymentDiscount;
      const closing = opening + fromSales + otherIncrease - paid - paymentDiscount - otherDecrease;
      if (hideZero && !closing) return [];
      const year = entries.filter((e) => e.category !== 'opening' && e.postingDate >= yearStart);
      return [
        {
          payable: true,
          customer: sheetPartner(partner),
          opening,
          fromSales,
          otherIncrease,
          paid,
          paymentDiscount,
          otherDecrease,
          closing,
          yearIncrease: sum(year, (e) => e.credit),
          yearDecrease: sum(year, (e) => e.debit),
          overdue: sum((aged.get(partner.id) ?? []).filter((d) => isOverdue(d, to)), (d) => d.outstanding),
        },
      ];
    }),
  };
}

const REPORTS: Record<PayableReportId, (ctx: DebtContext) => ReportResult | Promise<ReportResult>> = {
  payableSummary: summary,
  payableDetail: detail,
  payableInvoice: invoiceReport,
  payableAging: aging,
  payableItems: items,
  payableAgingDetail: agingDetail,
  payableConfirmation: confirmation,
};

export const payableReportsDb = {
  async run(id: PayableReportId, params: ReportParams): Promise<ReportResult> {
    await delay();
    return clone(await REPORTS[id](await debtContext(params, 'payable')));
  },
};
