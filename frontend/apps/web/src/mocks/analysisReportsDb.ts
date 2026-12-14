/**
 * Báo cáo → Báo cáo phân tích, theo ảnh MISA ngày 11/12/2026.
 *
 * Doanh thu, chi phí, lợi nhuận lấy từ sổ cái, cùng cách tính với B02-DN (giá chưa thuế). Hai báo cáo số lượng bán,
 * doanh số lấy từ chứng từ bán. Đơn vị và khoản mục chi phí chỉ có trên phiếu thu chi (đơn vị) và phân bổ CCDC.
 */
import { codesInGroup, type AnalysisReportId, Department, ExpenseItem, ISODate, PaperSheet, ReportColumn, ReportParams, ReportResult, ReportRow } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, ISO_DATE } from '@/shared/lib/format';
import { accountsDb } from './accountsDb';
import { delay } from './delay';
import { departmentsDb } from './departmentsDb';
import { expenseItemsDb } from './expenseItemsDb';
import { generalLedger, Ledger } from './generalLedger';
import { col, money, qty } from './reportColumns';
import { itemCategoriesDb } from './itemCategoriesDb';
import { groupBy, loadSales, netOf, signed, sum, type ReportContext, type SaleLine } from './salesReportData';

const INDENT = '    ';

/* ---------- Dòng chỉ tiêu ---------- */

/** Một cột số liệu: một kỳ, một đơn vị hoặc tổng cộng. */
interface Scope {
  book: Ledger;
  from: ISODate;
  to: ISODate;
}

type Amount = (scope: Scope) => number;

interface Line {
  id: string;
  /** Cột "STT" hoặc "Mã số". */
  code?: string;
  name: string;
  account?: string;
  /** Thụt đầu dòng. */
  level?: number;
  strong?: boolean;
  /** Không có thì là dòng tiêu đề, để trống số. */
  value?: Amount;
  /** Dòng chỉ số: `value` chia cho số này, ra %. */
  percentOf?: Amount;
}

const turnover = (account: string): Amount => ({ book, from, to }) => book.turnover([account], 'credit', from, to);
/** Chi phí và giảm trừ doanh thu: bên Nợ trừ phần ghi giảm bên Có. */
const expense = (account: string): Amount => ({ book, from, to }) => -book.profit(from, to, [account]);
const add = (...parts: Amount[]): Amount => (scope) => parts.reduce((total, part) => total + part(scope), 0);
const minus = (a: Amount, b: Amount): Amount => (scope) => a(scope) - b(scope);

/** Số chia cho 0: không có gì để so thì 0, có tử số mà không có doanh thu thì để trống. */
const percent = (part: number, whole: number, digits = 0) =>
  whole ? Math.round((part / whole) * 100 * 10 ** digits) / 10 ** digits : part ? null : 0;

const salesRevenue = turnover('511');
const deductions = expense('521');
const netRevenue = minus(salesRevenue, deductions);
const financeIncome = turnover('515');
const otherIncome = turnover('711');
const totalRevenue = add(netRevenue, financeIncome, otherIncome);
const cogs = expense('632');
const selling = expense('641');
const admin = expense('642');
const financeCost = expense('635');
const otherCost = expense('811');
const totalCost = add(cogs, selling, admin, financeCost, otherCost);

interface Catalog {
  /** Các cột dùng để biết dòng chi tiết nào có số. */
  scopes: Scope[];
  accountName: (code: string) => string;
  /** Khoản mục chi phí theo thứ tự cây, đến bậc đã chọn; 0 = không phân tích theo khoản mục. */
  expenseItems: { item: ExpenseItem; level: number; codes: Set<string> }[];
}

const hasValue = (catalog: Catalog, value: Amount) => catalog.scopes.some((scope) => value(scope) !== 0);

/** Số của khoản mục chi phí (gồm khoản mục con) trên một tài khoản. */
const itemExpense = (account: string, codes: Set<string>): Amount => ({ book, from, to }) =>
  Math.round(
    book.postings.reduce((total, p) => {
      if (p.date < from || p.date > to || !codes.has(p.expenseItem)) return total;
      return total + (p.debit.startsWith(account) ? p.amount : 0) - (p.credit.startsWith(account) ? p.amount : 0);
    }, 0),
  );

