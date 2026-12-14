/**
 * Mô phỏng backend của Báo cáo → Tổng hợp → Chi phí, lãi lỗ (ảnh MISA ngày 11/12/2026). Lấy cùng bút toán với sổ cái và
 * Báo cáo tài chính (`generalLedger`) nên số khớp nhau.
 *
 * Đơn vị, khoản mục, công trình, đơn hàng, hợp đồng, đối tượng THCP lấy từ ô tương ứng trên dòng chứng từ.
 * [GIẢ ĐỊNH] Dòng không ghi đơn vị (hoặc ghi mã không có trong danh mục) tính cho đơn vị cấp công ty.
 */
import type { CostReportId, Department, ExpenseItem, ID, ISODate, PaperSheet, ReportColumn, ReportGroup, ReportParams, ReportResult, ReportRow } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { delay } from './delay';
import { departmentsDb } from './departmentsDb';
import { expenseItemsDb } from './expenseItemsDb';
import { rangeText, UNIT, yearStart } from './financialReportsDb';
import type { Posting, Side } from './generalLedger';
import { inRange, load, merged, type Data } from './ledgerReportsDb';
import { col, date, groupBy, money, sum } from './reportColumns';
import { salesOrderStore } from './salesOrderStore';

/** Tài khoản chi phí: danh sách chọn của MISA bắt đầu từ 632. */
export const EXPENSE_ROOTS = ['632', '635', '641', '642', '811', '821'];
const INDENT = '    ';

type Cells = ReportRow['cells'];
const row = (id: string, cells: Cells, extra: Partial<ReportRow> = {}): ReportRow => ({ id, cells, ...extra });
const text = (key: string, title: string, width: number, extra: Partial<ReportColumn> = {}) => col(key, title, { width, ...extra });
const amount = (key: string, title: string, width: number, extra: Partial<ReportColumn> = {}) => money(key, title, { width, parens: true, ...extra });
const day = (key: string, title: string, width: number): ReportColumn => ({ ...date(key, title), width });
const table = (columns: ReportColumn[], rows: ReportRow[], title: string, subtitle: string): ReportResult => ({
  kind: 'table',
  title,
  subtitle,
  columns,
  groups: rows.length ? [{ id: 'all', rows }] : [],
});

const startsWithAny = (account: string, prefixes: string[]) => prefixes.some((p) => account.startsWith(p));

/** Một bút toán nhìn từ một tài khoản; `value` là phát sinh Nợ trừ phát sinh Có của tài khoản đó. */
interface Entry {
  e: Posting;
  account: string;
  counter: string;
  value: number;
}

function entriesOf(postings: Posting[], accounts: string[]): Entry[] {
  return postings.flatMap((e) =>
    (['debit', 'credit'] as Side[])
      .filter((side) => startsWithAny(e[side], accounts))
      .map((side) => ({ e, account: e[side], counter: e[side === 'debit' ? 'credit' : 'debit'], value: side === 'debit' ? e.amount : -e.amount })),
  );
}

const total = (entries: Entry[]) => Math.round(sum(entries, (x) => x.value));
/** Tài khoản chi phí được tích; không tích thì lấy tất cả tài khoản chi phí. */
const expenseAccounts = (params: ReportParams) => (params.accountCodes.length ? params.accountCodes : EXPENSE_ROOTS);

/* ---------- Đơn vị, khoản mục ---------- */

interface Tree<T> {
  roots: T[];
  childrenOf: (node: T) => T[];
  /** Mã của một nút và các nút con cháu. */
  subtree: (node: T) => string[];
}

function treeOf<T extends { id: ID; parentId: ID | null; code: string }>(list: T[]): Tree<T> {
  const childrenOf = (node: T) => list.filter((x) => x.parentId === node.id);
  const subtree = (node: T): string[] => [node.code.toUpperCase(), ...childrenOf(node).flatMap(subtree)];
  return { roots: list.filter((x) => !x.parentId), childrenOf, subtree };
}

/** Mã được tích gồm cả mã con; rỗng = không lọc. */
function pickedCodes<T extends { id: ID; parentId: ID | null; code: string }>(list: T[], codes: string[]): Set<string> | null {
  if (!codes.length) return null;
  const tree = treeOf(list);
  return new Set(list.filter((x) => codes.includes(x.code)).flatMap(tree.subtree));
}

