/**
 * Mô phỏng backend của Báo cáo → Báo cáo tài chính (ảnh MISA ngày 11/12/2026). Tính từ sổ cái dựng ở
 * `generalLedger`, trình bày thành các trang mẫu in.
 */
import type { FinancialReportId, ISODate, PaperSheet, PaperTable, ReportColumn, ReportParams, ReportResult, ReportRow } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { accountsDb } from './accountsDb';
import { previousPeriod } from './cashReportsDb';
import { delay } from './delay';
import {
  BALANCE_SHEET,
  CASH_AND_LOAN,
  CASH_DIRECT_OPERATING,
  CASH_FINANCING,
  CASH_INVESTING,
  cashLineOf,
  FEE_LINES,
  INCOME_STATEMENT,
  TAX_LINES,
  type FormLine,
} from './financialForms';
import { financialNotes } from './financialNotes';
import { generalLedger, isCash, startsWithAny, type Ledger, type Side } from './generalLedger';
import { col, money } from './reportColumns';
import { sessionUser } from './userStore';

export const FORM_BASIS = ['(Ban hành theo Thông tư số 200/2014/TT-BTC', 'Ngày 22/12/2014 của Bộ Tài chính)'];
export const UNIT = 'Đơn vị tính: VND';
const SIGNS = ['Người lập biểu', 'Kế toán trưởng', 'Giám đốc'];
const FOOTER = ['- Số chứng chỉ hành nghề:', '- Đơn vị cung cấp dịch vụ kế toán:'];
const CASH_ACCOUNTS = ['111', '112', '113'];

export const dayBefore = (date: ISODate) => dayjs(date).subtract(1, 'day').format(ISO_DATE);
export const yearStart = (date: ISODate) => `${date.slice(0, 4)}-01-01`;
const yearAgo = (date: ISODate) => dayjs(date).subtract(1, 'year').format(ISO_DATE);
const longDate = (date: ISODate) => `ngày ${date.slice(8)} tháng ${Number(date.slice(5, 7))} năm ${date.slice(0, 4)}`;
export const rangeText = (from: ISODate, to: ISODate) => `Từ ngày ${fmtDate(from)} đến ngày ${fmtDate(to)}`;
const quarterOf = (date: ISODate) => Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1;
const quarterText = (to: ISODate) => `Quý ${quarterOf(to)} năm ${to.slice(0, 4)}`;

/** Cột số: số 0 để trống, số âm trong ngoặc màu đỏ. */
const amount = (key: string, title: string, width: number, group?: string): ReportColumn =>
  money(key, title, { width, parens: true, blankZero: true, group, sum: false });
const centered = (key: string, title: string, width: number): ReportColumn => col(key, title, { width, center: true });

type Cells = ReportRow['cells'];
const row = (id: string, cells: Cells, extra: Partial<ReportRow> = {}): ReportRow => ({ id, cells, ...extra });
const isZeroRow = (r: ReportRow, columns: ReportColumn[]) => columns.every((c) => c.type !== 'number' || !r.cells[c.key]);

/** Tên ghi ở ô "Người lập biểu": người đang đăng nhập. */
const maker = () => {
  const profile = sessionUser()?.profile;
  return profile ? `${profile.lastName} ${profile.firstName}` : '';
};

/** Phần ký của mẫu B01, B02, B03, B09. */
export const statementSigns = (params: ReportParams, dated: boolean) => ({
  signs: SIGNS,
  signDate: true,
  signDateText: dated ? `Lập, ${longDate(params.noticeDate).replace('ngày', 'Ngày')}` : undefined,
  signerNames: [maker(), '', dated ? params.director : ''],
  footer: FOOTER,
});

/* ---------- Bảng cân đối tài khoản ---------- */