/** Dòng chi tiết theo tài khoản con có số; kèm khoản mục chi phí nếu có ghi. */
function children(catalog: Catalog, parent: string, valueOf: (account: string) => Amount, level: number, extra: Partial<Line> = {}): Line[] {
  const codes = new Set<string>();
  for (const p of catalog.scopes[0]?.book.postings ?? []) {
    for (const account of [p.debit, p.credit]) if (account.length > parent.length && account.startsWith(parent)) codes.add(account);
  }
  return [...codes].sort().flatMap((account): Line[] => {
    const value = valueOf(account);
    if (!hasValue(catalog, value)) return [];
    const items = catalog.expenseItems
      .map((e): Line => ({ id: `${account}-${e.item.code}`, name: e.item.name, level: level + e.level, value: itemExpense(account, e.codes) }))
      .filter((line) => hasValue(catalog, line.value!));
    return [{ id: account, name: catalog.accountName(account), account, level, value, ...extra }, ...items];
  });
}

function resultLines(catalog: Catalog): Line[] {
  const block = (id: string, code: string, name: string, account: string, value: Amount): Line => ({ id, code, name, account, level: 1, strong: true, value });
  const grossProfit = minus(netRevenue, cogs);
  const beforeTax = minus(totalRevenue, totalCost);
  const tax = expense('821');
  const afterTax = minus(beforeTax, tax);
  const ratio = (id: string, name: string, value: Amount): Line => ({ id, name, level: 2, value, percentOf: netRevenue });
  return [
    { id: 'A', code: 'A', name: 'CÁC KHOẢN DOANH THU (=I+II+III)', strong: true, value: totalRevenue },
    block('I', 'I', 'Doanh thu thuần bán hàng và cung cấp dịch vụ', '', netRevenue),
    { id: 'I.1', code: 'I.1', name: 'Doanh thu bán hàng và cung cấp dịch vụ', account: '511', level: 2, strong: true, value: salesRevenue },
    ...children(catalog, '511', turnover, 3),
    { id: 'I.2', code: 'I.2', name: 'Các khoản giảm trừ doanh thu', account: '521', level: 2, strong: true, value: deductions },
    ...children(catalog, '521', expense, 3),
    block('II', 'II', 'Doanh thu hoạt động tài chính', '515', financeIncome),
    block('III', 'III', 'Thu nhập khác', '711', otherIncome),
    { id: 'B', code: 'B', name: 'CÁC KHOẢN CHI PHÍ (=IV+V+VI+VII+VIII)', strong: true, value: totalCost },
    block('IV', 'IV', 'Giá vốn hàng bán', '632', cogs),
    block('V', 'V', 'Chi phí bán hàng', '641', selling),
    ...children(catalog, '641', expense, 2),
    block('VI', 'VI', 'Chi phí quản lý doanh nghiệp', '642', admin),
    ...children(catalog, '642', expense, 2),
    block('VII', 'VII', 'Chi phí tài chính', '635', financeCost),
    block('VIII', 'VIII', 'Chi phí khác', '811', otherCost),
    { id: 'C', code: 'C', name: 'LỢI NHUẬN', strong: true },
    { id: 'C1', name: 'Lợi nhuận gộp về bán hàng và cung cấp dịch vụ', level: 2, value: grossProfit },
    { id: 'C2', name: 'Lợi nhuận trước thuế (= A-B)', level: 2, value: beforeTax },
    { id: 'C3', name: 'Thuế thu nhập doanh nghiệp', level: 2, value: tax },
    { id: 'C4', name: 'Lợi nhuận sau thuế TNDN', level: 2, strong: true, value: afterTax },
    { id: 'D', code: 'D', name: 'CHỈ SỐ ĐÁNH GIÁ', strong: true },
    ratio('D1', 'Tổng chi phí/Doanh thu thuần (%)', totalCost),
    ratio('D2', 'Giá vốn bán hàng/Doanh thu thuần (%)', cogs),
    ratio('D3', 'Chi phí bán hàng/Doanh thu thuần (%)', selling),
    ratio('D4', 'Chi phí quản lý doanh nghiệp/Doanh thu thuần (%)', admin),
    // [GIẢ ĐỊNH] Hai dòng cuối bị khuất trong ảnh; tên đặt theo số hiện trên ảnh.
    ratio('D5', 'Lợi nhuận gộp/Doanh thu thuần (%)', grossProfit),
    ratio('D6', 'Lợi nhuận sau thuế/Doanh thu thuần (%)', afterTax),
  ];
}