interface Units {
  list: Department[];
  /** Đơn vị của một bút toán. */
  of: (p: Posting) => Department;
  /** Đơn vị được tích (gồm đơn vị con). */
  allows: (p: Posting) => boolean;
}

async function unitsOf(codes: string[]): Promise<Units> {
  const list = await departmentsDb.list();
  const byCode = new Map(list.map((d) => [d.code.toUpperCase(), d]));
  const root = list.find((d) => !d.parentId)!;
  const picked = pickedCodes(list, codes);
  const of = (p: Posting) => byCode.get(p.unit) ?? root;
  return { list, of, allows: (p) => !picked || picked.has(of(p).code.toUpperCase()) };
}

async function itemsOf(codes: string[]) {
  const list = await expenseItemsDb.list();
  const byCode = new Map(list.map((x) => [x.code.toUpperCase(), x]));
  const picked = pickedCodes(list, codes);
  return {
    list,
    name: (code: string) => byCode.get(code.toUpperCase())?.name ?? code,
    allows: (p: Posting) => !picked || picked.has(p.expenseItem.toUpperCase()),
  };
}

/**
 * Dòng theo cây (đơn vị, khoản mục): nút cha in đậm là tổng của nó và các nút con, phần ghi thẳng vào nút cha hiện
 * riêng ở dòng "(Chi phí trực tiếp)" như MISA. Chỉ hiện nút có số.
 */
function treeRows<T extends { id: ID; parentId: ID | null; code: string; name: string }>(
  list: T[],
  entries: Entry[],
  codeOf: (e: Posting) => string,
  valuesOf: (own: Entry[]) => Cells,
): ReportRow[] {
  const tree = treeOf(list);
  const own = groupBy(entries, (x) => codeOf(x.e).toUpperCase());
  const visit = (node: T, level: number): ReportRow[] => {
    const codes = tree.subtree(node);
    const all = codes.flatMap((code) => own.get(code) ?? []);
    if (!all.length) return [];
    const children = tree.childrenOf(node);
    const direct = own.get(node.code.toUpperCase()) ?? [];
    const line = (id: string, at: number, name: string, list: Entry[], strong: boolean) =>
      row(id, { code: INDENT.repeat(at) + node.code, name, ...valuesOf(list) }, { strong });
    if (!children.length) return [line(node.id, level, node.name, direct, false)];
    return [
      line(node.id, level, node.name, all, true),
      ...(direct.length ? [line(`${node.id}|own`, level + 1, `${node.name} (Chi phí trực tiếp)`, direct, false)] : []),
      ...children.flatMap((child) => visit(child, level + 1)),
    ];
  };
  return tree.roots.flatMap((node) => visit(node, 0));
}

/* ---------- Lãi lỗ theo đơn vị ---------- */

/** [GIẢ ĐỊNH] Doanh thu gồm cả TK 515, 711 và chi phí khác gồm TK 635, 811 để Lãi/Lỗ khớp lợi nhuận trước thuế của B02. */
const REVENUE = ['511', '515', '711'];
const DEDUCTION = ['521'];
const OTHER_COST = ['635', '811'];
const RESULT_ACCOUNTS = [...REVENUE, ...DEDUCTION, '632', '641', '642', ...OTHER_COST];

async function unitProfit(data: Data, params: ReportParams): Promise<ReportResult> {
  const units = await unitsOf(params.departmentCodes);
  const entries = entriesOf(data.entries.filter(inRange(params.from, params.to)).filter(units.allows), RESULT_ACCOUNTS);
  const rows = treeRows(units.list, entries, (e) => units.of(e).code, (own) => {
    const of = (accounts: string[]) => total(own.filter((x) => startsWithAny(x.account, accounts)));
    const revenue = -of(REVENUE);
    const deduction = of(DEDUCTION);
    const net = revenue - deduction;
    const cogs = of(['632']);
    const selling = of(['641']);
    const admin = of(['642']);
    const other = of(OTHER_COST);
    const profit = net - cogs - selling - admin - other;
    return { revenue, deduction, net, cogs, selling, admin, other, profit, ratio: net ? Math.round((profit / net) * 10_000) / 100 : null };
  });
  const money = (key: string, title: string, width = 105) => amount(key, title, width, { sum: false });
  return table(
    [
      text('code', 'Mã đơn vị', 90),
      text('name', 'Tên đơn vị', 195),
      money('revenue', 'Doanh thu'),
      money('deduction', 'Giảm trừ doanh thu', 90),
      money('net', 'Doanh thu thuần'),
      money('cogs', 'Giá vốn hàng bán'),
      money('selling', 'CP bán hàng', 95),
      money('admin', 'CP quản lý', 95),
      money('other', 'Chi phí khác', 90),
      money('profit', 'Lãi/Lỗ'),
      amount('ratio', 'Tỷ suất lợi nhuận/Doanh thu (%)', 120, { sum: false, decimals: 2 }),
    ],
    rows,
    'Báo cáo tổng hợp lãi lỗ theo đơn vị',
    rangeText(params.from, params.to),
  );
}