async function trialBalance(book: Ledger, params: ReportParams, management: boolean): Promise<PaperSheet> {
  const accounts = (await accountsDb.list()).sort((a, b) => a.code.localeCompare(b.code));
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const levelOf = (id: string): number => {
    const parent = byId.get(id)?.parentId;
    return parent ? levelOf(parent) + 1 : 1;
  };
  const balance = (code: string, nature: string, split: boolean, asOf: ISODate): Record<Side, number> => {
    if (split && params.bothSides) return book.sides([code], asOf, 'partner');
    const net = book.net([code], asOf);
    if (nature === 'debit') return { debit: net, credit: 0 };
    if (nature === 'credit') return { debit: 0, credit: -net };
    return net >= 0 ? { debit: net, credit: 0 } : { debit: 0, credit: -net };
  };
  const columns: ReportColumn[] = [
    col('code', 'Số hiệu tài khoản', { width: 70 }),
    col('name', 'Tên tài khoản', { width: 230 }),
    amount('openDebit', 'Nợ', 105, 'Đầu kỳ'),
    amount('openCredit', 'Có', 105, 'Đầu kỳ'),
    amount('debit', 'Nợ', 105, 'Phát sinh'),
    amount('credit', 'Có', 105, 'Phát sinh'),
    ...(management ? [amount('yearDebit', 'Nợ lũy kế', 105, 'Phát sinh'), amount('yearCredit', 'Có lũy kế', 105, 'Phát sinh')] : []),
    amount('closeDebit', 'Nợ', 105, 'Cuối kỳ'),
    amount('closeCredit', 'Có', 105, 'Cuối kỳ'),
  ];
  const { from, to } = params;
  const entries = accounts
    .map((a) => ({ account: a, level: levelOf(a.id) }))
    .filter((x) => x.level <= params.accountLevel)
    .map(({ account: a, level }) => {
      const open = balance(a.code, a.nature, a.trackObject, dayBefore(from));
      const close = balance(a.code, a.nature, a.trackObject, to);
      const cells: Cells = {
        code: a.code,
        name: a.name,
        openDebit: open.debit,
        openCredit: open.credit,
        debit: book.turnover([a.code], 'debit', from, to),
        credit: book.turnover([a.code], 'credit', from, to),
        yearDebit: book.turnover([a.code], 'debit', yearStart(from), to),
        yearCredit: book.turnover([a.code], 'credit', yearStart(from), to),
        closeDebit: close.debit,
        closeCredit: close.credit,
      };
      return { level, row: row(a.code, cells) };
    })
    .filter((x) => !isZeroRow(x.row, columns));
  const total = Object.fromEntries(
    columns.filter((c) => c.type === 'number').map((c) => [c.key, entries.filter((x) => x.level === 1).reduce((s, x) => s + Number(x.row.cells[c.key] ?? 0), 0)]),
  );
  return {
    id: 'trial',
    title: 'Bảng cân đối tài khoản',
    subtitle: rangeText(from, to),
    unit: UNIT,
    tables: [{ columns, rows: [...entries.map((x) => x.row), row('total', total, { strong: true, label: 'Cộng', labelSpan: 2 })] }],
    signs: SIGNS,
    signDate: true,
    signerNames: [maker(), '', ''],
  };
}

/* ---------- B01: Bảng cân đối kế toán ---------- */

function sheetValues(book: Ledger, asOf: ISODate): Map<string, number> {
  const byCode = new Map(BALANCE_SHEET.flatMap((l) => (l.code ? [[l.code, l] as const] : [])));
  const done = new Map<string, number>();
  const of = (code: string): number => {
    const cached = done.get(code);
    if (cached !== undefined) return cached;
    const line = byCode.get(code) as FormLine;
    const value = line.sum ? line.sum.reduce((s, c) => s + of(c), 0) : (line.value?.(book, asOf) ?? 0);
    done.set(code, value);
    return value;
  };
  for (const code of byCode.keys()) of(code);
  return done;
}