function revenueLines(catalog: Catalog, totalLabel: string): Line[] {
  const block = (code: string, name: string, account: string, value: Amount): Line => ({ id: code, code, name, account, strong: true, value });
  return [
    block('1', 'Doanh thu bán hàng và cung cấp dịch vụ', '511', salesRevenue),
    ...children(catalog, '511', turnover, 1),
    block('2', 'Các khoản giảm trừ doanh thu', '521', deductions),
    ...children(catalog, '521', expense, 1),
    block('3', 'Doanh thu thuần bán hàng và cung cấp dịch vụ: (3) = (1)-(2)', '', netRevenue),
    block('4', 'Doanh thu hoạt động tài chính', '515', financeIncome),
    block('5', 'Thu nhập khác', '711', otherIncome),
    block('6', totalLabel, '', totalRevenue),
  ];
}

function costLines(catalog: Catalog): Line[] {
  const block = (code: string, name: string, account: string, value: Amount): Line => ({ id: code, code, name, account, strong: true, value });
  // Tài khoản con đánh số liên tục qua cả hai nhóm 641, 642. (MISA lặp số 5, ở đây không lặp.)
  let number = 0;
  const numbered = (parent: string) =>
    children(catalog, parent, expense, 1, { strong: true }).map((line) => (line.account ? { ...line, code: `${INDENT}${++number}` } : line));
  return [
    block('I', 'Giá vốn hàng bán', '632', cogs),
    block('II', 'Chi phí bán hàng', '641', selling),
    ...numbered('641'),
    block('III', 'Chi phí quản lý doanh nghiệp', '642', admin),
    ...numbered('642'),
    block('IV', 'Chi phí tài chính', '635', financeCost),
    block('V', 'Chi phí khác', '811', otherCost),
    { id: 'total', name: 'Tổng cộng chi phí', strong: true, value: totalCost },
  ];
}

type Shape = 'result' | 'revenue' | 'cost';

const linesOf = (shape: Shape, catalog: Catalog, byUnit: boolean) =>
  shape === 'result'
    ? resultLines(catalog)
    : shape === 'cost'
      ? costLines(catalog)
      : revenueLines(catalog, byUnit ? 'Tổng doanh thu: (6) = (3)+(4)+(5)' : 'Tổng cộng: (6) = (3) + (4) + (5)');

const valueIn = (line: Line, scope: Scope) =>
  !line.value ? null : line.percentOf ? percent(line.value(scope), line.percentOf(scope)) : line.value(scope);

async function catalogOf(scopes: Scope[], expenseLevel: number): Promise<Catalog> {
  const [accounts, items] = await Promise.all([accountsDb.list(), expenseLevel ? expenseItemsDb.list() : []]);
  const names = new Map(accounts.map((a) => [a.code, a.name]));
  const subtree = (item: ExpenseItem): string[] => [item.code, ...items.filter((x) => x.parentId === item.id).flatMap(subtree)];
  const ordered = (parentId: string | null, level: number): Catalog['expenseItems'] =>
    level > expenseLevel
      ? []
      : items
          .filter((x) => x.parentId === parentId)
          .sort((a, b) => a.code.localeCompare(b.code))
          .flatMap((item) => [{ item, level, codes: new Set(subtree(item)) }, ...ordered(item.id, level + 1)]);
  return { scopes, accountName: (code) => names.get(code) ?? code, expenseItems: ordered(null, 1) };
}

