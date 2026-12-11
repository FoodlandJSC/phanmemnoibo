import {
  daysBetween,
  debtAging,
  isOverdue,
  rangeLabels,
  salesNumberOf,
  type ID,
  type ISODate,
  type ReceivableReportId,
  type ReportParams,
  type ReportResult,
  type ReportRow,
} from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { cashStore } from './cashStore';
import { clone, delay } from './delay';
import {
  agingCells,
  agingColumns,
  balanceColumns,
  bucketCells,
  bucketColumns,
  debtContext,
  docOf,
  ledgerGroups,
  mergeEntries,
  net,
  openDocs,
  partnerTitle,
  sheetPartner,
  sides,
  split,
  turnover,
  turnoverCells,
  turnoverColumns,
  type DebtContext as Context,
  type Entry,
} from './debtReportParts';
import { debtsDb } from './debtsDb';
import { openingStore, partnerOpeningDocs } from './openingStore';
import { receivableEntries } from './receivableLedger';
import { col, date, groupBy, money, sum } from './reportColumns';
import { salesStore } from './salesStore';

/** Mô phỏng các truy vấn báo cáo công nợ phải thu của backend. */

const CODE = col('code', 'Mã khách hàng', { width: 130 });
const NAME = col('name', 'Tên khách hàng', { width: 300 });
const VOUCHER = col('voucherNo', 'Số chứng từ', { width: 110, link: true });

/* ---------- Tổng hợp công nợ phải thu ---------- */

function summary(ctx: Context): ReportResult {
  const entries = receivableEntries(ctx.params.to).filter((e) => ctx.byId.has(e.partnerId));
  const personOf = (e: Entry) => e.employeeId ?? ctx.byId.get(e.partnerId)?.salesPersonId ?? '';

  if (ctx.params.statBy === 'employee' || ctx.params.statBy === 'employeeCustomer') {
    const detailed = ctx.params.statBy === 'employeeCustomer';
    const byPerson = [...groupBy(entries, personOf)].map(([id, own]) => ({ id, name: ctx.employeeName(id), own })).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    if (detailed) {
      return {
        kind: 'table',
        columns: [CODE, NAME, ...turnoverColumns],
        groups: byPerson.map((p) => ({
          id: p.id || 'none',
          title: `Nhân viên: ${p.name}`,
          rows: turnover(ctx, p.own)
            .filter((t) => t.opening || t.debit || t.credit)
            .map((t) => ({ id: `${p.id}-${t.partner.id}`, cells: { code: t.partner.code, name: t.partner.name, ...turnoverCells(t) } })),
        })),
      };
    }
    return {
      kind: 'table',
      columns: [col('name', 'Nhân viên', { width: 260 }), ...turnoverColumns],
      groups: [
        {
          id: 'all',
          rows: byPerson.map((p) => {
            // Cộng theo từng khách để dư Nợ và dư Có không bù trừ nhau giữa các khách.
            const rows = turnover(ctx, p.own).map(turnoverCells);
            const keys = Object.keys(turnoverCells({ opening: 0, debit: 0, credit: 0, closing: 0 })) as (keyof ReturnType<typeof turnoverCells>)[];
            return { id: p.id || 'none', cells: { name: p.name, ...Object.fromEntries(keys.map((k) => [k, sum(rows, (r) => r[k])])) } };
          }),
        },
      ],
    };
  }

  if (ctx.params.statBy === 'reductions') {
    const rows = turnover(ctx, entries).map((t) => {
      const moves = split(entries.filter((e) => e.partnerId === t.partner.id), ctx.params.from).moves;
      const of = (category: Entry['category']) => sum(moves.filter((e) => e.category === category), (e) => e.credit - e.debit);
      return {
        id: t.partner.id,
        cells: {
          code: t.partner.code,
          name: t.partner.name,
          opening: t.opening,
          increase: t.debit,
          returned: of('return'),
          discount: of('discount'),
          paymentDiscount: of('paymentDiscount'),
          paid: of('cash'),
          closing: t.closing,
        },
      };
    });
    return {
      kind: 'table',
      columns: [
        CODE,
        NAME,
        money('opening', 'Dư đầu kỳ'),
        money('increase', 'Phát sinh tăng'),
        money('returned', 'Hàng trả lại', { group: 'Giảm trừ' }),
        money('discount', 'Chiết khấu bán hàng', { group: 'Giảm trừ', width: 150 }),
        money('paymentDiscount', 'Chiết khấu thanh toán', { group: 'Giảm trừ', width: 160 }),
        money('paid', 'Đã thu'),
        money('closing', 'Dư cuối kỳ'),
      ],
      groups: [{ id: 'all', rows }],
      note: 'Số âm ở cột dư là khách trả trước.',
    };
  }

  return {
    kind: 'table',
    columns: [
      CODE,
      NAME,
      money('maxDebt', 'Số nợ tối đa'),
      col('title', 'Chức danh', { width: 120 }),
      col('contact', 'Người liên hệ', { width: 140 }),
      ...turnoverColumns,
      col('groups', 'Nhóm khách hàng', { width: 220 }),
    ],
    groups: [
      {
        id: 'all',
        rows: turnover(ctx, entries).map((t) => ({
          id: t.partner.id,
          cells: {
            code: t.partner.code,
            name: t.partner.name,
            maxDebt: t.partner.maxDebtAmount,
            title: t.partner.contactTitle,
            contact: t.partner.contactName,
            ...turnoverCells(t),
            groups: t.partner.groupCodes.map(ctx.groupName).join('; '),
          },
        })),
      },
    ],
  };
}

