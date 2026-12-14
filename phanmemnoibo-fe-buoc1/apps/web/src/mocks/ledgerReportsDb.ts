/**
 * Mô phỏng backend của Báo cáo → Tổng hợp → Sổ cái, Nhật ký (ảnh MISA ngày 11/12/2026). Lấy cùng các bút toán với
 * Báo cáo tài chính (`generalLedger`) nên số khớp nhau.
 */
import {
  JOURNAL_TYPES,
  type JournalType,
  type LedgerReportId,
  type PaperSheet,
  type PaperTable,
  type ReportColumn,
  type ReportGroup,
  type ReportParams,
  type ReportResult,
  type ReportRow,
} from '@foodland/shared';
import { periodLabel } from '@/shared/lib/period';
import { accountsDb } from './accountsDb';
import { delay } from './delay';
import { dayBefore, FORM_BASIS, rangeText, UNIT, yearStart } from './financialReportsDb';
import { generalLedger, type Ledger, type Posting, type Side } from './generalLedger';
import { cashFlowItemsDb, statCodesDb } from './otherCatalogsDb';
import { col, date, groupBy, money, sum } from './reportColumns';

type Cells = ReportRow['cells'];
type TableExtra = Partial<Omit<Extract<ReportResult, { kind: 'table' }>, 'kind' | 'columns' | 'groups'>>;
const table = (columns: ReportColumn[], groups: ReportGroup[], extra: TableExtra = {}): ReportResult => ({ kind: 'table', columns, groups, ...extra });
const paper = (sheets: PaperSheet[], warning?: string): ReportResult => ({ kind: 'paper', sheets, warning });
const row = (id: string, cells: Cells, extra: Partial<ReportRow> = {}): ReportRow => ({ id, cells, ...extra });
const day = (key: string, title: string, width: number, group?: string): ReportColumn => ({ ...date(key, title), width, group });
const amount = (key: string, title: string, width: number, extra: Partial<ReportColumn> = {}) => money(key, title, { width, parens: true, ...extra });
/** Cột số của mẫu in: số 0 để trống. */
const figure = (key: string, title: string, width: number, group?: string) => amount(key, title, width, { group, blankZero: true, sum: false });
const text = (key: string, title: string, width: number, extra: Partial<ReportColumn> = {}) => col(key, title, { width, ...extra });

/* ---------- Dữ liệu chung ---------- */

export interface Data {
  book: Ledger;
  /** Mọi bút toán, theo ngày rồi theo loại chứng từ. */
  entries: Posting[];
  /** Tên tài khoản theo số. */
  names: Map<string, string>;
}

/** Trong ngày: nhập trước xuất, thu trước chi. */
const TYPE_ORDER: JournalType[] = ['PNK', 'MHCTT', 'BHCTT', 'PXK', 'HBBTL', 'TLHM', 'PT', 'GBC', 'PC', 'GBN', 'CTNB', 'PBCC'];

export async function load(params: ReportParams): Promise<Data> {
  const [book, accounts] = await Promise.all([generalLedger(), accountsDb.list()]);
  const entries = book.postings
    .filter((e) => !params.currency || e.source.currency === params.currency)
    .sort((a, b) => a.date.localeCompare(b.date) || TYPE_ORDER.indexOf(a.source.type) - TYPE_ORDER.indexOf(b.source.type) || a.source.docNo.localeCompare(b.source.docNo));
  return { book, entries, names: new Map(accounts.map((a) => [a.code, a.name])) };
}

export const inRange = (from: string, to: string) => (e: Posting) => e.date >= from && e.date <= to;
const other = (side: Side): Side => (side === 'debit' ? 'credit' : 'debit');
const under = (account: string) => (code: string) => account.startsWith(code);

/** "Cộng gộp các bút toán giống nhau": cùng chứng từ, cùng cặp tài khoản và đối tượng thì thành một dòng. */
export function merged(entries: Posting[], extra: (e: Posting) => string[] = () => []): Posting[] {
  const result = new Map<string, Posting>();
  for (const e of entries) {
    const key = [e.date, e.source.type, e.source.docNo, e.debit, e.credit, e.partnerId, e.source.partnerName, ...extra(e)].join('|');
    const found = result.get(key);
    if (found) {
      found.amount += e.amount;
      found.source.description = e.source.reason;
    } else result.set(key, { ...e, source: { ...e.source } });
  }
  return [...result.values()];
}