/** Các mục của báo cáo chi tiết. `sign` đổi "Nợ trừ Có" thành số dương của mục. */
const DETAIL_SECTIONS: { title: string; parts: { title?: string; accounts: string[]; sign: 1 | -1 }[] }[] = [
  {
    title: 'DOANH THU THUẦN',
    parts: [
      { title: 'Doanh thu bán hàng, dịch vụ', accounts: ['511'], sign: -1 },
      { title: 'Các khoản giảm trừ doanh thu', accounts: DEDUCTION, sign: 1 },
    ],
  },
  // [GIẢ ĐỊNH] Ảnh MISA chỉ thấy hai mục đầu, các mục dưới tự đặt tên.
  { title: 'DOANH THU TÀI CHÍNH, THU NHẬP KHÁC', parts: [{ accounts: ['515', '711'], sign: -1 }] },
  { title: 'GIÁ VỐN HÀNG BÁN', parts: [{ accounts: ['632'], sign: 1 }] },
  { title: 'CHI PHÍ BÁN HÀNG', parts: [{ accounts: ['641'], sign: 1 }] },
  { title: 'CHI PHÍ QUẢN LÝ DOANH NGHIỆP', parts: [{ accounts: ['642'], sign: 1 }] },
  { title: 'CHI PHÍ KHÁC', parts: [{ accounts: OTHER_COST, sign: 1 }] },
];

/** Một dòng cho mỗi chứng từ. */
const voucherKey = (e: Posting) => [e.date, e.source.type, e.source.docNo].join('|');

async function unitProfitDetail(data: Data, params: ReportParams): Promise<ReportResult> {
  const units = await unitsOf(params.departmentCodes);
  const period = data.entries.filter(inRange(params.from, params.to)).filter(units.allows);
  const byUnit = groupBy(entriesOf(period, RESULT_ACCOUNTS), (x) => units.of(x.e).id);
  const groups = units.list.flatMap((unit): ReportGroup[] => {
    const own = byUnit.get(unit.id);
    if (!own) return [];
    const heading = (id: string, description: string, value: number) => row(`${unit.id}|${id}`, { description, amount: value }, { strong: true });
    const rows: ReportRow[] = [];
    let profit = 0;
    DETAIL_SECTIONS.forEach((section, s) => {
      const parts = section.parts.map((part) => ({ part, list: own.filter((x) => startsWithAny(x.account, part.accounts)) }));
      if (parts.every((p) => !p.list.length)) return;
      // Doanh thu, thu nhập cộng vào lãi; chi phí trừ ra.
      const value = sum(parts, (p) => -total(p.list));
      profit += value;
      const shown = section.parts.length > 1 || section.parts[0]!.sign === -1 ? value : -value;
      rows.push(heading(`s${s}`, section.title, shown));
      parts.forEach(({ part, list }, p) => {
        if (!list.length) return;
        if (part.title) rows.push(heading(`s${s}p${p}`, part.title, part.sign * total(list)));
        for (const [key, lines] of groupBy(list, (x) => voucherKey(x.e))) {
          const { e } = lines[0]!;
          rows.push(
            row(
              `${unit.id}|s${s}p${p}|${key}`,
              { date: e.date, docDate: e.source.docDate, docNo: e.source.docNo, description: e.source.reason, amount: part.sign * total(lines) },
              { doc: e.source.doc },
            ),
          );
        }
      });
    });
    rows.push(heading('profit', 'LÃI (LỖ)', Math.round(profit)));
    return [{ id: unit.id, title: `Tên đơn vị : ${unit.name}`, rows }];
  });
  return {
    kind: 'table',
    title: 'Báo cáo chi tiết lãi lỗ theo đơn vị',
    subtitle: rangeText(params.from, params.to),
    columns: [day('date', 'Ngày hạch toán', 95), day('docDate', 'Ngày chứng từ', 95), text('docNo', 'Số chứng từ', 100, { link: true }), text('description', 'Diễn giải', 340), amount('amount', 'Số tiền', 160, { sum: false })],
    groups,
  };
}