/* ---------- Chi tiết công nợ phải thu ---------- */

const MERGED_LABEL: Partial<Record<Entry['category'], string>> = { goods: 'Tiền hàng', vat: 'Thuế GTGT', discount: 'Chiết khấu', return: 'Hàng bán trả lại' };

function detail(ctx: Context): ReportResult {
  const balanceCells = (value: number) => ({ balanceDebit: sides(value).debit, balanceCredit: sides(value).credit });
  return {
    kind: 'table',
    columns: [
      date('date', 'Ngày chứng từ'),
      VOUCHER,
      col('description', 'Diễn giải', { width: 260 }),
      col('general', 'Diễn giải chung', { width: 200 }),
      col('account', 'TK đối ứng', { width: 90 }),
      money('debit', 'Nợ', { group: 'Phát sinh' }),
      money('credit', 'Có', { group: 'Phát sinh' }),
      ...balanceColumns('balance', 'Số dư', { sum: false }),
    ],
    groups: ledgerGroups(
      ctx,
      receivableEntries(ctx.params.to),
      (e, balance) => ({ date: e.voucherDate, voucherNo: e.voucherNo, description: e.description, general: e.general, account: e.account, debit: e.debit, credit: e.credit, ...balanceCells(balance) }),
      (balance) => ({ description: 'Số dư đầu kỳ', ...balanceCells(balance) }),
      (moves) =>
        ctx.params.merge
          ? mergeEntries(moves, (e) => `${e.docId}|${e.category}|${e.account}`, (e) => MERGED_LABEL[e.category] ?? e.description)
          : moves,
    ),
  };
}

/* ---------- Chi tiết công nợ phải thu theo mặt hàng ---------- */