function balanceSheet(book: Ledger, params: ReportParams, interim: boolean): { sheet: PaperSheet; warning?: string } {
  const { from, to } = params;
  const end = sheetValues(book, to);
  const start = sheetValues(book, dayBefore(interim ? yearStart(to) : from));
  const columns = [
    col('name', 'Chỉ tiêu', { width: 330 }),
    centered('code', 'Mã số', 55),
    centered('ref', 'Thuyết minh', 90),
    amount('end', interim ? 'Số cuối quý' : 'Số cuối kỳ', 130),
    amount('start', interim ? 'Số đầu năm' : 'Số đầu kỳ', 130),
  ];
  const rows = BALANCE_SHEET.map((l, i) =>
    row(l.code ?? `head-${i}`, { name: l.name, code: l.code ?? '', ref: l.ref ?? '', end: l.code ? (end.get(l.code) ?? 0) : null, start: l.code ? (start.get(l.code) ?? 0) : null }, { strong: l.bold }),
  ).filter((r) => !params.hideZero || !r.cells.code || r.cells.code === '270' || r.cells.code === '440' || !isZeroRow(r, columns));
  const gap = (v: Map<string, number>) => (v.get('270') ?? 0) - (v.get('440') ?? 0);
  const off = gap(end) || gap(start);
  return {
    sheet: {
      id: 'balance',
      formCode: { code: interim ? 'B01a-DN' : 'B01-DN', basis: FORM_BASIS },
      title: interim ? 'Bảng cân đối kế toán giữa niên độ' : 'Bảng cân đối kế toán',
      subtitle: interim ? `(Dạng đầy đủ) – ${quarterText(to)}` : `Tại ${longDate(to)}`,
      heading: interim
        ? `Tại ${longDate(to)}`
        : `(Áp dụng cho doanh nghiệp ${params.statBy === 'no' ? 'không ' : ''}đáp ứng giả định hoạt động liên tục)`,
      unit: UNIT,
      portrait: true,
      tables: [{ columns, letters: ['1', '2', '3', '4', '5'], rows }],
      ...statementSigns(params, true),
    },
    warning: off ? `Tổng cộng tài sản trừ tổng cộng nguồn vốn = ${fmtNumber(off)} đ.` : undefined,
  };
}

/* ---------- B02: Kết quả hoạt động kinh doanh ---------- */

function incomeValues(book: Ledger, from: ISODate, to: ISODate): Map<string, number> {
  const done = new Map<string, number>();
  // Các mã số cộng, trừ luôn đứng sau các mã thành phần.
  for (const l of INCOME_STATEMENT) {
    const of = (codes: string[] = []) => codes.reduce((s, c) => s + (done.get(c) ?? 0), 0);
    done.set(l.code, l.plus ? of(l.plus) - of(l.minus) : (l.value?.(book, from, to) ?? 0));
  }
  return done;
}

function incomeStatement(book: Ledger, params: ReportParams, interim: boolean): PaperSheet {
  const { from, to } = params;
  const periods: [key: string, title: string, from: ISODate, to: ISODate, group?: string][] = interim
    ? [
        ['q', 'Năm nay', from, to, `Quý ${quarterOf(to)}`],
        ['qp', 'Năm trước', yearAgo(from), yearAgo(to), `Quý ${quarterOf(to)}`],
        ['y', 'Năm nay', yearStart(to), to, 'Lũy kế từ đầu năm đến cuối quý này'],
        ['yp', 'Năm trước', yearStart(yearAgo(to)), yearAgo(to), 'Lũy kế từ đầu năm đến cuối quý này'],
      ]
    : [
        ['cur', 'Kỳ này', from, to],
        ['prev', 'Kỳ trước', previousPeriod(from, to).from, previousPeriod(from, to).to],
      ];
  const values = periods.map(([key, , a, b]) => [key, incomeValues(book, a, b)] as const);
  const columns = [
    col('name', 'Chỉ tiêu', { width: 320 }),
    centered('code', 'Mã số', 50),
    centered('ref', 'Thuyết minh', 70),
    ...periods.map(([key, title, , , group]) => ({ ...amount(key, title, interim ? 100 : 130), group })),
  ];
  const rows = INCOME_STATEMENT.map((l) =>
    row(l.code, { name: l.name, code: l.code, ref: l.ref ?? '', ...Object.fromEntries(values.map(([key, v]) => [key, v.get(l.code) ?? 0])) }),
  ).filter((r) => !params.hideZero || !isZeroRow(r, columns));
  return {
    id: 'income',
    formCode: { code: interim ? 'B02a-DN' : 'B02-DN', basis: FORM_BASIS },
    title: interim ? 'Báo cáo kết quả hoạt động kinh doanh giữa niên độ' : 'Báo cáo kết quả hoạt động kinh doanh',
    subtitle: interim ? `(Dạng đầy đủ) – ${quarterText(to)}` : rangeText(from, to),
    unit: UNIT,
    portrait: true,
    tables: [{ columns, letters: columns.map((_, i) => String(i + 1)), rows }],
    notes: ['Ghi chú: (*) Chỉ áp dụng tại công ty cổ phần'],
    ...statementSigns(params, false),
  };
}