/* ---------- Tổng hợp chi phí ---------- */

/**
 * [GIẢ ĐỊNH] "Kỳ trước": kỳ bắt đầu từ ngày 1 thì lùi đúng số tháng của kỳ (01-11/12 → 01-11/11), còn lại lấy khoảng
 * liền trước có cùng số ngày.
 */
function previousPeriod(from: ISODate, to: ISODate): [ISODate, ISODate] {
  const start = dayjs(from);
  const end = dayjs(to);
  if (start.date() === 1) {
    const months = end.diff(start, 'month') + 1;
    const back = end.subtract(months, 'month');
    return [start.subtract(months, 'month').format(ISO_DATE), (end.date() === end.daysInMonth() ? back.endOf('month') : back).format(ISO_DATE)];
  }
  const days = end.diff(start, 'day') + 1;
  return [start.subtract(days, 'day').format(ISO_DATE), start.subtract(1, 'day').format(ISO_DATE)];
}

/** Bút toán chi phí cần cho cả ba cột kỳ trước, kỳ này, lũy kế và cách tính từng cột. */
function periodsOf(params: ReportParams) {
  const [prevFrom, prevTo] = previousPeriod(params.from, params.to);
  const start = yearStart(params.from);
  const first = prevFrom < start ? prevFrom : start;
  const values = (list: Entry[]) => ({
    previous: total(list.filter((x) => inRange(prevFrom, prevTo)(x.e))),
    current: total(list.filter((x) => inRange(params.from, params.to)(x.e))),
    toDate: total(list.filter((x) => inRange(start, params.to)(x.e))),
  });
  return { within: inRange(first, params.to), values };
}

const periodColumns = (toDateTitle: string) => [amount('previous', 'Kỳ trước', 130, { sum: false }), amount('current', 'Kỳ này', 130, { sum: false }), amount('toDate', toDateTitle, 160, { sum: false })];

async function expenseSummary(data: Data, params: ReportParams): Promise<ReportResult> {
  const periods = periodsOf(params);
  const byItem = params.statBy === 'item';
  const units = await unitsOf(params.departmentCodes);
  const items = await itemsOf(params.expenseItemCodes);
  const postings = data.entries.filter(periods.within).filter(units.allows);
  const entries = entriesOf(postings, expenseAccounts(params));
  const rows = byItem
    ? treeRows(
        items.list,
        entries.filter((x) => x.e.expenseItem && items.allows(x.e)),
        (e) => e.expenseItem,
        periods.values,
      )
    : treeRows(units.list, entries, (e) => units.of(e).code, periods.values);
  return table(
    [text('code', byItem ? 'Mã khoản mục CP' : 'Mã đơn vị', 150), text('name', byItem ? 'Tên khoản mục chi phí' : 'Tên đơn vị', 280), ...periodColumns('Lũy kế từ đầu năm')],
    rows,
    byItem ? 'Tổng hợp chi phí theo khoản mục chi phí' : 'Tổng hợp chi phí theo đơn vị',
    rangeText(params.from, params.to),
  );
}

async function expenseByUnitItem(data: Data, params: ReportParams): Promise<ReportResult> {
  const periods = periodsOf(params);
  const units = await unitsOf(params.departmentCodes);
  const items = await itemsOf(params.expenseItemCodes);
  const postings = data.entries.filter(periods.within).filter((p) => p.expenseItem && units.allows(p) && items.allows(p));
  const entries = entriesOf(postings, expenseAccounts(params));
  const byUnit = groupBy(entries, (x) => units.of(x.e).id);
  const rows = units.list.flatMap((unit) => {
    const own = byUnit.get(unit.id);
    if (!own) return [];
    const lines = [...groupBy(own, (x) => x.e.expenseItem.toUpperCase())].sort(([a], [b]) => a.localeCompare(b));
    return [
      row(unit.id, { name: unit.name, ...periods.values(own) }, { strong: true }),
      ...lines.map(([code, list]) => row(`${unit.id}|${code}`, { name: INDENT + items.name(code), ...periods.values(list) })),
    ];
  });
  const figure = (key: string, title: string) => amount(key, title, 100, { sum: false, blankZero: true });
  const sheet: PaperSheet = {
    id: 'expenseByUnitItem',
    title: 'Tổng hợp chi phí theo đơn vị và khoản mục chi phí',
    subtitle: rangeText(params.from, params.to),
    heading: `Tài khoản: ${params.accountCodes.length ? [...params.accountCodes].sort().join(', ') : '<<Tất cả>>'}`,
    unit: UNIT,
    portrait: true,
    signs: ['Người lập', 'Kế toán trưởng'],
    tables: [
      {
        columns: [text('name', 'Khoản mục', 320), figure('previous', 'Kỳ trước'), figure('current', 'Kỳ này'), figure('toDate', 'Lũy kế')],
        rows: [...(rows.length ? rows : [row('empty', { name: ' ' })]), row('total', { name: 'Tổng cộng', ...(rows.length ? periods.values(entries) : {}) }, { strong: true })],
      },
    ],
  };
  return { kind: 'paper', sheets: [sheet] };
}