function items(ctx: Context): ReportResult {
  const only = (e: Entry, ...categories: Entry['category'][]) => categories.includes(e.category);
  return {
    kind: 'table',
    columns: [
      date('postingDate', 'Ngày hạch toán'),
      date('date', 'Ngày chứng từ'),
      VOUCHER,
      col('description', 'Diễn giải', { width: 260 }),
      col('account', 'TK đối ứng', { width: 90 }),
      col('unit', 'Đơn vị tính', { width: 80 }),
      { key: 'quantity', title: 'Số lượng', type: 'quantity', width: 90, sum: true },
      { key: 'unitPrice', title: 'Đơn giá', type: 'number', width: 100 },
      money('receivable', 'Số phải thu', { blankZero: true }),
      money('discount', 'Chiết khấu', { blankZero: true, width: 110 }),
      money('returned', 'Trả lại/Giảm giá', { blankZero: true }),
      money('reduced', 'CK thanh toán/Giảm trừ khác', { blankZero: true, width: 150 }),
      money('paid', 'Số đã thu', { blankZero: true }),
      { key: 'balance', title: 'Số dư', type: 'number', width: 130 },
    ],
    groups: ledgerGroups(
      ctx,
      receivableEntries(ctx.params.to),
      (e, balance) => ({
        postingDate: e.postingDate,
        date: e.voucherDate,
        voucherNo: e.voucherNo,
        description: e.description,
        account: e.account,
        unit: e.unit ?? '',
        quantity: e.quantity ?? null,
        unitPrice: e.unitPrice ?? null,
        receivable: only(e, 'goods', 'vat') ? e.debit : 0,
        discount: only(e, 'discount') ? e.credit : 0,
        returned: only(e, 'return') ? e.credit : 0,
        reduced: only(e, 'paymentDiscount') ? e.credit : 0,
        paid: only(e, 'cash') ? e.credit : 0,
        balance,
      }),
      (balance) => ({ description: 'Số dư đầu kỳ', balance }),
      (moves) => {
        if (!ctx.params.merge) return moves;
        return mergeEntries(
          moves,
          (e) => (e.category === 'vat' || e.category === 'discount' ? `${e.docId}|${e.category}` : null),
          (e) => MERGED_LABEL[e.category] ?? e.description,
        );
      },
    ),
    note: 'Số dư âm là khách trả trước.',
  };
}

/* ---------- Theo hóa đơn ---------- */

interface Invoice {
  doc: NonNullable<ReportRow['doc']>;
  id: ID;
  customerId: ID;
  postingDate: ISODate;
  voucherNo: string;
  invoiceNo: string;
  dueDate: ISODate | null;
  goods: number;
  vat: number;
  total: number;
  description: string;
  opening: boolean;
}

/** Mọi hóa đơn bán chịu (kể cả hóa đơn trong số dư đầu kỳ). */
function invoices(): Invoice[] {
  const result: Invoice[] = [];
  for (const v of salesStore.vouchers) {
    if (v.isPaid) continue;
    const goods = sum(v.lines, (l) => l.amount - l.discountAmount);
    const vat = sum(v.lines, (l) => l.vatAmount);
    result.push({
      doc: { kind: 'salesVoucher', id: v.id },
      id: v.id,
      customerId: v.customerId,
      postingDate: v.postingDate,
      voucherNo: salesNumberOf(v),
      invoiceNo: v.invoiceNo,
      dueDate: v.dueDate,
      goods,
      vat,
      total: goods + vat,
      description: v.description,
      opening: false,
    });
  }
  for (const row of openingStore.partners) {
    if (row.kind !== 'customer' || !row.accountNo.startsWith('131')) continue;
    for (const doc of partnerOpeningDocs(row)) {
      if (doc.owed <= 0) continue;
      result.push({
        doc: { kind: 'opening', id: doc.id },
        id: doc.id,
        customerId: row.partnerId,
        postingDate: doc.date,
        voucherNo: doc.docNo,
        invoiceNo: doc.invoiceNo,
        dueDate: doc.dueDate,
        goods: doc.amount,
        vat: 0,
        total: doc.amount,
        description: 'Số dư đầu kỳ',
        opening: true,
      });
    }
  }
  return result.sort((a, b) => a.postingDate.localeCompare(b.postingDate) || a.voucherNo.localeCompare(b.voucherNo));
}

async function invoiceReport(ctx: Context): Promise<ReportResult> {
  const { from, to, statBy } = ctx.params;
  const openIds = new Set<ID>();
  if (statBy === 'periodAndOpen') {
    const rows = await debtsDb.list('receivable', dayjs(from).subtract(1, 'day').format(ISO_DATE));
    for (const row of rows) for (const doc of row.docs) if (doc.outstanding > 0) openIds.add(doc.docId);
  }
  const listed = invoices().filter((i) => (i.postingDate >= from && i.postingDate <= to) || openIds.has(i.doc.id));
  const byCustomer = groupBy(listed, (i) => i.customerId);
  return {
    kind: 'table',
    columns: [
      money('vat', 'Tiền thuế'),
      date('date', 'Ngày hạch toán'),
      VOUCHER,
      money('goods', 'Tiền hàng'),
      money('total', 'Giá trị hóa đơn'),
      col('description', 'Diễn giải', { width: 360 }),
    ],
    groups: ctx.partners.flatMap((customer) => {
      const own = byCustomer.get(customer.id);
      if (!own) return [];
      return [
        {
          id: customer.id,
          title: `Tên khách hàng: ${customer.name}`,
          rows: own.map((i) => ({ id: i.id, doc: i.doc, cells: { vat: i.vat, date: i.postingDate, voucherNo: i.voucherNo, goods: i.goods, total: i.total, description: i.description } })),
        },
      ];
    }),
  };
}