/* ---------- B03: Lưu chuyển tiền tệ ---------- */

/** Tiền vào (dương), ra (âm) trong kỳ theo mã số của phương pháp trực tiếp. Không tính chuyển giữa các TK tiền. */
function cashFlows(book: Ledger, from: ISODate, to: ISODate) {
  const lines = new Map<string, number>();
  const moves: { counter: string; value: number }[] = [];
  for (const p of book.postings) {
    if (p.date < from || p.date > to || isCash(p.debit) === isCash(p.credit)) continue;
    const received = isCash(p.debit);
    const counter = received ? p.credit : p.debit;
    const value = received ? p.amount : -p.amount;
    const code = cashLineOf(counter, received);
    lines.set(code, (lines.get(code) ?? 0) + value);
    moves.push({ counter, value });
  }
  return { lines, moves };
}

type CashValues = Map<string, number>;

const total = (values: CashValues, codes: string[]) => codes.reduce((s, c) => s + (values.get(c) ?? 0), 0);

/** Phần II, III và số cuối: chung cho hai phương pháp. `values` đã có mã 20. */
function finishCash(book: Ledger, values: CashValues, flows: CashValues, from: ISODate): CashValues {
  for (const [code] of [...CASH_INVESTING, ...CASH_FINANCING]) values.set(code, flows.get(code) ?? 0);
  values.set('30', total(values, CASH_INVESTING.map(([c]) => c)));
  values.set('40', total(values, CASH_FINANCING.map(([c]) => c)));
  values.set('50', total(values, ['20', '30', '40']));
  values.set('60', book.net(CASH_ACCOUNTS, dayBefore(from)));
  values.set('70', total(values, ['50', '60', '61']));
  return values;
}

function directValues(book: Ledger, from: ISODate, to: ISODate): CashValues {
  const { lines } = cashFlows(book, from, to);
  const values: CashValues = new Map(CASH_DIRECT_OPERATING.map(([c]) => [c, lines.get(c) ?? 0]));
  values.set('20', total(values, CASH_DIRECT_OPERATING.map(([c]) => c)));
  return finishCash(book, values, lines, from);
}

const INDIRECT_ADJUSTMENTS: [code: string, name: string][] = [
  ['02', '- Khấu hao TSCĐ và BĐSĐT'],
  ['03', '- Các khoản dự phòng'],
  ['04', '- Lãi, lỗ chênh lệch tỷ giá hối đoái do đánh giá lại các khoản mục tiền tệ có gốc ngoại tệ'],
  ['05', '- Lãi, lỗ từ hoạt động đầu tư'],
  ['06', '- Chi phí lãi vay'],
  ['07', '- Các khoản điều chỉnh khác'],
];
const INDIRECT_CHANGES: [code: string, name: string][] = [
  ['09', '- Tăng, giảm các khoản phải thu'],
  ['10', '- Tăng, giảm hàng tồn kho'],
  ['11', '- Tăng, giảm các khoản phải trả (không kể lãi vay phải trả, thuế thu nhập doanh nghiệp phải nộp)'],
  ['12', '- Tăng, giảm chi phí trả trước'],
  ['13', '- Tăng, giảm chứng khoán kinh doanh'],
  ['14', '- Tiền lãi vay đã trả'],
  ['15', '- Thuế thu nhập doanh nghiệp đã nộp'],
  ['16', '- Tiền thu khác từ hoạt động kinh doanh'],
  ['17', '- Tiền chi khác cho hoạt động kinh doanh'],
];