/** Số dư Nợ − Có đầu kỳ của một tài khoản (gồm tài khoản con). Lọc loại tiền khác VND thì không có số dư đầu kỳ. */
function openingOf({ book }: Data, code: string, params: ReportParams): number {
  if (params.currency && params.currency !== 'VND') return 0;
  return book.net([code], dayBefore(params.from));
}

/** Tài khoản có số dư đầu kỳ hoặc phát sinh trong kỳ, trong số các tài khoản đưa vào. */
function active(data: Data, codes: string[], params: ReportParams): string[] {
  const period = data.entries.filter(inRange(params.from, params.to));
  return [...new Set(codes)]
    .filter((code) => openingOf(data, code, params) !== 0 || period.some((e) => e.debit.startsWith(code) || e.credit.startsWith(code)))
    .sort();
}

/** Mọi tài khoản đã dùng ở số dư đầu kỳ và bút toán. */
const usedAccounts = ({ book, entries }: Data) => [...book.opening.map((o) => o.account), ...entries.flatMap((e) => [e.debit, e.credit])];
/** Tài khoản được tích; không tích thì lấy tài khoản tổng hợp bậc 1 (3 số) có số liệu. */
const mainAccounts = (data: Data, params: ReportParams) =>
  params.accountCodes.length ? [...params.accountCodes].sort() : active(data, usedAccounts(data).map((a) => a.slice(0, 3)), params);
const accountTitle = ({ names }: Data, code: string) => [code, names.get(code)].filter(Boolean).join(' - ');

/** Cặp ô Nợ/Có của một số dư (Nợ − Có). */
const sides = (net: number) => ({ debit: Math.max(net, 0), credit: Math.max(-net, 0) });

/* ---------- Sổ chi tiết các tài khoản ---------- */

/** Một bút toán nhìn từ một tài khoản. */
const lineOf = (e: Posting, side: Side) => ({ e, account: e[side], counter: e[other(side)], debit: side === 'debit' ? e.amount : 0, credit: side === 'credit' ? e.amount : 0 });
const linesOf = (entries: Posting[], matches: (account: string) => boolean) =>
  entries.flatMap((e) => (['debit', 'credit'] as const).filter((side) => matches(e[side])).map((side) => lineOf(e, side)));

const voucherCells = (e: Posting): Cells => ({ date: e.date, docDate: e.source.docDate, docNo: e.source.docNo, description: e.source.description });
const VOUCHER_COLUMNS = [day('date', 'Ngày hạch toán', 90), day('docDate', 'Ngày chứng từ', 90), text('docNo', 'Số chứng từ', 100, { link: true })];

