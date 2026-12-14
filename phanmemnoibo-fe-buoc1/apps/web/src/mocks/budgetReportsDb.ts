/**
 * Báo cáo → Ngân sách, theo ảnh MISA ngày 11/12/2026.
 *
 * Số "Thực tế" lấy từ sổ cái, cùng cách tính với B02-DN. Phần mềm chưa có chức năng lập dự toán nên "Dự toán" bằng 0
 * (MISA của đơn vị cũng chưa nhập), vì vậy cột tỷ lệ phần trăm để trống.
 *
 * [GIẢ ĐỊNH] Bút toán không ghi đơn vị (bán, mua hàng) thuộc đơn vị cấp công ty.
 */
import type { BudgetReportId, Department, ExpenseItem, ReportColumn, ReportParams, ReportResult, ReportRow } from '@foodland/shared';
import { periodLabel } from '@/shared/lib/period';
import { accountsDb } from './accountsDb';
import { delay } from './delay';
import { departmentsDb } from './departmentsDb';
import { expenseItemsDb } from './expenseItemsDb';
import { generalLedger, Ledger, type Posting } from './generalLedger';
import { col, money } from './reportColumns';

const INDENT = '    ';
const COST_ACCOUNTS = ['632', '641', '642', '635', '811'];
const NO_ITEM = '<Không có KMCP>';
const NO_BUDGET = 'Phần mềm chưa có chức năng lập dự toán nên cột "Dự toán" bằng 0.';

/** Số của một cột (một đơn vị hoặc tổng cộng) trong kỳ. */
type Amount = (book: Ledger) => number;

interface Line {
  id: string;
  code?: string;
  name: string;
  level?: number;
  strong?: boolean;
  /** Không có thì là dòng tiêu đề, để trống số. */
  value?: Amount;
  /** Dòng tỷ lệ: `value` chia cho số này, ra %. */
  percentOf?: Amount;
}

interface Catalog {
  /** Các cột của báo cáo; cột đầu là tổng cộng. */
  books: Ledger[];
  accountName: (code: string) => string;
  items: ExpenseItem[];
  turnover: (account: string) => Amount;
  /** Chi phí, giảm trừ doanh thu: bên Nợ trừ phần ghi giảm bên Có. */
  expense: (account: string) => Amount;
  /** Chi phí đã gắn khoản mục này. */
  itemCost: (code: string) => Amount;
}

const add = (...parts: Amount[]): Amount => (book) => parts.reduce((total, part) => total + part(book), 0);
const minus = (a: Amount, b: Amount): Amount => (book) => a(book) - b(book);
const hasData = (catalog: Catalog, value: Amount) => catalog.books.some((book) => value(book) !== 0);

const netRevenueOf = (c: Catalog) => minus(c.turnover('511'), c.expense('521'));
const totalRevenueOf = (c: Catalog) => add(netRevenueOf(c), c.turnover('515'), c.turnover('711'));
const totalCostOf = (c: Catalog) => add(...COST_ACCOUNTS.map(c.expense));

/** Dòng chi tiết theo tài khoản con có số. */
function accountLines(catalog: Catalog, parent: string, valueOf: (account: string) => Amount, level: number): Line[] {
  const codes = new Set<string>();
  for (const p of catalog.books[0]!.postings) {
    for (const account of [p.debit, p.credit]) if (account.length > parent.length && account.startsWith(parent)) codes.add(account);
  }
  return [...codes]
    .sort()
    .map((account): Line => ({ id: account, name: catalog.accountName(account), level, value: valueOf(account) }))
    .filter((line) => hasData(catalog, line.value!));
}

function revenueLines(catalog: Catalog, level: number): Line[] {
  const financeIncome = catalog.turnover('515');
  const otherIncome = catalog.turnover('711');
  const optional = (id: string, name: string, value: Amount): Line[] => (hasData(catalog, value) ? [{ id, name, level, value }] : []);
  return [
    { id: '511', name: 'Doanh thu bán hàng và cung cấp dịch vụ', level, strong: true, value: catalog.turnover('511') },
    ...accountLines(catalog, '511', catalog.turnover, level + 1),
    { id: '521', name: 'Các khoản giảm trừ doanh thu', level, strong: true, value: catalog.expense('521') },
    ...accountLines(catalog, '521', catalog.expense, level + 1),
    { id: 'net', name: 'Doanh thu thuần bán hàng và cung cấp dịch vụ', level, strong: true, value: netRevenueOf(catalog) },
    ...optional('515', 'Doanh thu hoạt động tài chính', financeIncome),
    ...optional('711', 'Thu nhập khác', otherIncome),
  ];
}