function indirectValues(book: Ledger, from: ISODate, to: ISODate): CashValues {
  const { lines, moves } = cashFlows(book, from, to);
  /** Ảnh hưởng tới tiền của thay đổi số dư: tài sản tăng là trừ, nợ phải trả tăng là cộng. */
  const change = (...accounts: string[]) => -(book.net(accounts, to) - book.net(accounts, dayBefore(from)));
  const paid = (account: string) => moves.filter((m) => startsWithAny(m.counter, [account])).reduce((s, m) => s + m.value, 0);
  const values: CashValues = new Map([
    ['01', book.profit(from, to, ['5', '6', '7', '811'])],
    ['02', change('214')],
    ['03', change('229', '352')],
    ['05', -moves.filter((m) => m.counter.startsWith('515')).reduce((s, m) => s + m.value, 0)],
    ['06', book.turnover(['635'], 'debit', from, to, CASH_AND_LOAN)],
    ['09', change('131', '133', '136', '138', '141', '171', '244')],
    ['10', change('151', '152', '153', '154', '155', '156', '157', '158')],
    ['11', change('331', '333', '334', '335', '336', '337', '338', '344', '353', '356') - change('3334')],
    ['12', change('242')],
    ['13', change('121')],
    ['14', paid('635')],
    ['15', paid('3334')],
  ]);
  values.set('08', total(values, ['01', ...INDIRECT_ADJUSTMENTS.map(([c]) => c)]));
  values.set('20', total(values, ['08', ...INDIRECT_CHANGES.map(([c]) => c)]));
  return finishCash(book, values, lines, from);
}

type CashMode = 'direct' | 'indirect' | 'interim';

function cashStatement(book: Ledger, params: ReportParams, mode: CashMode): { sheet: PaperSheet; warning?: string } {
  const { from, to } = params;
  const interim = mode === 'interim';
  const previous = previousPeriod(from, to);
  const periods: [key: string, title: string, from: ISODate, to: ISODate][] = interim
    ? [
        ['cur', 'Năm nay', yearStart(to), to],
        ['prev', 'Năm trước', yearStart(yearAgo(to)), yearAgo(to)],
      ]
    : [
        ['cur', 'Kỳ này', from, to],
        ['prev', 'Kỳ trước', previous.from, previous.to],
      ];
  const compute = mode === 'indirect' ? indirectValues : directValues;
  const values = periods.map(([key, , a, b]) => [key, compute(book, a, b)] as const);
  const columns = [
    col('name', 'Chỉ tiêu', { width: 360 }),
    centered('code', 'Mã số', 50),
    centered('ref', 'Thuyết minh', 80),
    ...periods.map(([key, title]) => ({ ...amount(key, title, 130), group: interim ? 'Lũy kế từ đầu năm đến cuối quý này' : undefined })),
  ];
  const item = (code: string, name: string, extra: Partial<ReportRow> = {}, ref = '') =>
    row(code, { name, code, ref, ...Object.fromEntries(values.map(([key, v]) => [key, v.get(code) ?? 0])) }, extra);
  const title = (id: string, name: string) => row(id, { name }, { strong: true });
  const subtotal = (code: string, name: string) => item(code, name, { strong: true, italic: true });
  const items = (list: [string, string][]) => list.map(([code, name]) => item(code, name));
  const operating =
    mode === 'indirect'
      ? [
          item('01', '1. Lợi nhuận trước thuế', { strong: true }),
          title('adjust', '2. Điều chỉnh cho các khoản'),
          ...items(INDIRECT_ADJUSTMENTS),
          item('08', '3. Lợi nhuận từ hoạt động kinh doanh trước thay đổi vốn lưu động', { strong: true }),
          ...items(INDIRECT_CHANGES),
        ]
      : items(CASH_DIRECT_OPERATING);
  const rows = [
    title('op', 'I. Lưu chuyển tiền từ hoạt động kinh doanh'),
    ...operating,
    subtotal('20', 'Lưu chuyển tiền thuần từ hoạt động kinh doanh'),
    title('inv', 'II. Lưu chuyển tiền từ hoạt động đầu tư'),
    ...items(CASH_INVESTING),
    subtotal('30', 'Lưu chuyển tiền thuần từ hoạt động đầu tư'),
    title('fin', 'III. Lưu chuyển tiền từ hoạt động tài chính'),
    ...items(CASH_FINANCING),
    subtotal('40', 'Lưu chuyển tiền thuần từ hoạt động tài chính'),
    item('50', 'Lưu chuyển tiền thuần trong kỳ (50 = 20 + 30 + 40)', { strong: true }),
    item('60', 'Tiền và tương đương tiền đầu kỳ', { strong: true }),
    item('61', 'Ảnh hưởng của thay đổi tỷ giá hối đoái quy đổi ngoại tệ'),
    item('70', 'Tiền và tương đương tiền cuối kỳ (70 = 50 + 60 + 61)', { strong: true }, 'VII.34'),
  ].filter((r) => !params.hideZero || !r.cells.code || !isZeroRow(r, columns));

  // Gián tiếp phải ra cùng số với trực tiếp; lệch là có bút toán chưa xếp được vào chỉ tiêu nào.
  let warning: string | undefined;
  if (mode === 'indirect') {
    const gap = (values[0]![1].get('20') ?? 0) - (directValues(book, from, to).get('20') ?? 0);
    if (gap) warning = `Lưu chuyển tiền từ hoạt động kinh doanh theo phương pháp gián tiếp lệch trực tiếp ${fmtNumber(gap)} đ.`;
  }
  return {
    warning,
    sheet: {
      id: `cash-${mode}`,
      formCode: { code: interim ? 'B03a-DN' : 'B03-DN', basis: FORM_BASIS },
      title: interim ? 'Báo cáo lưu chuyển tiền tệ giữa niên độ' : 'Báo cáo lưu chuyển tiền tệ',
      subtitle: interim ? `(Dạng đầy đủ) – ${quarterText(to)}` : `(Theo phương pháp ${mode === 'indirect' ? 'gián tiếp' : 'trực tiếp'})`,
      heading: interim ? '(Theo phương pháp trực tiếp)' : rangeText(from, to),
      unit: UNIT,
      portrait: true,
      tables: [{ columns, letters: ['1', '2', '3', '4', '5'], rows }],
      ...statementSigns(params, false),
    },
  };
}