async function accountLedger(data: Data, params: ReportParams): Promise<ReportResult> {
  const period = data.entries.filter(inRange(params.from, params.to));
  const shown = params.merge ? merged(period) : period;
  const subtitle = `Loại tiền: ${params.currency || 'Tổng hợp'}; ${rangeText(params.from, params.to)}`;

  const types = new Map(JOURNAL_TYPES.map((t) => [t.code, t.name]));

  if (params.statBy === 'moves') {
    const cashItems = new Map((await cashFlowItemsDb.list()).map((i) => [i.code, i.name]));
    const picked = (account: string) => !params.accountCodes.length || params.accountCodes.some(under(account));
    const lines = linesOf(shown, picked).sort((a, b) => a.account.localeCompare(b.account));
    return table(
      [
        ...VOUCHER_COLUMNS,
        text('description', 'Diễn giải', 260),
        text('account', 'Tài khoản', 70),
        text('counter', 'TK đối ứng', 70),
        amount('debit', 'Phát sinh Nợ', 120),
        amount('credit', 'Phát sinh Có', 120),
        text('docType', 'Loại chứng từ', 160),
        text('itemCode', 'Mã mục thu/chi', 90),
        text('itemName', 'Tên mục thu/chi', 200),
      ],
      [
        {
          id: 'all',
          rows: lines.map((l, i) =>
            row(
              `${i}`,
              {
                ...voucherCells(l.e),
                account: l.account,
                counter: l.counter,
                debit: l.debit,
                credit: l.credit,
                docType: types.get(l.e.source.type) ?? '',
                itemCode: l.e.source.cashItem,
                itemName: cashItems.get(l.e.source.cashItem) ?? '',
              },
              { doc: l.e.source.doc },
            ),
          ),
        },
      ],
      { title: 'Chi tiết phát sinh tài khoản', subtitle },
    );
  }

  // [TỪ ẢNH] Danh sách phẳng: dòng "Số dư đầu kỳ" của tài khoản rồi tới các bút toán có số dư lũy tiến, không cộng
  // cuối bảng. [GIẢ ĐỊNH] Chọn nhiều tài khoản thì xếp nối tiếp theo số tài khoản.
  const codes = active(data, params.accountCodes.length ? params.accountCodes : usedAccounts(data), params);
  const rows = codes.flatMap((code) => {
    let running = openingOf(data, code, params);
    const open = sides(running);
    return [
      row(`${code}|open`, { description: 'Số dư đầu kỳ', account: code, balanceDebit: open.debit, balanceCredit: open.credit }, { strong: true }),
      ...linesOf(shown, (account) => account.startsWith(code)).map((l, i) => {
        running += l.debit - l.credit;
        const after = sides(running);
        return row(
          `${code}|${i}`,
          {
            docDate: l.e.source.docDate,
            docNo: l.e.source.docNo,
            partner: l.e.source.partnerName,
            description: l.e.source.description,
            account: l.account,
            debit: l.debit,
            credit: l.credit,
            balanceDebit: after.debit,
            balanceCredit: after.credit,
            docType: types.get(l.e.source.type) ?? '',
          },
          { doc: l.e.source.doc },
        );
      }),
    ];
  });
  return table(
    [
      day('docDate', 'Ngày chứng từ', 90),
      text('docNo', 'Số chứng từ', 100, { link: true }),
      text('partner', 'Tên đối tượng', 200),
      text('description', 'Diễn giải', 260),
      text('account', 'Tài khoản', 70),
      amount('debit', 'Phát sinh Nợ', 115, { sum: false }),
      amount('credit', 'Phát sinh Có', 115, { sum: false }),
      amount('balanceDebit', 'Dư Nợ', 120, { sum: false }),
      amount('balanceCredit', 'Dư Có', 105, { sum: false }),
      text('docType', 'Loại chứng từ', 190),
    ],
    [{ id: 'all', rows }],
    { subtitle },
  );
}

/* ---------- Bảng tổng hợp chứng từ gốc cùng loại ---------- */

function sourceSummary(data: Data, params: ReportParams, side: Side): PaperSheet {
  const type = JOURNAL_TYPES.find((t) => t.code === params.docTypes[0]) ?? JOURNAL_TYPES[0]!;
  const ofType = data.entries.filter((e) => e.source.type === type.code && inRange(params.from, params.to)(e));
  // TK chính: người dùng chọn, không thì TK của loại chứng từ; TK đó không phát sinh thì lấy TK nhiều tiền nhất.
  const biggest = [...groupBy(ofType, (e) => e[side])].sort((a, b) => sum(b[1], (e) => e.amount) - sum(a[1], (e) => e.amount))[0]?.[0] ?? '';
  const usual = type[side] && ofType.some((e) => e[side].startsWith(type[side])) ? type[side] : '';
  const main = params.accountNo || usual || biggest || type[side];
  const own = main ? ofType.filter((e) => e[side].startsWith(main)) : [];
  const counterOf = (e: Posting) => (params.statBy === 'parent' ? e[other(side)].slice(0, 3) : e[other(side)]);
  const counters = [...new Set(own.map(counterOf))].sort();
  // Đủ 10 cột như MISA.
  const slots = Array.from({ length: Math.max(10, counters.length) }, (_, i) => counters[i] ?? '');
  const [mainWord, counterWord] = side === 'debit' ? ['Nợ', 'Có'] : ['Có', 'Nợ'];
  const columns: ReportColumn[] = [
    day('date', 'Ngày', 92, 'Chứng từ'),
    text('docNo', 'Số CT', 80, { group: 'Chứng từ', link: true }),
    text('description', 'Diễn giải', 170),
    figure('total', `Ghi ${mainWord} TK: ${main}`, 95),
    ...slots.map((code, i) => figure(`c${i}`, code, 80, `Ghi ${counterWord} các TK`)),
  ];
  const cellsOf = (list: Posting[]): Cells => ({
    total: sum(list, (e) => e.amount),
    ...Object.fromEntries(slots.map((code, i) => [`c${i}`, code ? sum(list.filter((e) => counterOf(e) === code), (e) => e.amount) : 0])),
  });
  const vouchers = [...groupBy(own, (e) => e.source.docNo).values()];
  const rows = vouchers.length
    ? vouchers.map((list, i) => {
        const first = list[0]!;
        return row(`${i}`, { date: first.date, docNo: first.source.docNo, description: first.source.reason, ...cellsOf(list) }, { doc: first.source.doc });
      })
    : [row('empty', { description: '\u00a0' })];
  return {
    id: 'source',
    title: `Bảng tổng hợp chứng từ gốc cùng loại (Ghi ${mainWord} TK)`,
    subtitle: rangeText(params.from, params.to),
    tables: [{ caption: `Loại chứng từ gốc:    ${type.name}`, columns, rows: [...rows, row('total', cellsOf(own), { strong: true, label: 'Tổng cộng', labelSpan: 3 })] }],
    signs: ['Người lập', 'Kế toán trưởng'],
  };
}