/* ---------- Tuổi nợ ---------- */

const BY_INVOICE_NOTE = 'Tính theo hóa đơn còn nợ, chưa trừ tiền khách trả trước và giảm trừ chưa gắn hóa đơn.';

async function overdueReport(ctx: Context): Promise<ReportResult> {
  const rows = (await openDocs(ctx, 'receivable')).flatMap(({ partner: customer, docs }) => {
    const { overdue } = debtAging(docs, ctx.params.to, ctx.params.ranges);
    const total = sum(overdue, (v) => v);
    return total ? [{ id: customer.id, cells: { code: customer.code, name: customer.name, total, ...bucketCells('o', overdue) } }] : [];
  });
  return {
    kind: 'table',
    columns: [CODE, NAME, money('total', 'Tổng nợ'), ...bucketColumns('o', rangeLabels(ctx.params.ranges, 1))],
    groups: [{ id: 'all', rows }],
    note: BY_INVOICE_NOTE,
  };
}

async function beforeDueReport(ctx: Context): Promise<ReportResult> {
  const rows = (await openDocs(ctx, 'receivable')).flatMap(({ partner: customer, docs }) => {
    const { noDue, before } = debtAging(docs, ctx.params.to, ctx.params.ranges);
    const total = noDue + sum(before, (v) => v);
    return total ? [{ id: customer.id, cells: { code: customer.code, name: customer.name, total, noDue, ...bucketCells('b', before) } }] : [];
  });
  return {
    kind: 'table',
    columns: [CODE, NAME, money('total', 'Tổng nợ'), money('noDue', 'Không có hạn nợ'), ...bucketColumns('b', rangeLabels(ctx.params.ranges, 0))],
    groups: [{ id: 'all', rows }],
    note: BY_INVOICE_NOTE,
  };
}

async function agingReport(ctx: Context): Promise<ReportResult> {
  const groups = groupBy(await openDocs(ctx, 'receivable'), (r) => r.partner.groupCodes[0]);
  return {
    kind: 'table',
    note: BY_INVOICE_NOTE,
    columns: [CODE, NAME, col('address', 'Địa chỉ', { width: 220 }), ...agingColumns(ctx.params.ranges)],
    groups: [...groups]
      .map(([code, list]) => ({
        id: code ?? 'none',
        title: `Nhóm khách hàng: ${ctx.groupName(code)}`,
        rows: list.map(({ partner: customer, docs }) => ({
          id: customer.id,
          cells: { code: customer.code, name: customer.name, address: customer.address, ...agingCells(docs, ctx.params.to, ctx.params.ranges) },
        })),
      }))
      .sort((a, b) => a.title.localeCompare(b.title, 'vi')),
  };
}

async function agingDetailReport(ctx: Context): Promise<ReportResult> {
  const list = await openDocs(ctx, 'receivable');
  return {
    kind: 'table',
    note: BY_INVOICE_NOTE,
    columns: [
      date('date', 'Ngày chứng từ'),
      VOUCHER,
      date('invoiceDate', 'Ngày hóa đơn'),
      col('invoiceNo', 'Số hóa đơn', { width: 110 }),
      date('dueDate', 'Hạn thanh toán'),
      col('description', 'Diễn giải', { width: 220 }),
      ...agingColumns(ctx.params.ranges),
    ],
    groups: list.map(({ partner: customer, docs }) => ({
      id: customer.id,
      title: partnerTitle(customer),
      rows: docs.map((d) => ({
        id: d.id,
        doc: { kind: d.docKind, id: d.docId },
        cells: {
          date: d.voucherDate,
          voucherNo: d.voucherNo,
          invoiceDate: d.invoiceDate,
          invoiceNo: d.invoiceNo,
          dueDate: d.dueDate,
          description: d.description ?? '',
          ...agingCells([d], ctx.params.to, ctx.params.ranges),
        },
      })),
    })),
  };
}