const baseCells = (line: Line) => ({
  code: line.code ? `${'  '.repeat(line.level ?? 0)}${line.code}` : '',
  name: `${INDENT.repeat(line.level ?? 0)}${line.name}`,
});

const baseColumns = (shape: Shape): ReportColumn[] => [
  col('code', shape === 'cost' ? 'Mã số' : 'STT', { width: 80 }),
  col('name', 'CHỈ TIÊU', { width: 380 }),
];

const amount = (key: string, title: string, extra: Partial<ReportColumn> = {}) => money(key, title, { sum: false, ...extra });

/* ---------- Theo thời gian ---------- */

interface Period {
  from: ISODate;
  to: ISODate;
  label: string;
}

const quarterOf = (date: dayjs.Dayjs) => Math.floor(date.month() / 3) + 1;

function periodsOf({ from, to, timeStep }: ReportParams): Period[] {
  const months = timeStep === 'month' ? 1 : timeStep === 'quarter' ? 3 : 12;
  const periods: Period[] = [];
  for (let start = dayjs(from); !start.isAfter(dayjs(to)); start = start.add(months, 'month')) {
    const label = timeStep === 'month' ? `T${start.format('MM/YYYY')}` : timeStep === 'quarter' ? `Quý ${quarterOf(start)}/${start.year()}` : `Năm ${start.year()}`;
    periods.push({ from: start.format(ISO_DATE), to: start.add(months, 'month').subtract(1, 'day').format(ISO_DATE), label });
  }
  return periods;
}

function timeSubtitle({ from, to, timeStep }: ReportParams) {
  const text = (date: dayjs.Dayjs) =>
    timeStep === 'month' ? `tháng ${date.format('MM/YYYY')}` : timeStep === 'quarter' ? `quý ${quarterOf(date)}/${date.year()}` : `năm ${date.year()}`;
  return `Từ ${text(dayjs(from))} đến ${text(dayjs(to))}; Đơn vị tiền tệ: đồng`;
}

async function byTime(shape: Shape, params: ReportParams): Promise<ReportResult> {
  const book = await generalLedger();
  const periods = periodsOf(params);
  const scopes = periods.map((p): Scope => ({ book, from: p.from, to: p.to }));
  const total: Scope = { book, from: params.from, to: params.to };
  const catalog = await catalogOf([total, ...scopes], shape === 'revenue' ? 0 : params.expenseLevel);
  const rows = linesOf(shape, catalog, false).map((line): ReportRow => ({
    id: line.id,
    strong: line.strong,
    cells: {
      ...baseCells(line),
      total: valueIn(line, total),
      ...Object.fromEntries(scopes.map((scope, i) => [`p${i}`, valueIn(line, scope)])),
    },
  }));
  return {
    kind: 'table',
    subtitle: timeSubtitle(params),
    columns: [...baseColumns(shape), amount('total', 'Tổng cộng', { width: 140 }), ...periods.map((p, i) => amount(`p${i}`, p.label, { width: 125 }))],
    groups: [{ id: 'all', rows }],
  };
}

/* ---------- Theo đơn vị ---------- */