/* ---------- Sổ cái ---------- */

const BOOK_SIGNS = ['Người ghi sổ', 'Kế toán trưởng', 'Giám đốc'];
const BOOK_NOTES = ['- Sổ này có ..... trang, đánh số từ trang số 01 đến trang .....', '- Ngày mở sổ: ..............................'];
const bookSheet = (code: string, sheet: Omit<PaperSheet, 'formCode' | 'signs' | 'notes'>): PaperSheet => ({
  formCode: { code, basis: FORM_BASIS },
  notes: BOOK_NOTES,
  signs: BOOK_SIGNS,
  ...sheet,
});
/** Dòng chữ của mẫu sổ ("- Số dư đầu kỳ"…), số ghi bên Nợ hoặc Có. */
const caption = (id: string, description: string, cells: Cells = {}) => row(id, { description, ...cells }, { strong: true });

function nominalLedger(data: Data, params: ReportParams): PaperSheet[] {
  const { from, to } = params;
  const columns: ReportColumn[] = [
    day('date', 'Ngày, tháng ghi sổ', 72),
    text('docNo', 'Số hiệu', 80, { group: 'Chứng từ', link: true }),
    day('docDate', 'Ngày, tháng', 72, 'Chứng từ'),
    text('description', 'Diễn giải', 200),
    text('page', 'Trang số', 40, { group: 'Nhật ký chung', center: true }),
    text('line', 'STT dòng', 40, { group: 'Nhật ký chung', center: true }),
    text('counter', 'Số hiệu TK đối ứng', 55),
    figure('debit', 'Nợ', 95, 'Số tiền'),
    figure('credit', 'Có', 95, 'Số tiền'),
  ];
  const period = data.entries.filter(inRange(from, to));
  const toDate = data.entries.filter(inRange(yearStart(from), to));
  return mainAccounts(data, params).map((code) => {
    const matches = (account: string) => account.startsWith(code);
    const lines = linesOf(params.merge ? merged(period) : period, matches);
    const opening = openingOf(data, code, params);
    const debit = sum(lines, (l) => l.debit);
    const credit = sum(lines, (l) => l.credit);
    const cumulative = linesOf(toDate, matches);
    const rows = [
      caption('open', '- Số dư đầu kỳ', sides(opening)),
      caption('moves', '- Số phát sinh trong kỳ'),
      ...lines.map((l, i) => row(`${i}`, { ...voucherCells(l.e), counter: l.counter, debit: l.debit, credit: l.credit }, { doc: l.e.source.doc })),
      caption('sum', '- Cộng số phát sinh', { debit, credit }),
      caption('close', '- Số dư cuối kỳ', sides(opening + debit - credit)),
      caption('year', '- Cộng lũy kế từ đầu năm', { debit: sum(cumulative, (l) => l.debit), credit: sum(cumulative, (l) => l.credit) }),
    ];
    return bookSheet('S03b-DN', {
      id: code,
      title: 'Sổ cái',
      subtitle: '(Dùng cho hình thức kế toán Nhật ký chung)',
      heading: rangeText(from, to),
      unit: UNIT,
      portrait: true,
      tables: [{ caption: `Tài khoản:  ${accountTitle(data, code)}`, columns, letters: ['A', 'B', 'C', 'D', 'E', 'G', 'H', '1', '2'], rows }],
    });
  });
}