/* ---------- Biên bản, thông báo ---------- */

async function confirmation(ctx: Context): Promise<ReportResult> {
  const { from, to, hideZero } = ctx.params;
  const yearStart = dayjs(to).startOf('year').format(ISO_DATE);
  const byCustomer = groupBy(receivableEntries(to), (e) => e.partnerId);
  const aged = new Map((await openDocs(ctx, 'receivable')).map((r) => [r.partner.id, r.docs]));
  return {
    kind: 'confirmation',
    sheets: ctx.partners.flatMap((customer) => {
      const entries = byCustomer.get(customer.id) ?? [];
      const { opening, moves } = split(entries, from);
      if (!opening && !moves.length) return [];
      const of = (categories: Entry['category'][], side: 'debit' | 'credit') => sum(moves.filter((e) => categories.includes(e.category)), (e) => e[side]);
      const fromSales = of(['goods', 'vat'], 'debit');
      const otherIncrease = sum(moves, (e) => e.debit) - fromSales;
      const paid = of(['cash'], 'credit');
      const paymentDiscount = of(['paymentDiscount'], 'credit');
      const otherDecrease = sum(moves, (e) => e.credit) - paid - paymentDiscount;
      const closing = opening + fromSales + otherIncrease - paid - paymentDiscount - otherDecrease;
      if (hideZero && !closing) return [];
      const year = entries.filter((e) => e.category !== 'opening' && e.postingDate >= yearStart);
      return [
        {
          customer: sheetPartner(customer),
          opening,
          fromSales,
          otherIncrease,
          paid,
          paymentDiscount,
          otherDecrease,
          closing,
          yearIncrease: sum(year, (e) => e.debit),
          yearDecrease: sum(year, (e) => e.credit),
          overdue: sum((aged.get(customer.id) ?? []).filter((d) => isOverdue(d, to)), (d) => d.outstanding),
        },
      ];
    }),
  };
}

async function notice(ctx: Context): Promise<ReportResult> {
  const { from, to, ranges } = ctx.params;
  const byCustomer = groupBy(receivableEntries(to), (e) => e.partnerId);
  const aged = new Map((await openDocs(ctx, 'receivable')).map((r) => [r.partner.id, r.docs]));
  return {
    kind: 'notice',
    sheets: ctx.partners.flatMap((customer) => {
      const { opening, moves } = split(byCustomer.get(customer.id) ?? [], from);
      if (!opening && !moves.length) return [];
      let balance = opening;
      // Mỗi chứng từ một dòng.
      const rows = [...groupBy(moves, (e) => e.docId).values()].map((entries) => {
        const first = entries[0]!;
        const amount = sum(entries, net);
        balance += amount;
        return { id: first.id, date: first.postingDate, voucherNo: first.voucherNo, description: first.general || first.description, amount, balance, doc: docOf(first) };
      });
      const { noDue, before, overdue } = debtAging(aged.get(customer.id) ?? [], to, ranges);
      return [{ customer: sheetPartner(customer), opening, closing: balance, rows, noDue, notDue: sum(before, (v) => v), overdue }];
    }),
  };
}

/* ---------- Thanh toán ---------- */

/** Số tiền khách đã trả trong kỳ (phiếu thu ghi Có 131). */
function payments(ctx: Context): ReportResult {
  const { from, to } = ctx.params;
  const paid = receivableEntries(to).filter((e) => e.category === 'cash' && e.postingDate >= from);
  const byCustomer = groupBy(paid, (e) => e.partnerId);
  const rows = ctx.partners.flatMap((customer) => {
    const own = byCustomer.get(customer.id);
    return own ? [{ customer, amount: sum(own, (e) => e.credit) }] : [];
  });
  return {
    kind: 'table',
    columns: [NAME, money('amount', 'Số tiền thanh toán', { width: 180 })],
    groups: [...groupBy(rows, (r) => r.customer.groupCodes[0])]
      .map(([code, list]) => ({
        id: code ?? 'none',
        title: `Tên nhóm KH: ${ctx.groupName(code)}`,
        rows: list.map((r) => ({ id: r.customer.id, cells: { name: r.customer.name, amount: r.amount } })),
      }))
      .sort((a, b) => a.title.localeCompare(b.title, 'vi')),
  };
}