/* ---------- Chi tiết phát sinh theo đơn vị, khoản mục ---------- */

async function expenseLines(data: Data, params: ReportParams): Promise<ReportResult> {
  const mode = params.statBy;
  const byUnit = mode !== 'item';
  const byItem = mode !== 'unit';
  const units = await unitsOf(byUnit ? params.departmentCodes : []);
  const items = await itemsOf(byItem ? params.expenseItemCodes : []);
  const period = data.entries.filter(inRange(params.from, params.to));
  const postings = (params.merge ? merged(period, (e) => [e.unit, e.expenseItem]) : period).filter(
    (p) => units.allows(p) && (!byItem || (p.expenseItem && items.allows(p))) && (!byUnit || !params.unitKnownOnly || p.unit),
  );
  const lines = entriesOf(postings, expenseAccounts(params))
    .map((x) => ({ ...x, unitName: units.of(x.e).name, itemName: byItem ? items.name(x.e.expenseItem) : '' }))
    .sort((a, b) => (byUnit ? a.unitName.localeCompare(b.unitName) : 0) || a.itemName.localeCompare(b.itemName));
  const grouping = [byUnit && 'đơn vị', byItem && 'khoản mục chi phí'].filter(Boolean).join(' và ');
  return table(
    [
      ...(byUnit ? [text('unitName', 'Tên đơn vị', 170)] : []),
      ...(byItem ? [text('itemName', 'Tên khoản mục chi phí', 190)] : []),
      day('docDate', 'Ngày chứng từ', 95),
      text('docNo', 'Số chứng từ', 100, { link: true }),
      text('description', 'Diễn giải', 280),
      text('account', 'Tài khoản', 70),
      text('counter', 'TK đối ứng', 70),
      // [GIẢ ĐỊNH] Phần ghi giảm chi phí (bên Có) hiện số âm để cộng khớp các báo cáo tổng hợp.
      amount('debit', 'Nợ', 140),
    ],
    lines.map((x, i) =>
      row(
        `${i}`,
        { unitName: x.unitName, itemName: x.itemName, docDate: x.e.source.docDate, docNo: x.e.source.docNo, description: x.e.source.description, account: x.account, counter: x.counter, debit: x.value },
        { doc: x.e.source.doc },
      ),
    ),
    `Chi tiết phát sinh tài khoản theo ${grouping}`,
    rangeText(params.from, params.to),
  );
}

/* ---------- Công trình, đơn hàng, hợp đồng, đối tượng THCP ---------- */

type WorkKind = 'costObject' | 'project' | 'order' | 'contract';

const WORK: Record<WorkKind, { name: string; column: string; of: (e: Posting) => string[] }> = {
  costObject: { name: 'đối tượng tập hợp chi phí', column: 'Tên đối tượng THCP', of: (e) => [e.work.costObject].filter(Boolean) },
  project: { name: 'công trình', column: 'Tên công trình', of: (e) => [e.work.project].filter(Boolean) },
  order: { name: 'đơn hàng', column: 'Số đơn hàng', of: (e) => [e.work.order].filter(Boolean) },
  contract: { name: 'hợp đồng', column: 'Tên hợp đồng', of: (e) => e.work.contracts },
};

/** Mỗi cặp (bút toán, công trình…) được tích; không tích thì lấy mọi giá trị đã ghi. */
const withWork = (entries: Entry[], kind: WorkKind, picked: string[]) =>
  entries.flatMap((x) =>
    WORK[kind]
      .of(x.e)
      .filter((work) => !picked.length || picked.includes(work))
      .map((work) => ({ ...x, work })),
  );