/** Phần mềm chưa lập chứng từ ghi sổ nên sổ theo hình thức này chỉ có số dư ban đầu (giống MISA đang dùng). */
const NO_CTGS = 'Phần mềm chưa có chức năng lập chứng từ ghi sổ nên sổ không có phát sinh.';

function ctgsLedger(data: Data, params: ReportParams): PaperSheet[] {
  const columns: ReportColumn[] = [
    day('date', 'Ngày, tháng ghi sổ', 70),
    text('docNo', 'Số hiệu', 70, { group: 'Chứng từ ghi sổ' }),
    day('docDate', 'Ngày, tháng', 70, 'Chứng từ ghi sổ'),
    text('description', 'Diễn giải', 220),
    text('counter', 'Số hiệu TK đối ứng', 60),
    figure('debit', 'Nợ', 90, 'Số tiền'),
    figure('credit', 'Có', 90, 'Số tiền'),
    text('note', 'Ghi chú', 70),
  ];
  return mainAccounts(data, params).map((code) => {
    const balance = sides(sum(data.book.opening.filter((o) => o.account.startsWith(code)), (o) => o.amount));
    return bookSheet('S02c1-DN', {
      id: code,
      title: 'Sổ cái',
      subtitle: '(Dùng cho hình thức kế toán Chứng từ ghi sổ)',
      heading: rangeText(params.from, params.to),
      portrait: true,
      tables: [
        {
          caption: `Tài khoản:  ${accountTitle(data, code)}`,
          columns,
          letters: ['A', 'B', 'C', 'D', 'E', '1', '2', 'G'],
          rows: [
            caption('open', '- Số dư đầu kỳ', balance),
            caption('moves', '- Số phát sinh trong kỳ'),
            caption('sum', '- Cộng số phát sinh'),
            caption('close', '- Số dư cuối kỳ', balance),
            caption('year', '- Cộng lũy kế từ đầu năm'),
          ],
        },
      ],
    });
  });
}

function ctgsRegister(params: ReportParams): PaperSheet {
  const columns = [text('date', 'Ngày chứng từ', 100, { center: true }), text('docNo', 'Số chứng từ', 100), figure('amount', 'Số tiền', 120), text('note', 'Ghi chú', 300)];
  return bookSheet('S02b-DN', {
    id: 'register',
    title: 'Sổ đăng ký chứng từ ghi sổ',
    subtitle: rangeText(params.from, params.to),
    portrait: true,
    tables: [
      {
        columns,
        letters: ['A', 'B', '1', 'C'],
        rows: [
          row('empty', { date: '\u00a0' }),
          row('month', {}, { strong: true, label: '- Cộng tháng', labelSpan: 2 }),
          row('quarter', {}, { strong: true, label: '- Cộng lũy kế từ đầu quý', labelSpan: 2 }),
        ],
      },
    ],
  });
}

/* ---------- Nhật ký - Sổ cái (S01-DN) ---------- */

/** Số tài khoản trên một phần bên phải của sổ. */
const ACCOUNTS_PER_TABLE = 6;