/* ---------- Tình hình thực hiện nghĩa vụ với nhà nước ---------- */

function stateObligations(book: Ledger, params: ReportParams): PaperSheet {
  const { from, to } = params;
  const NUMBERS = ['open', 'due', 'paid', 'yearDue', 'yearPaid', 'close'];
  const columns = [
    col('name', 'Chỉ tiêu', { width: 270 }),
    centered('code', 'Mã số', 50),
    amount('open', 'Số còn phải nộp kỳ trước chuyển sang', 130),
    amount('due', 'Số phải nộp', 110, 'Số phát sinh trong kỳ'),
    amount('paid', 'Số đã nộp', 110, 'Số phát sinh trong kỳ'),
    amount('yearDue', 'Số phải nộp', 110, 'Số phát sinh lũy kế'),
    amount('yearPaid', 'Số đã nộp', 110, 'Số phát sinh lũy kế'),
    amount('close', 'Số còn phải nộp cuối kỳ', 130),
  ];
  /** Đã nộp = trả bằng tiền; ghi giảm khác (hàng bán trả lại) trừ vào số phải nộp. */
  const movement = (accounts: string[], start: ISODate) => {
    const paid = book.turnover(accounts, 'debit', start, to, CASH_ACCOUNTS);
    const due = book.turnover(accounts, 'credit', start, to) - (book.turnover(accounts, 'debit', start, to) - paid);
    return { due, paid };
  };
  const values = (accounts: string[]) => {
    const open = accounts.length ? -book.net(accounts, dayBefore(from)) : 0;
    const period = movement(accounts, from);
    const year = movement(accounts, yearStart(from));
    return [open, period.due, period.paid, year.due, year.paid, open + period.due - period.paid];
  };
  const listed = [...TAX_LINES, ...FEE_LINES].flatMap(([code, , accounts]) => (code === '20' ? [] : accounts));
  const all = values(['333']);
  const mapped = values(listed);
  const computed = [...TAX_LINES, ...FEE_LINES].map(([code, name, accounts]) => ({
    code,
    name,
    // "Các loại thuế khác" lấy cả phần TK 333 chưa xếp vào mã nào.
    values: code === '20' ? all.map((v, i) => v - mapped[i]!) : values(accounts),
  }));
  const sumOf = (codes: [string, string, string[]][]) =>
    NUMBERS.map((_, i) => computed.filter((c) => codes.some(([code]) => code === c.code)).reduce((s, c) => s + c.values[i]!, 0));
  const make = (code: string, name: string, v: number[], extra: Partial<ReportRow> = {}) =>
    row(code, { name, code, ...Object.fromEntries(NUMBERS.map((key, i) => [key, v[i]!])) }, extra);
  const tax = sumOf(TAX_LINES);
  const fee = sumOf(FEE_LINES);
  const rows = [
    make('10', 'I – Thuế', tax, { strong: true }),
    ...computed.filter((c) => TAX_LINES.some(([code]) => code === c.code)).map((c) => make(c.code, c.name, c.values)),
    make('30', 'II – Các khoản phải nộp khác', fee, { strong: true }),
    ...computed.filter((c) => FEE_LINES.some(([code]) => code === c.code)).map((c) => make(c.code, c.name, c.values)),
    make('40', 'Tổng cộng', tax.map((v, i) => v + fee[i]!), { strong: true }),
  ];
  return {
    id: 'state',
    title: 'Tình hình thực hiện nghĩa vụ đối với nhà nước',
    subtitle: rangeText(from, to),
    unit: UNIT,
    tables: [{ columns, letters: ['A', 'B', '1', '2', '3', '4', '5', '6'], rows } satisfies PaperTable],
    signs: SIGNS,
    signHint: '(Ký, ghi rõ họ tên)',
    signerNames: [maker(), '', ''],
  };
}