/** Từng khoản mục chi phí có số, phần còn lại vào "<Không có KMCP>". */
function costLines(catalog: Catalog, level: number): Line[] {
  const items = [...catalog.items]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((item): Line => ({ id: `item-${item.code}`, code: item.code, name: item.name, level, value: catalog.itemCost(item.code) }))
    .filter((line) => hasData(catalog, line.value!));
  const rest = minus(totalCostOf(catalog), add(...items.map((line) => line.value!)));
  return [...items, ...(!items.length || hasData(catalog, rest) ? [{ id: 'no-item', name: NO_ITEM, level, value: rest }] : [])];
}

function budgetLines(catalog: Catalog, byUnit: boolean): Line[] {
  const totalRevenue = totalRevenueOf(catalog);
  const totalCost = totalCostOf(catalog);
  const netRevenue = netRevenueOf(catalog);
  const beforeTax = minus(totalRevenue, totalCost);
  const tax = catalog.expense('821');
  const afterTax = minus(beforeTax, tax);
  return [
    { id: 'revenue', name: 'DOANH THU', strong: true, value: totalRevenue },
    ...revenueLines(catalog, 1),
    { id: 'cost', name: 'CHI PHÍ', strong: true, value: totalCost },
    ...costLines(catalog, 1),
    { id: 'profit', name: 'LỢI NHUẬN', strong: true },
    { id: 'before', name: 'Lợi nhuận trước thuế', level: 1, value: beforeTax },
    // [TỪ ẢNH] Bản theo đơn vị không hiện dòng thuế khi bằng 0, bản theo thời gian vẫn hiện.
    ...(!byUnit || hasData(catalog, tax) ? [{ id: 'tax', name: 'Thuế TNDN', level: 1, value: tax }] : []),
    { id: 'after', name: 'Lợi nhuận sau thuế', level: 1, value: afterTax },
    { id: 'r1', name: 'LN trước thuế/Doanh thu thuần (%)', level: 1, value: beforeTax, percentOf: netRevenue },
    { id: 'r2', name: 'LN sau thuế/Doanh thu thuần (%)', level: 1, value: afterTax, percentOf: netRevenue },
  ];
}

type Shape = 'revenue' | 'cost' | 'budget';

function linesOf(shape: Shape, catalog: Catalog, byUnit: boolean): Line[] {
  if (shape === 'budget') return budgetLines(catalog, byUnit);
  const total: Line = { id: 'total', name: 'Cộng', strong: true, value: shape === 'revenue' ? totalRevenueOf(catalog) : totalCostOf(catalog) };
  return [...(shape === 'revenue' ? revenueLines(catalog, 0) : costLines(catalog, 0)), total];
}

/** Không có doanh thu để so: 0 nếu không có lãi lỗ, ngược lại để trống. */
const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : part ? null : 0);

/** Bốn ô Dự toán, Thực tế, Chênh lệch, % của một dòng. `zeroRatio`: cột đơn vị ghi 0 ở dòng tỷ lệ như MISA. */
function cellsOf(line: Line, book: Ledger, prefix: string, zeroRatio: boolean): ReportRow['cells'] {
  const key = (name: string) => `${prefix}${name}`;
  let plan: number | null = null;
  let actual: number | null = null;
  let difference: number | null = null;
  if (line.percentOf) {
    actual = percent(line.value!(book), line.percentOf(book));
    if (zeroRatio) {
      plan = 0;
      difference = 0;
    }
  } else if (line.value) {
    plan = 0;
    actual = line.value(book);
    difference = actual;
  }
  return { [key('plan')]: plan, [key('actual')]: actual, [key('diff')]: difference, [key('pct')]: null };
}

function amountColumns(shape: Shape, prefix: string, group?: string): ReportColumn[] {
  const column = (name: string, title: string, width: number) => money(`${prefix}${name}`, title, { group, width, sum: false, parens: true });
  return [
    column('plan', 'Dự toán', 110),
    column('actual', 'Thực tế', 120),
    column('diff', 'Chênh lệch', 120),
    column('pct', shape === 'cost' ? 'Tỷ lệ chi thực tế (%)' : 'Thực tế so với dự toán (%)', 120),
  ];
}