function journalLedger(data: Data, params: ReportParams): PaperSheet {
  const { from, to } = params;
  const period = data.entries.filter(inRange(from, to));
  const entries = params.merge ? merged(period) : period;
  const toDate = data.entries.filter(inRange(yearStart(from), to));
  const accounts = mainAccounts(data, { ...params, accountCodes: [] });
  const left: ReportColumn[] = [
    text('no', 'Thứ tự dòng', 40, { center: true }),
    day('date', 'Ngày tháng ghi sổ', 72),
    text('docNo', 'Số hiệu', 80, { group: 'Chứng từ', link: true }),
    day('docDate', 'Ngày, tháng', 72, 'Chứng từ'),
    ...(params.showInvoice ? [text('invoiceNo', 'Số hóa đơn', 75)] : []),
    text('description', 'Diễn giải', 280),
    figure('amount', 'Số tiền phát sinh', 100),
    text('debitAccount', 'Nợ', 55, { group: 'Số hiệu tài khoản đối ứng', center: true }),
    text('creditAccount', 'Có', 55, { group: 'Số hiệu tài khoản đối ứng', center: true }),
  ];
  const turnover = (list: Posting[], code: string, side: Side) => sum(list.filter((e) => e[side].startsWith(code)), (e) => e.amount);
  const opening = new Map(accounts.map((code) => [code, openingOf(data, code, params)]));
  const totals = [
    { id: 'sum', label: 'Cộng phát sinh', amount: sum(entries, (e) => e.amount), of: (code: string, side: Side) => turnover(entries, code, side) },
    {
      id: 'close',
      label: 'Số dư cuối kỳ',
      amount: 0,
      of: (code: string, side: Side) => sides(opening.get(code)! + turnover(period, code, 'debit') - turnover(period, code, 'credit'))[side],
    },
    { id: 'year', label: 'Cộng lũy kế từ đầu năm', amount: sum(toDate, (e) => e.amount), of: (code: string, side: Side) => turnover(toDate, code, side) },
  ];
  const journal: PaperTable = {
    columns: left,
    rows: [
      caption('open', 'Số dư đầu kỳ'),
      ...entries.map((e, i) =>
        row(
          `${i}`,
          { no: i + 1, ...voucherCells(e), invoiceNo: e.source.invoiceNo, amount: e.amount, debitAccount: e.debit, creditAccount: e.credit },
          { doc: e.source.doc },
        ),
      ),
      ...totals.map((t) => caption(t.id, t.label, { amount: t.amount })),
    ],
  };
  const chunks = Array.from({ length: Math.ceil(accounts.length / ACCOUNTS_PER_TABLE) }, (_, i) => accounts.slice(i * ACCOUNTS_PER_TABLE, (i + 1) * ACCOUNTS_PER_TABLE));
  const right = chunks.map((codes): PaperTable => {
    const columns = [
      text('no', 'Thứ tự dòng', 60, { center: true }),
      ...codes.flatMap((code) => [figure(`${code}d`, 'Nợ', 90, `TK ${code}`), figure(`${code}c`, 'Có', 90, `TK ${code}`)]),
    ];
    const cellsOf = (value: (code: string, side: Side) => number): Cells =>
      Object.fromEntries(codes.flatMap((code) => [[`${code}d`, value(code, 'debit')], [`${code}c`, value(code, 'credit')]]));
    return {
      caption: `Tài khoản ${codes[0]} đến ${codes[codes.length - 1]}`,
      newPage: true,
      columns,
      rows: [
        row('open', cellsOf((code, side) => sides(opening.get(code)!)[side]), { strong: true }),
        ...entries.map((e, i) => row(`${i}`, { no: i + 1, ...cellsOf((code, side) => (e[side].startsWith(code) ? e.amount : 0)) })),
        ...totals.map((t) => row(t.id, cellsOf(t.of), { strong: true })),
      ],
    };
  });
  return bookSheet('S01-DN', { id: 'journal-ledger', title: 'Nhật ký - Sổ cái', subtitle: rangeText(from, to), tables: [journal, ...right] });
}

/* ---------- Sổ nhật ký chung ---------- */

function generalJournal(data: Data, params: ReportParams): ReportResult {
  const period = data.entries.filter(inRange(params.from, params.to));
  const entries = params.merge ? merged(period) : period;
  const carried = params.showCarried ? sum(data.entries.filter((e) => e.date >= yearStart(params.from) && e.date < params.from), (e) => e.amount) : null;
  const rows = entries.flatMap((e, i) =>
    (['debit', 'credit'] as const).map((side) => {
      const l = lineOf(e, side);
      return row(`${i}${side}`, { ...voucherCells(e), account: l.account, counter: l.counter, debit: l.debit, credit: l.credit }, { doc: e.source.doc });
    }),
  );
  return table(
    [
      ...VOUCHER_COLUMNS,
      text('description', 'Diễn giải', 320),
      text('account', 'Tài khoản', 75),
      text('counter', 'TK đối ứng', 75),
      amount('debit', 'Phát sinh Nợ', 130),
      amount('credit', 'Phát sinh Có', 130),
    ],
    [{ id: 'all', rows: [...(carried === null ? [] : [caption('carried', 'Số lũy kế kỳ trước chuyển sang', { debit: carried, credit: carried })]), ...rows] }],
  );
}

/* ---------- Sổ nhật ký thu tiền, chi tiền ---------- */

/** Số cột tài khoản đối ứng được kẻ riêng, như MISA. */
const NAMED_COUNTERS = 4;