async function byUnit(shape: Shape, params: ReportParams): Promise<ReportResult> {
  const [book, departments] = await Promise.all([generalLedger(), departmentsDb.list()]);
  const subtree = (d: Department): string[] => [d.code.toUpperCase(), ...departments.filter((x) => x.parentId === d.id).flatMap(subtree)];
  const roots = new Set(departments.filter((d) => !d.parentId).map((d) => d.id));
  const picked = departments.filter((d) => params.departmentCodes.includes(d.code));
  // Không tích đơn vị nào thì lấy các đơn vị bậc 2 (ngay dưới công ty).
  const shown = picked.length ? picked : departments.filter((d) => d.parentId && roots.has(d.parentId));
  const covered = new Set(shown.flatMap(subtree));
  const scope = (ledger: Ledger): Scope => ({ book: ledger, from: params.from, to: params.to });
  const only = (keep: (unit: string) => boolean) => scope(new Ledger([], book.postings.filter((p) => keep(p.unit))));

  const total = picked.length ? only((unit) => covered.has(unit)) : scope(book);
  const units = shown.map((d) => {
    const codes = new Set(subtree(d));
    const duplicated = shown.some((x) => x.id !== d.id && x.name === d.name);
    return { title: duplicated ? `${d.name} (${d.code})` : d.name, scope: only((unit) => codes.has(unit)) };
  });
  // [GIẢ ĐỊNH] Phần không ghi đơn vị (bán, mua hàng) gom một cột để các cột cộng lại bằng tổng.
  if (!picked.length) {
    const rest = only((unit) => !covered.has(unit));
    const profitAccount = /^[5-8]/;
    if (rest.book.postings.some((p) => p.date >= params.from && p.date <= params.to && (profitAccount.test(p.debit) || profitAccount.test(p.credit)))) {
      units.push({ title: 'Chưa gắn đơn vị', scope: rest });
    }
  }

  const catalog = await catalogOf([total, ...units.map((u) => u.scope)], shape === 'revenue' ? 0 : params.expenseLevel);
  const withRatio = shape !== 'result' && params.showRatio;
  const rows = linesOf(shape, catalog, true).map((line): ReportRow => {
    const all = valueIn(line, total);
    return {
      id: line.id,
      strong: line.strong,
      cells: {
        ...baseCells(line),
        account: line.account ?? '',
        total: all,
        ...Object.fromEntries(
          units.flatMap((u, i) => {
            const value = valueIn(line, u.scope);
            if (!withRatio) return [[`u${i}`, value]];
            // Doanh thu: tỷ trọng của đơn vị trong dòng. Chi phí: tỷ trọng của dòng trong tổng chi phí của đơn vị.
            const whole = shape === 'cost' ? totalCost(u.scope) : (all ?? 0);
            return [
              [`u${i}`, value],
              [`r${i}`, percent(value ?? 0, whole, 2) ?? 0],
            ];
          }),
        ),
      },
    };
  });

  const detail =
    shape === 'cost'
      ? `Phân tích theo: Theo tài khoản chi phí và KMCP; Bậc khoản mục chi phí: ${params.expenseLevel}; `
      : shape === 'result'
        ? `Bậc KMCP: ${params.expenseLevel}; `
        : '';
  const [code, name] = baseColumns(shape);
  return {
    kind: 'table',
    subtitle: `Đơn vị tính: Đồng; ${detail}Từ ngày ${fmtDate(params.from)} đến ngày ${fmtDate(params.to)}`,
    columns: [
      code!,
      name!,
      col('account', 'Tài khoản', { width: 80 }),
      amount('total', 'Tổng cộng', { width: 140 }),
      ...units.flatMap((u, i) =>
        withRatio
          ? [amount(`u${i}`, 'Giá trị', { group: u.title, width: 120 }), amount(`r${i}`, 'Tỷ trọng (%)', { group: u.title, width: 90, decimals: 2 })]
          : [amount(`u${i}`, u.title, { width: 125 })],
      ),
    ],
    groups: [{ id: 'all', rows }],
  };
}

/* ---------- Số lượng bán, doanh số ---------- */

/*
 * [TỪ ẢNH] Số lượng đã trừ hàng trả lại, doanh số thì chưa; doanh thu thuần trừ cả hai (mặt hàng trả hết có số lượng 0,
 * doanh thu thuần 0 mà vẫn còn doanh số). [GIẢ ĐỊNH] Doanh thu thuần trừ thêm chiết khấu.
 */
const netQuantity = (lines: SaleLine[]) => sum(lines, (l) => signed(l, l.quantity));
const soldAmount = (lines: SaleLine[]) => sum(lines, (l) => (l.isReturn ? 0 : l.amount));