function nameColumns(shape: Shape, byUnit: boolean): ReportColumn[] {
  if (shape === 'cost') return [col('code', 'Mã khoản mục chi phí', { width: 130 }), col('name', 'Tên khoản mục chi phí', { width: 280, long: true })];
  return [col('name', byUnit && shape === 'revenue' ? 'Chỉ tiêu' : 'Tên chỉ tiêu', { width: 320, long: true })];
}

async function run(shape: Shape, byUnit: boolean, params: ReportParams): Promise<ReportResult> {
  const [ledger, departments, accounts, items] = await Promise.all([generalLedger(), departmentsDb.list(), accountsDb.list(), expenseItemsDb.list()]);
  const root = departments.find((d) => !d.parentId)!;
  const selected = departments.find((d) => d.code === params.departmentCodes[0]) ?? root;
  const known = new Set(departments.map((d) => d.code.toUpperCase()));
  const unitOf = (p: Posting) => (known.has(p.unit) ? p.unit : root.code.toUpperCase());
  const subtree = (d: Department): string[] => [d.code.toUpperCase(), ...departments.filter((x) => x.parentId === d.id).flatMap(subtree)];
  const { from, to } = params;
  const inPeriod = ledger.postings.filter((p) => p.date >= from && p.date <= to);
  const bookOf = (codes: string[]) => {
    const set = new Set(codes);
    return new Ledger([], inPeriod.filter((p) => set.has(unitOf(p))));
  };

  const units = byUnit
    ? [
        { code: selected.code, name: selected.name, book: bookOf([selected.code.toUpperCase()]) },
        ...departments
          .filter((d) => d.parentId === selected.id)
          .map((d) => ({ code: d.code, name: d.name, book: bookOf(subtree(d)) }))
          // Chỉ lấy đơn vị con có phát sinh doanh thu, chi phí.
          .filter((u) => u.book.postings.some((p) => /^[5-8]/.test(p.debit) || /^[5-8]/.test(p.credit))),
      ]
    : [];
  const columns = [
    { title: 'Tổng cộng', book: bookOf(subtree(selected)) },
    // Hai đơn vị trùng tên thì ghi thêm mã để tiêu đề không bị gộp.
    ...units.map((u) => ({ title: units.filter((x) => x.name === u.name).length > 1 ? `${u.name} (${u.code})` : u.name, book: u.book })),
  ];

  const accountNames = new Map(accounts.map((a) => [a.code, a.name]));
  const catalog: Catalog = {
    books: columns.map((c) => c.book),
    accountName: (code) => accountNames.get(code) ?? code,
    items,
    turnover: (account) => (book) => book.turnover([account], 'credit', from, to),
    expense: (account) => (book) => -book.profit(from, to, [account]),
    itemCost: (code) => (book) =>
      Math.round(
        book.postings.reduce((total, p) => {
          if (p.expenseItem !== code) return total;
          const side = (account: string) => (COST_ACCOUNTS.some((prefix) => account.startsWith(prefix)) ? p.amount : 0);
          return total + side(p.debit) - side(p.credit);
        }, 0),
      ),
  };

  const rows = linesOf(shape, catalog, byUnit).map((line): ReportRow => ({
    id: line.id,
    strong: line.strong,
    cells: {
      code: line.code ?? '',
      name: `${INDENT.repeat(line.level ?? 0)}${line.name}`,
      ...(byUnit
        ? Object.assign({}, ...columns.map((c, i) => cellsOf(line, c.book, `u${i}-`, i > 0)))
        : cellsOf(line, columns[0]!.book, '', false)),
    },
  }));

  return {
    kind: 'table',
    subtitle: `Đơn vị: ${selected.name}; Đơn vị tiền tệ: Đồng; ${periodLabel(from, to)}`,
    note: NO_BUDGET,
    columns: [
      ...nameColumns(shape, byUnit),
      ...(byUnit ? columns.flatMap((c, i) => amountColumns(shape, `u${i}-`, c.title)) : amountColumns(shape, '')),
    ],
    groups: [{ id: 'all', rows }],
  };
}

const REPORTS: Record<BudgetReportId, [Shape, boolean]> = {
  budgetRevenueByTime: ['revenue', false],
  budgetRevenueByUnit: ['revenue', true],
  budgetCostByTime: ['cost', false],
  budgetCostByUnit: ['cost', true],
  budgetByTime: ['budget', false],
  budgetByUnit: ['budget', true],
};

export const budgetReportsDb = {
  async run(id: BudgetReportId, params: ReportParams): Promise<ReportResult> {
    await delay();
    return run(...REPORTS[id], params);
  },
};