function cashJournal(data: Data, params: ReportParams, receipt: boolean): PaperSheet {
  const side: Side = receipt ? 'debit' : 'credit';
  const account = params.accountNo || '111';
  const own = data.entries.filter(
    (e) => inRange(params.from, params.to)(e) && e[side].startsWith(account) && (!params.bankAccountId || e.source.bankAccountId === params.bankAccountId),
  );
  const counters = [...new Set(own.map((e) => e[other(side)]))].sort();
  const named = Array.from({ length: NAMED_COUNTERS }, (_, i) => counters[i] ?? '');
  const group = `Ghi ${receipt ? 'Có' : 'Nợ'} các TK`;
  const columns: ReportColumn[] = [
    day('date', 'Ngày, tháng ghi sổ', 75),
    text('docNo', 'Số hiệu', 80, { group: 'Chứng từ', link: true }),
    day('docDate', 'Ngày, tháng', 75, 'Chứng từ'),
    text('description', 'Diễn giải', 200),
    figure('total', `Ghi ${receipt ? 'Nợ' : 'Có'} TK ${account}`, 100),
    ...named.map((code, i) => figure(`c${i}`, code, 90, group)),
    figure('rest', 'TK khác: Số tiền', 95, group),
    text('restAccount', 'TK khác: Số hiệu', 65, { group, center: true }),
  ];
  const cellsOf = (list: Posting[]): Cells => {
    const rest = list.filter((e) => !named.includes(e[other(side)]));
    return {
      total: sum(list, (e) => e.amount),
      ...Object.fromEntries(named.map((code, i) => [`c${i}`, sum(list.filter((e) => e[other(side)] === code), (e) => e.amount)])),
      rest: sum(rest, (e) => e.amount),
      restAccount: [...new Set(rest.map((e) => e[other(side)]))].join(', '),
    };
  };
  // "Cộng gộp theo chứng từ": mỗi chứng từ một dòng, không gộp thì mỗi bút toán một dòng.
  const lines = params.merge ? [...groupBy(own, (e) => `${e.date}|${e.source.docNo}`).values()] : own.map((e) => [e]);
  const rows = lines.map((list, i) => {
    const first = list[0]!;
    return row(`${i}`, { ...voucherCells(first), description: params.merge ? first.source.reason : first.source.description, ...cellsOf(list) }, { doc: first.source.doc });
  });
  const total = { ...cellsOf(own), restAccount: '' };
  return bookSheet(receipt ? 'S03a1-DN' : 'S03a2-DN', {
    id: 'cash-journal',
    title: `Sổ nhật ký ${receipt ? 'thu' : 'chi'} tiền`,
    subtitle: rangeText(params.from, params.to),
    tables: [
      {
        columns,
        letters: ['A', 'B', 'C', 'D', '1', '2', '3', '4', '5', '6', 'E'],
        rows: [...rows, row('total', total, { strong: true, label: 'Tổng cộng', labelSpan: 4 })],
      },
    ],
  });
}

/* ---------- Bảng tổng hợp phát sinh tài khoản ---------- */

function accountTurnover(data: Data, params: ReportParams): ReportResult {
  const period = data.entries.filter(inRange(params.from, params.to));
  // Không tích tài khoản nào: mọi tài khoản trong danh mục có số liệu, cả TK tổng hợp lẫn tiết khoản (như MISA).
  const codes = active(data, params.accountCodes.length ? params.accountCodes : [...data.names.keys(), ...usedAccounts(data)], params);
  const groups = codes.map((code): ReportGroup => {
    const lines = linesOf(period, (account) => account.startsWith(code));
    const counters = [...groupBy(lines, (l) => (params.parentCounter ? l.counter.slice(0, 3) : l.counter))].sort(([a], [b]) => a.localeCompare(b));
    const opening = openingOf(data, code, params);
    const debit = sum(lines, (l) => l.debit);
    const credit = sum(lines, (l) => l.credit);
    const line = (id: string, name: string, values: Cells, counter = '', strong = false) => row(`${code}|${id}`, { counter, name, ...values }, { strong });
    return {
      id: code,
      title: `Tài khoản : ${code}`,
      rows: [
        line('open', 'Số dư đầu kỳ', sides(opening), '', true),
        ...counters.map(([counter, list]) => line(counter, data.names.get(counter) ?? '', { debit: sum(list, (l) => l.debit), credit: sum(list, (l) => l.credit) }, counter)),
        line('sum', 'Cộng', { debit, credit }, '', true),
        line('close', 'Số dư cuối kỳ', sides(opening + debit - credit), '', true),
      ],
    };
  });
  return table(
    [text('counter', 'TK đối ứng', 150), text('name', 'Tên TK đối ứng', 380), amount('debit', 'Nợ', 180, { sum: false }), amount('credit', 'Có', 180, { sum: false })],
    groups,
  );
}