function groupSummary(ctx: Context): ReportResult {
  const rows = turnover(ctx, receivableEntries(ctx.params.to));
  return {
    kind: 'table',
    columns: [CODE, NAME, ...turnoverColumns],
    groups: [...groupBy(rows, (r) => r.partner.groupCodes[0])]
      .map(([code, list]) => ({
        id: code ?? 'none',
        title: `Nhóm khách hàng: ${ctx.groupName(code)}`,
        rows: list.map((t) => ({ id: t.partner.id, cells: { code: t.partner.code, name: t.partner.name, ...turnoverCells(t) } })),
      }))
      .sort((a, b) => a.title.localeCompare(b.title, 'vi')),
  };
}

/** Ngày khách trả tiền cho từng hóa đơn, lấy từ phần đối trừ của phiếu thu. */
function paymentDates(ctx: Context): ReportResult {
  const { from, to } = ctx.params;
  const byId = new Map(invoices().map((i) => [i.id, i]));
  const paid = cashStore.vouchers
    .filter((v) => v.kind === 'receipt' && v.postingDate >= from && v.postingDate <= to)
    .flatMap((v) =>
      v.settlements.flatMap((s) => {
        const invoice = byId.get(s.docId);
        return invoice && s.amount ? [{ voucher: v, invoice, amount: s.amount }] : [];
      }),
    )
    .sort((a, b) => a.voucher.postingDate.localeCompare(b.voucher.postingDate) || a.voucher.voucherNo.localeCompare(b.voucher.voucherNo));
  const byCustomer = groupBy(paid, (p) => p.invoice.customerId);
  return {
    kind: 'table',
    columns: [
      date('paidDate', 'Ngày CT thanh toán'),
      col('voucherNo', 'Số CT thanh toán', { width: 130, link: true }),
      date('saleDate', 'Ngày CT bán hàng'),
      col('saleNo', 'Số CT bán hàng', { width: 130 }),
      col('invoiceNo', 'Số hóa đơn', { width: 110 }),
      date('dueDate', 'Hạn thanh toán'),
      { key: 'days', title: 'Số ngày trả tiền', type: 'quantity', width: 100 },
      { key: 'late', title: 'Số ngày trả quá hạn', type: 'quantity', width: 110 },
      money('amount', 'Số tiền', { width: 150 }),
    ],
    groups: ctx.partners.flatMap((customer) => {
      const own = byCustomer.get(customer.id);
      if (!own) return [];
      return [
        {
          id: customer.id,
          title: `Tên khách hàng: ${customer.name}`,
          rows: own.map((p) => ({
            id: `${p.voucher.id}-${p.invoice.id}`,
            doc: { kind: 'cashVoucher' as const, id: p.voucher.id },
            cells: {
              paidDate: p.voucher.postingDate,
              voucherNo: p.voucher.voucherNo,
              saleDate: p.invoice.postingDate,
              saleNo: p.invoice.voucherNo,
              invoiceNo: p.invoice.invoiceNo,
              dueDate: p.invoice.dueDate,
              days: daysBetween(p.invoice.postingDate, p.voucher.postingDate),
              late: p.invoice.dueDate && p.voucher.postingDate > p.invoice.dueDate ? daysBetween(p.invoice.dueDate, p.voucher.postingDate) : null,
              amount: p.amount,
            },
          })),
        },
      ];
    }),
  };
}

const REPORTS: Record<ReceivableReportId, (ctx: Context) => ReportResult | Promise<ReportResult>> = {
  summary,
  detail,
  invoice: invoiceReport,
  items,
  overdue: overdueReport,
  beforeDue: beforeDueReport,
  aging: agingReport,
  agingDetail: agingDetailReport,
  confirmation,
  notice,
  payments,
  groupSummary,
  paymentDates,
};

export const receivableReportsDb = {
  async run(id: ReceivableReportId, params: ReportParams): Promise<ReportResult> {
    await delay();
    return clone(await REPORTS[id](await debtContext(params, 'receivable')));
  },
};