const byCustomer = (ctx: ReportContext, lines: SaleLine[]) =>
  [...groupBy(lines, (l) => l.customerId)]
    .map(([id, list]) => ({
      id,
      name: ctx.customers.get(id)?.name ?? '',
      items: [...groupBy(list, (l) => `${l.itemId}|${l.unit}`).values()].sort((a, b) => a[0]!.itemCode.localeCompare(b[0]!.itemCode)),
      lines: list,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'vi'));

const itemCells = (line: SaleLine) => ({ code: line.itemCode, itemName: line.itemName, unit: line.unit });
const ITEM_COLUMNS: ReportColumn[] = [col('code', 'Mã hàng', { width: 130 }), col('itemName', 'Tên hàng', { width: 260, long: true }), col('unit', 'ĐVT', { width: 60 })];

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

async function salesByYear(params: ReportParams): Promise<ReportResult> {
  const year = params.to.slice(0, 4);
  const ctx = await loadSales({ ...params, from: `${year}-01-01`, to: `${year}-12-31` });
  const lines = ctx.lines.filter((l) => l.postingDate.startsWith(year) && ctx.passes(l));
  const monthOf = (l: SaleLine) => Number(l.postingDate.slice(5, 7));

  const groups = byCustomer(ctx, lines).map((customer) => ({
    id: customer.id,
    parent: { id: customer.id, title: `Tên khách hàng : ${customer.name} (${customer.items.length})` },
    rows: customer.items.map((list): ReportRow => {
      const first = list[0]!;
      const months = MONTHS.map((m) => list.filter((l) => monthOf(l) === m));
      return {
        id: `${customer.id}|${first.itemId}|${first.unit}`,
        cells: {
          ...itemCells(first),
          ...Object.fromEntries(
            MONTHS.flatMap((m, i) => [
              [`q${m}`, netQuantity(months[i]!)],
              [`s${m}`, soldAmount(months[i]!)],
              [`n${m}`, sum(months[i]!, netOf)],
            ]),
          ),
          qt: netQuantity(list),
          st: soldAmount(list),
          nt: sum(list, netOf),
        },
      };
    }),
  }));

  const quantity = (key: string, title: string) => qty(key, title, { group: 'Số lượng', decimals: 2, width: 90 });
  const amounts = (key: string, group: string): ReportColumn[] => [
    ...MONTHS.map((m) => money(`${key}${m}`, `Tháng ${m}`, { group, width: 115 })),
    money(`${key}t`, 'Tổng cộng', { group, width: 130 }),
  ];
  return {
    kind: 'table',
    subtitle: `Năm: ${year}`,
    columns: [
      ...ITEM_COLUMNS,
      ...MONTHS.map((m) => quantity(`q${m}`, `Tháng ${m}`)),
      quantity('qt', 'Tổng cộng'),
      ...amounts('s', 'Doanh số'),
      ...amounts('n', 'Doanh thu thuần'),
    ],
    groups,
  };
}

/** Lùi một ngày đi n năm; ngày cuối tháng vẫn là ngày cuối tháng. */
function yearsBack(date: ISODate, n: number): ISODate {
  const day = dayjs(date);
  const moved = day.subtract(n, 'year');
  return (day.isSame(day.endOf('month'), 'day') ? moved.endOf('month') : moved).format(ISO_DATE);
}

async function salesCompare(params: ReportParams): Promise<ReportResult> {
  const ctx = await loadSales(params);
  const lastYear = Number(params.to.slice(0, 4));
  const spans = Array.from({ length: Math.max(1, params.compareYears) + 1 }, (_, i) => ({
    year: lastYear - i,
    from: yearsBack(params.from, i),
    to: yearsBack(params.to, i),
  }));
  const within = (l: SaleLine, span: { from: ISODate; to: ISODate }) => l.postingDate >= span.from && l.postingDate <= span.to;
  const lines = ctx.lines.filter((l) => ctx.passes(l) && spans.some((span) => within(l, span)));

  const measures = (list: SaleLine[]) =>
    Object.fromEntries(
      spans.flatMap((span, i) => {
        const inside = list.filter((l) => within(l, span));
        return [
          [`q${i}`, netQuantity(inside)],
          [`s${i}`, soldAmount(inside)],
          [`n${i}`, sum(inside, netOf)],
        ];
      }),
    );

  const rows = byCustomer(ctx, lines).flatMap((customer): ReportRow[] => [
    { id: `${customer.id}-head`, banner: `Tên khách hàng: ${customer.name}`, cells: {} },
    ...customer.items.map((list): ReportRow => ({
      id: `${customer.id}|${list[0]!.itemId}|${list[0]!.unit}`,
      cells: { ...itemCells(list[0]!), ...measures(list) },
    })),
    { id: `${customer.id}-sum`, label: `Cộng nhóm: ${customer.name}`, labelSpan: 3, strong: true, cells: measures(customer.lines) },
  ]);
  if (rows.length) rows.push({ id: 'total', label: 'Tổng cộng', labelSpan: 3, strong: true, cells: measures(lines) });

  const years = (key: string, group: string, extra: Partial<ReportColumn>): ReportColumn[] =>
    spans.map((span, i) => ({ key: `${key}${i}`, title: `Năm ${span.year}`, group, width: 110, blankZero: true, ...extra }));
  const short = (date: ISODate) => dayjs(date).format('DD/MM');
  const sheet: PaperSheet = {
    id: 'compare',
    title: 'Báo cáo so sánh số lượng bán, doanh số theo kỳ',
    subtitle: `Từ ngày ${short(params.from)} đến ngày ${short(params.to)}`,
    tables: [
      {
        columns: [...ITEM_COLUMNS, ...years('q', 'Số lượng', { type: 'quantity', decimals: 2, width: 90 }), ...years('s', 'Doanh số', { type: 'number' }), ...years('n', 'Doanh thu thuần', { type: 'number' })],
        rows,
      },
    ],
    signs: [],
  };
  return { kind: 'paper', sheets: rows.length ? [sheet] : [] };
}

/* ---------- Doanh thu theo sản phẩm, nhóm sản phẩm ---------- */

/**
 * Theo ảnh MISA 14/12/2026: mỗi nhóm vật tư hàng hóa một dòng tổng (STT I, II…, mã nhóm, tên nhóm), dưới là từng mặt hàng;
 * mỗi kỳ hai cột Số lượng, Số tiền. `[GIẢ ĐỊNH]` Số tiền là doanh thu chưa thuế sau chiết khấu, đã trừ hàng trả lại;
 * mặt hàng thuộc nhiều nhóm được xếp vào nhóm đang chọn, nếu không chọn nhóm thì vào nhóm đầu tiên của mặt hàng.
 */
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'];

async function revenueByItem(params: ReportParams): Promise<ReportResult> {
  const [ctx, categories] = await Promise.all([loadSales(params), itemCategoriesDb.list()]);
  const periods = periodsOf(params);
  const sameYear = params.from.slice(0, 4) === params.to.slice(0, 4);
  const label = (period: Period) => {
    const start = dayjs(period.from);
    if (params.timeStep === 'year') return `Năm ${start.year()}`;
    const suffix = sameYear ? '' : `/${start.year()}`;
    return params.timeStep === 'quarter' ? `Quý ${quarterOf(start)}${suffix}` : `Tháng ${start.month() + 1}${suffix}`;
  };
  const lines = ctx.lines.filter((l) => l.postingDate >= params.from && l.postingDate <= params.to && ctx.passes(l));

  const byCategory = new Map(categories.map((c) => [c.code, c]));
  const chosen = params.categoryCode;
  const inChosen = chosen ? codesInGroup(categories, chosen) : null;
  const groupOf = (line: SaleLine): { code: string; name: string } => {
    const codes = ctx.items.get(line.itemId)?.categoryCodes ?? [];
    const code = (inChosen && codes.find((c) => inChosen.has(c))) || codes[0];
    const category = code ? byCategory.get(code) : undefined;
    return category ? { code: category.code, name: category.name } : { code: '', name: 'Chưa phân nhóm' };
  };
  const measures = (list: SaleLine[]) => ({
    qt: netQuantity(list),
    st: sum(list, netOf),
    ...Object.fromEntries(
      periods.flatMap((p, i) => {
        const inside = list.filter((l) => l.postingDate >= p.from && l.postingDate <= p.to);
        return [
          [`q${i}`, netQuantity(inside)],
          [`s${i}`, sum(inside, netOf)],
        ];
      }),
    ),
  });

  const grouped = groupBy(lines, (l) => groupOf(l).code);
  const rows: ReportRow[] = [...grouped]
    .map(([code, list]) => ({ code, name: groupOf(list[0]!).name, list }))
    .sort((a, b) => a.code.localeCompare(b.code))
    .flatMap((group, index): ReportRow[] => [
      { id: `g-${group.code}`, strong: true, cells: { stt: ROMAN[index] ?? String(index + 1), code: group.code, itemName: group.name, unit: '', ...measures(group.list) } },
      ...[...groupBy(group.list, (l) => `${l.itemId}|${l.unit}`).values()]
        .sort((a, b) => a[0]!.itemCode.localeCompare(b[0]!.itemCode))
        .map((list): ReportRow => ({ id: `i-${group.code}-${list[0]!.itemId}-${list[0]!.unit}`, cells: { stt: '', ...itemCells(list[0]!), ...measures(list) } })),
    ]);

  const quantity = (key: string, group: string) => qty(key, 'Số lượng', { group, decimals: 2, width: 95, sum: false });
  const amountCol = (key: string, group: string) => money(key, 'Số tiền', { group, width: 125, sum: false });
  const start = dayjs(params.from);
  const end = dayjs(params.to);
  const stepText = params.timeStep === 'year' ? (d: dayjs.Dayjs) => `Năm: ${d.year()}` : params.timeStep === 'quarter' ? (d: dayjs.Dayjs) => `Quý: Quý ${quarterOf(d)}; Năm: ${d.year()}` : (d: dayjs.Dayjs) => `Tháng: Tháng ${d.month() + 1}; Năm: ${d.year()}`;
  const stepLabel = params.timeStep === 'year' ? ['Từ năm', 'Đến năm'] : params.timeStep === 'quarter' ? ['Từ quý', 'Đến quý'] : ['Từ tháng', 'Đến tháng'];
  const categoryName = chosen ? (byCategory.get(chosen)?.name ?? chosen) : '';
  return {
    kind: 'table',
    subtitle: `${stepLabel[0]}: ${stepText(start).replace(/^(Tháng|Quý|Năm): /, '')}; ${stepLabel[1]}: ${stepText(end).replace(/^(Tháng|Quý|Năm): /, '')}; Đơn vị tính: Đơn vị tính chính${categoryName ? `; Nhóm vật tư hàng hóa: ${categoryName}` : ''}`,
    columns: [
      col('stt', 'STT', { width: 55 }),
      col('code', 'Mã hàng', { width: 140 }),
      col('itemName', 'Tên hàng', { width: 260, long: true }),
      col('unit', 'ĐVT', { width: 65 }),
      quantity('qt', 'Tổng cộng'),
      amountCol('st', 'Tổng cộng'),
      ...periods.flatMap((p, i) => [quantity(`q${i}`, label(p)), amountCol(`s${i}`, label(p))]),
    ],
    groups: [{ id: 'all', rows }],
  };
}

const REPORTS: Record<AnalysisReportId, (params: ReportParams) => Promise<ReportResult>> = {
  resultByTime: (p) => byTime('result', p),
  revenueByTime: (p) => byTime('revenue', p),
  costByTime: (p) => byTime('cost', p),
  resultByUnit: (p) => byUnit('result', p),
  revenueByUnit: (p) => byUnit('revenue', p),
  costByUnit: (p) => byUnit('cost', p),
  salesByYear,
  salesCompare,
  revenueByItem,
};

export const analysisReportsDb = {
  async run(id: AnalysisReportId, params: ReportParams): Promise<ReportResult> {
    await delay();
    return REPORTS[id](params);
  },
};