/* ---------- Tổng hợp theo mã thống kê ---------- */

async function statCodeSummary(data: Data, params: ReportParams): Promise<ReportResult> {
  const names = new Map((await statCodesDb.list()).map((s) => [s.code.toUpperCase(), s.name]));
  const wanted = new Set(params.statCodes.map((c) => c.toUpperCase()));
  const own = data.entries.filter((e) => {
    const code = e.source.statCode.trim().toUpperCase();
    return code && inRange(params.from, params.to)(e) && (!wanted.size || wanted.has(code));
  });
  const picked = (account: string) => !params.accountCodes.length || params.accountCodes.some(under(account));
  const rows = [...groupBy(linesOf(own, picked), (l) => `${l.account}|${l.e.source.statCode.trim().toUpperCase()}`)]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, list]) => {
      const [account, code] = key.split('|') as [string, string];
      return row(key, { account, code, name: names.get(code) ?? '', debit: sum(list, (l) => l.debit), credit: sum(list, (l) => l.credit) });
    });
  return table(
    [text('account', 'Tài khoản', 120), text('code', 'Mã thống kê', 200), text('name', 'Tên thống kê', 360), amount('debit', 'Phát sinh Nợ', 170), amount('credit', 'Phát sinh Có', 170)],
    [{ id: 'all', rows }],
  );
}

/* ---------- Chứng từ chưa lập chứng từ ghi sổ ---------- */

/** Chưa có chứng từ ghi sổ nên mọi chứng từ trong kỳ đều chưa lập. */
function unbookedVouchers(data: Data, params: ReportParams): ReportResult {
  const period = data.entries.filter(inRange(params.from, params.to));
  const groups = JOURNAL_TYPES.filter((t) => !params.docTypes.length || params.docTypes.includes(t.code)).flatMap((type): ReportGroup[] => {
    const rows = period
      .filter((e) => e.source.type === type.code)
      .map((e, i) =>
        row(
          `${type.code}${i}`,
          { docDate: e.source.docDate, docNo: e.source.docNo, description: e.source.description, debit: e.debit, credit: e.credit, amount: e.amount },
          { doc: e.source.doc },
        ),
      );
    return rows.length ? [{ id: type.code, rows, parent: { id: type.code, title: `Loại chứng từ : ${type.name} (${rows.length})` } }] : [];
  });
  return table(
    [day('docDate', 'Ngày chứng từ', 105), text('docNo', 'Số chứng từ', 110, { link: true }), text('description', 'Diễn giải', 420), text('debit', 'TK Nợ', 90), text('credit', 'TK Có', 90), amount('amount', 'Số tiền', 180)],
    groups,
    { subtitle: periodLabel(params.from, params.to) },
  );
}

const REPORTS: Record<LedgerReportId, (data: Data, params: ReportParams) => ReportResult | Promise<ReportResult>> = {
  accountLedger,
  sourceSummaryDebit: (data, params) => paper([sourceSummary(data, params, 'debit')]),
  sourceSummaryCredit: (data, params) => paper([sourceSummary(data, params, 'credit')]),
  nominalLedger: (data, params) => paper(nominalLedger(data, params)),
  ctgsLedger: (data, params) => paper(ctgsLedger(data, params), NO_CTGS),
  ctgsRegister: (_, params) => paper([ctgsRegister(params)], NO_CTGS),
  journalLedger: (data, params) => paper([journalLedger(data, params)]),
  generalJournal,
  receiptJournal: (data, params) => paper([cashJournal(data, params, true)]),
  paymentJournal: (data, params) => paper([cashJournal(data, params, false)]),
  accountTurnover,
  statCodeSummary,
  unbookedVouchers,
};

export const ledgerReportsDb = {
  async run(id: LedgerReportId, params: ReportParams): Promise<ReportResult> {
    await delay(100);
    return REPORTS[id](await load(params), params);
  },
};