async function workExpense(data: Data, params: ReportParams): Promise<ReportResult> {
  const kind: WorkKind = params.statBy === 'contract' ? 'contract' : 'project';
  const items = await itemsOf(params.expenseItemCodes);
  const postings = data.entries.filter((p) => p.date <= params.to && items.allows(p));
  const lines = withWork(entriesOf(postings, params.accountNo ? [params.accountNo] : EXPENSE_ROOTS), kind, params.workCodes);
  const rows = [...groupBy(lines, (x) => `${x.work}\u0000${x.e.expenseItem.toUpperCase()}`)]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, list]) => {
      const [work = '', code = ''] = key.split('\u0000');
      const opening = total(list.filter((x) => x.e.date < params.from));
      const period = total(list.filter((x) => x.e.date >= params.from));
      return row(key, { work, itemCode: code, itemName: code ? items.name(code) : '', opening, period, closing: opening + period });
    });
  return table(
    [text('work', WORK[kind].column, 220), text('itemCode', 'Mã khoản mục chi phí', 130), text('itemName', 'Tên khoản mục chi phí', 240), amount('opening', 'Lũy kế đầu kỳ', 130), amount('period', 'Phát sinh trong kỳ', 130), amount('closing', 'Lũy kế cuối kỳ', 140)],
    rows,
    `Tổng hợp chi phí ${WORK[kind].name} theo khoản mục chi phí`,
    `Tài khoản: ${params.accountNo || '<<Tất cả>>'}; ${rangeText(params.from, params.to)}`,
  );
}

async function workLedger(data: Data, params: ReportParams): Promise<ReportResult> {
  const kind = (params.statBy || 'costObject') as WorkKind;
  const items = await itemsOf(params.expenseItemCodes);
  const postings = data.entries.filter(inRange(params.from, params.to)).filter(items.allows);
  // Không tích tài khoản nào thì lấy mọi tài khoản.
  const entries = entriesOf(postings, params.accountCodes.length ? params.accountCodes : ['']);
  const lines = withWork(entries, kind, params.workCodes)
    .map((x) => ({ ...x, itemName: x.e.expenseItem ? items.name(x.e.expenseItem) : '' }))
    .sort((a, b) => a.work.localeCompare(b.work) || a.itemName.localeCompare(b.itemName) || a.account.localeCompare(b.account));
  return table(
    [
      text('work', WORK[kind].column, 160),
      text('itemName', 'Tên khoản mục CP', 180),
      text('account', 'Tài khoản', 70),
      day('date', 'Ngày hạch toán', 95),
      day('docDate', 'Ngày chứng từ', 95),
      text('docNo', 'Số chứng từ', 100, { link: true }),
      text('description', 'Diễn giải', 250),
      text('counter', 'TK đối ứng', 70),
      amount('debit', 'Số tiền Nợ', 120),
      amount('credit', 'Số tiền Có', 120),
    ],
    lines.map((x, i) =>
      row(
        `${i}`,
        {
          work: x.work,
          itemName: x.itemName,
          account: x.account,
          date: x.e.date,
          docDate: x.e.source.docDate,
          docNo: x.e.source.docNo,
          description: x.e.source.description,
          counter: x.counter,
          debit: Math.max(x.value, 0),
          credit: Math.max(-x.value, 0),
        },
        { doc: x.e.source.doc },
      ),
    ),
    `Sổ chi tiết tài khoản theo ${WORK[kind].name} và khoản mục chi phí`,
    rangeText(params.from, params.to),
  );
}

/* ---------- Chi phí trả trước ---------- */

/** Phần mềm chưa có chức năng khai báo, phân bổ chi phí trả trước nên hai báo cáo để trống như MISA của đơn vị. */
const NO_PREPAID = 'Phần mềm chưa có chức năng nhập chi phí trả trước nên báo cáo chưa có số liệu.';