/* ---------- Chạy báo cáo ---------- */

async function build(id: FinancialReportId, book: Ledger, params: ReportParams): Promise<{ sheets: PaperSheet[]; warnings: (string | undefined)[] }> {
  const single = (sheet: PaperSheet) => ({ sheets: [sheet], warnings: [] });
  const checked = ({ sheet, warning }: { sheet: PaperSheet; warning?: string }) => ({ sheets: [sheet], warnings: [warning] });
  switch (id) {
    case 'trialBalanceManagement':
    case 'trialBalance':
      return single(await trialBalance(book, params, id === 'trialBalanceManagement'));
    case 'balanceSheet':
    case 'balanceSheetInterim': {
      const main = checked(balanceSheet(book, params, id === 'balanceSheetInterim'));
      // Các báo cáo được tích lập kèm, in nối tiếp.
      const more = await Promise.all(params.statements.map((s) => build(s, book, params)));
      return { sheets: [main, ...more].flatMap((r) => r.sheets), warnings: [main, ...more].flatMap((r) => r.warnings) };
    }
    case 'incomeStatement':
    case 'incomeStatementInterim':
      return single(incomeStatement(book, params, id === 'incomeStatementInterim'));
    case 'cashStatement':
      return checked(cashStatement(book, params, 'direct'));
    case 'cashStatementIndirect':
      return checked(cashStatement(book, params, 'indirect'));
    case 'cashStatementInterim':
      return checked(cashStatement(book, params, 'interim'));
    case 'stateObligations':
      return single(stateObligations(book, params));
    case 'financialNotes':
      return single(financialNotes(book, params, statementSigns(params, false)));
  }
}

/** Báo cáo lấy số dư nên phải báo khi số dư đầu kỳ nhập vào chưa cân. */
const NEEDS_OPENING: FinancialReportId[] = ['trialBalanceManagement', 'trialBalance', 'balanceSheet', 'balanceSheetInterim', 'financialNotes'];

export const financialReportsDb = {
  async run(id: FinancialReportId, params: ReportParams): Promise<ReportResult> {
    await delay(100);
    const book = await generalLedger();
    const { sheets, warnings } = await build(id, book, params);
    const gap = NEEDS_OPENING.includes(id) ? book.openingGap() : 0;
    if (gap) {
      warnings.unshift(`Số dư đầu kỳ đang lệch (tổng dư Nợ − tổng dư Có = ${fmtNumber(gap)} đ) nên bảng không cân. Nhập đủ ở Nghiệp vụ → Nhập số dư ban đầu.`);
    }
    return { kind: 'paper', sheets, warning: warnings.filter(Boolean).join(' ') || undefined };
  },
};