function prepaidStatus(_: Data, params: ReportParams): ReportResult {
  const figure = (key: string, title: string, width = 110) => amount(key, title, width);
  return table(
    [
      text('code', 'Mã chi phí trả trước', 140),
      text('name', 'Tên chi phí trả trước', 220),
      day('date', 'Ngày ghi nhận', 100),
      figure('periods', 'Số kỳ phân bổ', 90),
      figure('left', 'Số kỳ PB còn lại', 90),
      figure('value', 'Số tiền'),
      figure('perPeriod', 'Số tiền PB hàng kỳ'),
      figure('inPeriod', 'Phân bổ trong kỳ'),
      figure('allocated', 'Lũy kế đã PB'),
      figure('remaining', 'Số tiền còn lại'),
      text('account', 'Tài khoản chờ phân bổ', 130),
    ],
    [],
    'Tình hình phân bổ chi phí trả trước',
    rangeText(params.from, params.to),
  );
}

function prepaidAllocation(_: Data, params: ReportParams): ReportResult {
  const cell = (key: string, title: string, width: number, group?: string) => text(key, title, width, { group });
  const sheet: PaperSheet = {
    id: 'prepaidAllocation',
    title: 'Bảng tính phân bổ chi phí trả trước',
    subtitle: rangeText(params.from, params.to),
    signs: ['Người lập biểu', 'Kế toán trưởng', 'Giám đốc'],
    tables: [
      {
        columns: [
          cell('code', 'Mã chi phí trả trước', 80),
          cell('name', 'Tên chi phí trả trước', 140),
          cell('date', 'Ngày ghi nhận', 75),
          cell('periods', 'Số kỳ phân bổ', 60),
          cell('left', 'Số kỳ PB còn lại', 60),
          cell('value', 'Số tiền', 90),
          cell('unit', 'Đối tượng phân bổ', 100, 'Phân bổ trong kỳ'),
          cell('expenseAccount', 'TK chi phí', 80, 'Phân bổ trong kỳ'),
          cell('inPeriod', 'Số tiền', 90, 'Phân bổ trong kỳ'),
          cell('allocated', 'Lũy kế đã PB', 90),
          cell('remaining', 'Số tiền còn lại', 90),
          cell('account', 'TK chờ phân bổ', 70),
        ],
        rows: [row('total', { code: 'Tổng cộng' }, { label: 'Tổng cộng', labelSpan: 3, strong: true })],
      },
    ],
  };
  return { kind: 'paper', sheets: [sheet], warning: NO_PREPAID };
}

/* ---------- Danh sách cho hộp "Tham số" ---------- */

/** Công trình, hợp đồng, đối tượng THCP chưa có danh mục: lấy các giá trị đã gõ trên dòng chứng từ. `id` là giá trị. */
export async function workOptions() {
  const { entries } = await load({ currency: '' } as ReportParams);
  const used = (kind: WorkKind) =>
    [...new Set(entries.flatMap(WORK[kind].of))].sort((a, b) => a.localeCompare(b)).map((value) => ({ id: value, code: value, name: value }));
  return {
    // Công trình, hợp đồng gõ tay nên chưa có bậc, ngày ký, loại hợp đồng (cột vẫn giữ để trống).
    projects: used('project').map((p) => ({ ...p, level: 1 })),
    contracts: used('contract').map((c) => ({ ...c, signDate: '', contractType: '' })),
    costObjects: used('costObject'),
    workOrders: salesOrderStore.orders
      .map((o) => ({ id: o.orderNo, orderNo: o.orderNo, orderDate: o.orderDate, customerName: o.customerName }))
      .sort((a, b) => b.orderDate.localeCompare(a.orderDate) || b.orderNo.localeCompare(a.orderNo)),
  };
}

/** Khoản mục chi phí theo thứ tự cây để tích chọn; `id` là mã. */
export function expenseItemOptions(list: ExpenseItem[]) {
  const nodes = (parentId: ID | null, level: number): { id: string; code: string; name: string; level: number }[] =>
    list
      .filter((x) => x.parentId === parentId)
      .sort((a, b) => a.code.localeCompare(b.code))
      .flatMap((x) => [{ id: x.code, code: x.code, name: x.name, level }, ...nodes(x.id, level + 1)]);
  return nodes(null, 1);
}

const REPORTS: Record<CostReportId, (data: Data, params: ReportParams) => ReportResult | Promise<ReportResult>> = {
  unitProfit,
  unitProfitDetail,
  expenseSummary,
  expenseByUnitItem,
  expenseLines,
  workExpense,
  workLedger,
  prepaidStatus,
  prepaidAllocation,
};

export const costReportsDb = {
  async run(id: CostReportId, params: ReportParams): Promise<ReportResult> {
    await delay(100);
    return REPORTS[id](await load(params), params);
  },
};
