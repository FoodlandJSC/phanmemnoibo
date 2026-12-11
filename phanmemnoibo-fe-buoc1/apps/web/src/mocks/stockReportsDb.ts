/** Mô phỏng các truy vấn báo cáo Kho → Báo cáo của backend. Số lượng theo đơn vị tính chính, giá trị theo giá nhập. */
import {
  codesInGroup,
  type AccountObject,
  type ID,
  type ItemCategory,
  type ItemRow,
  type PaperSheet,
  type ReportColumn,
  type ReportGroup,
  type ReportParams,
  type ReportResult,
  type ReportRow,
  type StockReportId,
  type Warehouse,
} from '@foodland/shared';
import { fmtDate } from '@/shared/lib/format';
import { accountObjectsDb } from './accountObjectsDb';
import { clone, delay } from './delay';
import { itemCategoriesDb } from './itemCategoriesDb';
import { itemsDb } from './itemsDb';
import { partnerGroupsDb } from './partnerGroupsDb';
import { col, date, groupBy, money, qty, sum } from './reportColumns';
import { salesStore } from './salesStore';
import { stockIssueStore } from './stockIssueStore';
import { stockMovements, type Movement } from './stockLedger';
import { warehousesDb } from './warehousesDb';

export const round3 = (value: number) => Math.round(value * 1000) / 1000;
const OTHER = '<<Khác>>';
const NO_BRANCH = 'Phần mềm chưa có chi nhánh nên báo cáo không có số liệu.';
const NO_PRODUCTION = 'Chưa có lệnh sản xuất. Mẫu cột của báo cáo này chưa có ảnh MISA.';

export interface Ctx {
  params: ReportParams;
  items: Map<ID, ItemRow>;
  categories: ItemCategory[];
  warehouseName: (code: string) => string;
  partners: AccountObject[];
  /** Nhập, xuất đến hết "Đến ngày" của mặt hàng và kho đang chọn, theo ngày. */
  list: Movement[];
  /** Nhóm VTHH được phép theo hộp tham số; null = tất cả. */
  allowed: Set<string> | null;
}

export async function load(params: ReportParams): Promise<Ctx> {
  const [items, categories, partners, movements] = await Promise.all([itemsDb.list(), itemCategoriesDb.list(), accountObjectsDb.list(), stockMovements()]);
  const warehouses = new Map<string, Warehouse>(warehousesDb.all().map((w) => [w.code, w]));
  const picks = params.categoryPicks.length ? params.categoryPicks : params.categoryCode ? [params.categoryCode] : [];
  const allowed = picks.length ? new Set(picks.flatMap((code) => [...codesInGroup(categories, code)])) : null;
  const pickedItems = new Set(params.itemIds);
  const pickedWarehouses = new Set(params.warehouseCodes);
  const byId = new Map(items.filter((i) => i.type !== 'service').map((i) => [i.id, i]));
  const list = movements.filter((m) => {
    const item = byId.get(m.itemId);
    return (
      !!item &&
      m.date <= params.to &&
      (!pickedItems.size || pickedItems.has(m.itemId)) &&
      (!pickedWarehouses.size || pickedWarehouses.has(m.warehouseCode)) &&
      (!allowed || item.categoryCodes.some((c) => allowed.has(c)))
    );
  });
  return { params, items: byId, categories, warehouseName: (code) => warehouses.get(code)?.name ?? code, partners, list, allowed };
}

/** Phát sinh trong kỳ; tồn đầu kỳ nhập ở số dư ban đầu không tính là phát sinh. */
export const inPeriod = (ctx: Ctx) => (m: Movement) => m.type !== 'opening' && m.date >= ctx.params.from;

const quantityOf = (list: Movement[]) => round3(sum(list, (m) => m.inQuantity - m.outQuantity));
const valueOf = (list: Movement[]) => Math.round(sum(list, (m) => m.inValue - m.outValue));

export function totalsOfStock(ctx: Ctx, list: Movement[]) {
  const moves = list.filter(inPeriod(ctx));
  const before = list.filter((m) => !inPeriod(ctx)(m));
  return {
    moves,
    openQty: quantityOf(before),
    openValue: valueOf(before),
    inQty: round3(sum(moves, (m) => m.inQuantity)),
    inValue: Math.round(sum(moves, (m) => m.inValue)),
    buyQty: round3(sum(moves.filter((m) => m.type === 'purchase'), (m) => m.inQuantity)),
    outQty: round3(sum(moves, (m) => m.outQuantity)),
    outValue: Math.round(sum(moves, (m) => m.outValue)),
    saleQty: round3(sum(moves.filter((m) => m.type === 'sale'), (m) => m.outQuantity)),
    saleValue: Math.round(sum(moves.filter((m) => m.type === 'sale'), (m) => m.outValue)),
    closeQty: quantityOf(list),
    closeValue: valueOf(list),
  };
}
export type StockTotals = ReturnType<typeof totalsOfStock>;
const hasData = (t: StockTotals) => t.moves.length > 0 || t.openQty !== 0 || t.openValue !== 0 || t.closeQty !== 0 || t.closeValue !== 0;

export const codeOrder = (ctx: Ctx) => (a: ID, b: ID) => ctx.items.get(a)!.code.localeCompare(ctx.items.get(b)!.code);

/** Theo kho, trong kho theo mã hàng. */
export function byWarehouse(ctx: Ctx, list: Movement[] = ctx.list) {
  return [...groupBy(list, (m) => m.warehouseCode)]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, own]) => {
      const items = groupBy(own, (m) => m.itemId);
      return {
        code,
        name: ctx.warehouseName(code),
        list: own,
        items: [...items.keys()].sort(codeOrder(ctx)).map((id) => ({ item: ctx.items.get(id)!, list: items.get(id)! })),
      };
    });
}

const table = (columns: ReportColumn[], groups: ReportGroup[], extra: { note?: string; title?: string; totals?: Record<string, number> } = {}): ReportResult => ({ kind: 'table', columns, groups, ...extra });
const paper = (sheets: PaperSheet[]): ReportResult => ({ kind: 'paper', sheets });
const period = (params: ReportParams) => `Từ ngày ${fmtDate(params.from)} đến ngày ${fmtDate(params.to)}`;

const cell = (key: string, title: string, width: number, extra: Partial<ReportColumn> = {}): ReportColumn => ({ key, title, width, ...extra });
const num = (key: string, title: string, width: number, extra: Partial<ReportColumn> = {}): ReportColumn => ({ key, title, width, type: 'number', blankZero: true, parens: true, ...extra });
const amountCol = (key: string, title: string, width: number, extra: Partial<ReportColumn> = {}) => num(key, title, width, { type: 'quantity', ...extra });

/* ---------- Bảng ---------- */

function summary(ctx: Ctx): ReportResult {
  const groups = byWarehouse(ctx).flatMap((warehouse): ReportGroup[] => {
    const rows = warehouse.items.flatMap(({ item, list }): ReportRow[] => {
      const t = totalsOfStock(ctx, list);
      if (!hasData(t)) return [];
      const { openValue, openQty, inValue, buyQty, saleValue, saleQty, closeQty, closeValue } = t;
      return [{ id: `${warehouse.code}|${item.id}`, cells: { code: item.code, itemName: item.name, unit: item.unit, openValue, openQty, inValue, buyQty, saleValue, saleQty, closeQty, closeValue } }];
    });
    return rows.length ? [{ id: warehouse.code, title: `Tên kho: ${warehouse.name}`, rows }] : [];
  });
  const value = (key: string, title: string, group: string) => money(key, title, { group, width: 105, parens: true });
  const count = (key: string, title: string, group: string) => qty(key, title, { group, width: 80, parens: true });
  return table(
    [
      col('code', 'Mã hàng', { width: 110 }),
      col('itemName', 'Tên hàng', { width: 210 }),
      col('unit', 'ĐVT', { width: 50 }),
      value('openValue', 'Giá trị', 'Đầu kỳ'),
      count('openQty', 'Số lượng', 'Đầu kỳ'),
      value('inValue', 'Giá trị', 'Nhập kho'),
      count('buyQty', 'Mua hàng', 'Nhập kho'),
      value('saleValue', 'Giá trị bán hàng', 'Xuất kho'),
      count('saleQty', 'Bán hàng', 'Xuất kho'),
      count('closeQty', 'Số lượng', 'Cuối kỳ'),
      value('closeValue', 'Giá trị', 'Cuối kỳ'),
    ],
    groups,
    { note: 'Giá trị theo giá nhập. "Mua hàng", "Bán hàng" chỉ tính mua và bán; chuyển kho, trả lại, nhập xuất khác không vào hai cột này (và "Giá trị bán hàng") nhưng vẫn tính vào Cuối kỳ.' },
  );
}

/** Sổ chi tiết vật tư hàng hóa: theo kho rồi theo mặt hàng, tồn lũy kế. */
function detail(ctx: Ctx): ReportResult {
  const movesOnly = ctx.params.statBy === 'moves';
  const groups: ReportGroup[] = [];
  const grand = { balQty: 0, balValue: 0 };
  for (const warehouse of byWarehouse(ctx)) {
    const own: ReportGroup[] = [];
    const parentTotals = { balQty: 0, balValue: 0 };
    for (const { item, list } of warehouse.items) {
      const t = totalsOfStock(ctx, list);
      if (movesOnly ? !t.moves.length : !hasData(t)) continue;
      let quantity = t.openQty;
      let value = sum(list.filter((m) => !inPeriod(ctx)(m)), (m) => m.inValue - m.outValue);
      const rows: ReportRow[] = [
        {
          id: `${warehouse.code}|${item.id}|open`,
          strong: true,
          cells: { itemName: item.name, description: 'Số dư đầu kỳ', unit: item.unit, price: t.openQty ? Math.round(t.openValue / t.openQty) : 0, balQty: t.openQty, balValue: t.openValue },
        },
        ...t.moves.map((m): ReportRow => {
          quantity = round3(quantity + m.inQuantity - m.outQuantity);
          value += m.inValue - m.outValue;
          return {
            id: m.id,
            doc: m.doc,
            cells: {
              date: m.voucherDate,
              itemName: item.name,
              voucherNo: m.docNo,
              description: m.lotId ? m.description : `${m.description} (chờ hàng về)`,
              unit: item.unit,
              price: Math.round(m.price),
              inQty: m.inQuantity,
              inValue: Math.round(m.inValue),
              outQty: m.outQuantity,
              outValue: Math.round(m.outValue),
              balQty: quantity,
              balValue: Math.round(value),
            },
          };
        }),
      ];
      parentTotals.balQty = round3(parentTotals.balQty + t.closeQty);
      parentTotals.balValue += t.closeValue;
      own.push({ id: `${warehouse.code}|${item.id}`, title: `Mã hàng: ${item.code}`, rows, totals: { balQty: t.closeQty, balValue: t.closeValue } });
    }
    const parent = { id: warehouse.code, title: `Mã kho: ${warehouse.code}`, totals: parentTotals };
    groups.push(...own.map((g) => ({ ...g, parent })));
    grand.balQty = round3(grand.balQty + parentTotals.balQty);
    grand.balValue += parentTotals.balValue;
  }
  const count = (key: string, title: string, group: string, extra: Partial<ReportColumn> = {}) => qty(key, title, { group, width: 66, blankZero: true, parens: true, ...extra });
  const value = (key: string, title: string, group: string, extra: Partial<ReportColumn> = {}) => money(key, title, { group, width: 95, blankZero: true, parens: true, ...extra });
  return table(
    [
      { ...date('date', 'Ngày chứng từ'), width: 86 },
      col('itemName', 'Tên hàng', { width: 150 }),
      col('voucherNo', 'Số chứng từ', { width: 90, link: true }),
      col('description', 'Diễn giải', { width: 175 }),
      col('unit', 'ĐVT', { width: 48 }),
      money('price', 'Đơn giá', { sum: false, width: 74 }),
      count('inQty', 'Số lượng', 'Nhập'),
      value('inValue', 'Giá trị', 'Nhập'),
      count('outQty', 'Số lượng', 'Xuất'),
      value('outValue', 'Giá trị', 'Xuất'),
      // Phiếu xuất chưa ghi sổ giá bán riêng: để trống.
      cell('salePrice', 'Đơn giá bán', 74, { type: 'number' }),
      count('balQty', 'Số lượng', 'Tồn', { sum: false, blankZero: false }),
      value('balValue', 'Giá trị', 'Tồn', { sum: false, blankZero: false, width: 100 }),
    ],
    groups,
    { totals: grand },
  );
}

/** Hàng còn tồn tại "Đến ngày", từng phiếu nhập (đích danh). */
function byReceipt(ctx: Ctx): ReportResult {
  const groups: ReportGroup[] = [];
  for (const warehouse of byWarehouse(ctx)) {
    const own: ReportGroup[] = [];
    for (const { item, list } of warehouse.items) {
      const lots = [...groupBy(list.filter((m) => m.lotId), (m) => m.lotId!).values()].flatMap((moves) => {
        const received = moves.find((m) => m.inQuantity !== 0 || m.type === 'opening');
        if (!received) return [];
        const left = quantityOf(moves);
        const value = valueOf(moves);
        return left !== 0 || value !== 0 ? [{ received, left, value }] : [];
      });
      // Hai dòng cùng phiếu, cùng giá thì gộp.
      const rows = [...groupBy(lots, (l) => `${l.received.docNo}|${l.received.price}`).values()].map((same): ReportRow => {
        const first = same[0]!.received;
        return {
          id: `${first.id}|row`,
          doc: first.doc,
          cells: {
            itemName: item.name,
            date: first.voucherDate,
            voucherNo: first.docNo,
            unit: item.unit,
            inQty: round3(sum(same, (l) => l.received.inQuantity)),
            price: Math.round(first.price),
            amount: Math.round(sum(same, (l) => l.received.inValue)),
            left: round3(sum(same, (l) => l.left)),
            value: sum(same, (l) => l.value),
          },
        };
      });
      if (rows.length) own.push({ id: `${warehouse.code}|${item.id}`, title: `Mã hàng: ${item.code}`, rows });
    }
    const rows = own.flatMap((g) => g.rows);
    const totals = Object.fromEntries(['inQty', 'amount', 'left', 'value'].map((key) => [key, round3(sum(rows, (r) => Number(r.cells[key]) || 0))]));
    const parent = { id: warehouse.code, title: `Tên kho: ${warehouse.name}`, totals };
    groups.push(...own.map((g) => ({ ...g, parent })));
  }
  return table(
    [
      col('itemName', 'Tên hàng', { width: 260 }),
      { ...date('date', 'Ngày chứng từ'), width: 90 },
      col('voucherNo', 'Số chứng từ', { width: 110, link: true }),
      col('unit', 'Đơn vị tính', { width: 80 }),
      qty('inQty', 'Số lượng nhập', { width: 100, parens: true }),
      money('price', 'Đơn giá', { sum: false, width: 110 }),
      money('amount', 'Thành tiền', { width: 130, parens: true }),
      qty('left', 'Số lượng tồn', { width: 100, parens: true }),
      money('value', 'Giá trị tồn', { width: 130, parens: true }),
    ],
    groups,
    { note: 'Không gồm hàng đã xuất còn chờ hàng về (chưa gắn phiếu nhập).' },
  );
}

function transferLog(ctx: Ctx): ReportResult {
  const { from, to } = ctx.params;
  const codes = new Map([...ctx.items.values()].map((i) => [i.code, i]));
  const picked = new Set(ctx.params.warehouseCodes);
  const rows = stockIssueStore.transfers
    .filter((t) => t.postingDate >= from && t.postingDate <= to)
    .sort((a, b) => a.postingDate.localeCompare(b.postingDate) || a.transferNo.localeCompare(b.transferNo))
    .flatMap((t) =>
      t.lines
        .filter((l) => codes.has(l.itemCode) && (!picked.size || picked.has(l.fromWarehouse) || picked.has(l.toWarehouse)))
        .map((l): ReportRow => ({
          id: `${t.id}|${l.id}`,
          doc: { kind: 'stockTransfer', id: t.id },
          cells: { date: t.voucherDate, voucherNo: t.transferNo, code: l.itemCode, itemName: l.itemName, from: l.fromWarehouse, to: l.toWarehouse, unit: l.unit, quantity: l.quantity, price: l.unitPrice, amount: l.amount, type: 'Chuyển kho nội bộ' },
        })),
    );
  return table(
    [
      { ...date('date', 'Ngày chứng từ'), width: 92 },
      col('voucherNo', 'Số chứng từ', { width: 100, link: true }),
      col('code', 'Mã hàng', { width: 120 }),
      col('itemName', 'Tên hàng', { width: 220 }),
      col('from', 'Từ kho', { width: 80 }),
      col('to', 'Đến kho', { width: 80 }),
      col('unit', 'ĐVT', { width: 55 }),
      qty('quantity', 'Số lượng', { width: 80 }),
      money('price', 'Đơn giá', { sum: false, width: 95 }),
      money('amount', 'Thành tiền', { width: 110 }),
      col('type', 'Loại chứng từ', { width: 150 }),
    ],
    [{ id: 'all', rows }],
  );
}

/** Đối chiếu giữa các chi nhánh: chưa có chi nhánh nên luôn trống, giữ đủ cột như MISA. */
function branch(ctx: Ctx): ReportResult {
  const receiving = ctx.params.statBy === 'in';
  const side = (prefix: string, group: string, withDoc: boolean): ReportColumn[] =>
    [
      ['branch', 'Chi nhánh', 50],
      ['date', 'Ngày chứng từ', 55],
      ['posting', 'Ngày hạch toán', 55],
      ...(withDoc ? [['doc', 'Phiếu xuất', 48]] : []),
      ['no', withDoc ? 'Số phiếu xuất' : 'Số phiếu nhập', 52],
      ['code', 'Mã hàng', 50],
      ['name', 'Tên hàng', 74],
      ['warehouse', 'Kho', 34],
      ['unit', 'ĐVT', 34],
      ['quantity', 'Số lượng', 48],
      ['mainQuantity', 'Số lượng theo ĐVC', 56],
      ...(withDoc ? [['toBranch', 'Xuất cho chi nhánh', 58]] : []),
    ].map(([key, title, width]) => col(`${prefix}-${key}`, title as string, { group, width: width as number }));
  return table(
    [...side('out', 'Phiếu xuất hàng cho chi nhánh khác', true), ...side('in', 'Phiếu nhập kho tương ứng', false), cell('difference', 'Chênh lệch số lượng', 58, { type: 'quantity' })],
    [{ id: 'all', rows: [] }],
    { title: receiving ? 'Báo cáo đối chiếu nhập hàng từ chi nhánh khác' : 'Báo cáo đối chiếu xuất hàng cho chi nhánh khác', note: NO_BRANCH },
  );
}

/** Phiếu xuất bán hàng mà chứng từ bán chưa lập hóa đơn. */
async function uninvoiced(ctx: Ctx): Promise<ReportResult> {
  const { from, to, groupCode } = ctx.params;
  const groups = groupCode ? codesInGroup(await partnerGroupsDb.list(), groupCode) : null;
  const partners = new Map(ctx.partners.map((p) => [p.id, p]));
  const picked = new Set(ctx.params.partnerIds);
  const codes = new Set([...ctx.items.values()].map((i) => i.code));
  const rows = salesStore.vouchers
    .filter(
      (v) =>
        v.isIssueStock &&
        !v.withInvoice &&
        !v.isInvoiced &&
        v.issuePostingDate >= from &&
        v.issuePostingDate <= to &&
        (!picked.size || picked.has(v.customerId)) &&
        (!groups || !!partners.get(v.customerId)?.groupCodes.some((c) => groups.has(c))),
    )
    .sort((a, b) => a.customerName.localeCompare(b.customerName, 'vi') || a.issuePostingDate.localeCompare(b.issuePostingDate))
    .flatMap((v) =>
      v.lines
        .filter((l) => codes.has(l.itemCode))
        .map((l): ReportRow => ({
          id: `${v.id}|${l.id}`,
          doc: { kind: 'stockSales', id: v.id },
          cells: { customerName: v.customerName, date: v.issueDate, posting: v.issuePostingDate, voucherNo: v.issueNo, code: l.itemCode, itemName: l.itemName, unit: l.unit, quantity: l.quantity },
        })),
    );
  return table(
    [
      col('customerName', 'Tên khách hàng', { width: 240 }),
      date('date', 'Ngày chứng từ'),
      date('posting', 'Ngày hạch toán'),
      col('voucherNo', 'Số chứng từ', { width: 110, link: true }),
      col('code', 'Mã hàng', { width: 130 }),
      col('itemName', 'Tên hàng', { width: 260 }),
      col('unit', 'ĐVT', { width: 60 }),
      qty('quantity', 'Số lượng', { width: 90 }),
    ],
    [{ id: 'all', rows }],
  );
}

/* ---------- Mẫu in ---------- */

/** Cây nhóm VTHH theo thứ tự danh mục, kèm cấp. */
function categoryTree(categories: ItemCategory[], parentId: ID | null = null, depth = 0): { node: ItemCategory; depth: number }[] {
  return categories.filter((c) => c.parentId === parentId).flatMap((node) => [{ node, depth }, ...categoryTree(categories, node.id, depth + 1)]);
}

/** Tổng hợp tồn kho theo nhóm: mỗi kho một trang. Hàng thuộc nhiều nhóm hiện ở từng nhóm, dòng tổng chỉ cộng một lần. */
function byGroup(ctx: Ctx): ReportResult {
  const qtyCell = (key: string, group: string) => amountCol(key, 'Số lượng', 60, { group });
  const valueCell = (key: string, group: string) => num(key, 'Giá trị', 90, { group });
  const columns: ReportColumn[] = [
    cell('stt', 'STT', 36),
    cell('code', 'Mã hàng', 100),
    cell('itemName', 'Tên hàng', 180),
    cell('unit', 'ĐVT', 44),
    qtyCell('openQty', 'Đầu kỳ'),
    valueCell('openValue', 'Đầu kỳ'),
    qtyCell('inQty', 'Nhập kho'),
    valueCell('inValue', 'Nhập kho'),
    qtyCell('outQty', 'Xuất kho'),
    valueCell('outValue', 'Xuất kho'),
    qtyCell('closeQty', 'Cuối kỳ'),
    valueCell('closeValue', 'Cuối kỳ'),
  ];
  const pick = (t: StockTotals) => ({ openQty: t.openQty, openValue: t.openValue, inQty: t.inQty, inValue: t.inValue, outQty: t.outQty, outValue: t.outValue, closeQty: t.closeQty, closeValue: t.closeValue });
  const tree = categoryTree(ctx.categories);
  const known = new Set(ctx.categories.map((c) => c.code));
  return paper(
    byWarehouse(ctx).flatMap((warehouse): PaperSheet[] => {
      const items = warehouse.items.filter((x) => hasData(totalsOfStock(ctx, x.list)));
      if (!items.length) return [];
      const rows: ReportRow[] = [];
      let order = 0;
      const group = (id: string, label: string, subtree: typeof items, direct: typeof items) => {
        if (!subtree.length) return;
        rows.push({ id, strong: true, label, labelSpan: 4, cells: pick(totalsOfStock(ctx, subtree.flatMap((x) => x.list))) });
        for (const { item, list } of direct) {
          order += 1;
          rows.push({ id: `${id}|${item.id}`, cells: { stt: String(order), code: item.code, itemName: item.name, unit: item.unit, ...pick(totalsOfStock(ctx, list)) } });
        }
      };
      for (const { node, depth } of tree) {
        if (ctx.allowed && !ctx.allowed.has(node.code)) continue;
        const codes = codesInGroup(ctx.categories, node.code);
        group(
          node.id,
          `${'   '.repeat(depth)}${node.code}_${node.name}`,
          items.filter((x) => x.item.categoryCodes.some((c) => codes.has(c))),
          items.filter((x) => x.item.categoryCodes.includes(node.code)),
        );
      }
      const loose = items.filter((x) => !x.item.categoryCodes.some((c) => known.has(c)));
      group('other', OTHER, loose, loose);
      rows.push({ id: 'total', strong: true, label: 'Tổng cộng', labelSpan: 4, cells: pick(totalsOfStock(ctx, items.flatMap((x) => x.list))) });
      return [
        {
          id: warehouse.code,
          title: 'Tổng hợp tồn kho theo nhóm vật tư hàng hóa',
          subtitle: period(ctx.params),
          tables: [{ caption: `Mã kho: ${warehouse.code}\nTên kho: ${warehouse.name}`, columns, letters: ['A', 'B', 'C', 'D', '1', '2', '3', '4', '5', '6', '7', '8'], rows }],
          signs: ['Người lập biểu', 'Kế toán trưởng', 'Giám đốc'],
        },
      ];
    }),
  );
}

/** Tồn trên nhiều kho: mỗi kho một cột, chỉ số lượng. */
function matrix(ctx: Ctx): ReportResult {
  const items = [...groupBy(ctx.list, (m) => m.itemId)]
    .map(([id, list]) => ({ item: ctx.items.get(id)!, total: quantityOf(list), byWarehouse: new Map([...groupBy(list, (m) => m.warehouseCode)].map(([code, own]) => [code, quantityOf(own)])) }))
    .filter((x) => x.total !== 0 || [...x.byWarehouse.values()].some((v) => v !== 0));
  if (!items.length) return paper([]);
  const codes = [...new Set(items.flatMap((x) => [...x.byWarehouse].filter(([, v]) => v !== 0).map(([code]) => code)))].sort();
  const columns: ReportColumn[] = [
    cell('stt', 'STT', 40),
    cell('code', 'Mã hàng', 110),
    cell('itemName', 'Tên hàng', 240),
    cell('unit', 'ĐVT', 60),
    amountCol('total', 'Tổng', 80),
    ...codes.map((code) => amountCol(`w-${code}`, code, 80)),
  ];
  const groupName = new Map(ctx.categories.map((c) => [c.code, c.name]));
  const groups = [...groupBy(items, (x) => (groupName.has(x.item.categoryCodes[0] ?? '') ? x.item.categoryCodes[0]! : OTHER))].sort(([a], [b]) =>
    a === OTHER ? -1 : b === OTHER ? 1 : a.localeCompare(b),
  );
  let order = 0;
  const rows = groups.flatMap(([code, own]): ReportRow[] => [
    { id: `g-${code}`, banner: `Mã nhóm VTHH: ${code} · Tên nhóm VTHH: ${groupName.get(code) ?? OTHER}`, cells: {} },
    ...own
      .sort((a, b) => a.item.code.localeCompare(b.item.code))
      .map((x): ReportRow => {
        order += 1;
        return {
          id: x.item.id,
          cells: { stt: String(order), code: x.item.code, itemName: x.item.name, unit: x.item.unit, total: x.total, ...Object.fromEntries(codes.map((c) => [`w-${c}`, x.byWarehouse.get(c) ?? 0])) },
        };
      }),
  ]);
  return paper([{ id: 'matrix', title: 'Tổng hợp tồn trên nhiều kho', subtitle: `Đến ngày ${fmtDate(ctx.params.to)}`, tables: [{ columns, rows }], signs: [] }]);
}

const NHAP_XUAT_TON = (priced: (key: string, title: string, width: number, extra?: Partial<ReportColumn>) => ReportColumn, names: [string, string, string]): ReportColumn[] =>
  (['in', 'out', 'bal'] as const).flatMap((key, i) => [
    amountCol(`${key}Qty`, 'Số lượng', 58, { group: names[i] }),
    priced(`${key}Value`, 'Thành tiền', 84, { group: names[i] }),
  ]);

/** Cộng nhập, xuất và số tồn cuối của một nhóm dòng. */
const flows = (t: StockTotals) => ({ inQty: t.inQty, inValue: t.inValue, outQty: t.outQty, outValue: t.outValue, balQty: t.closeQty, balValue: t.closeValue });

/** Dòng nhập, xuất trong kỳ kèm số tồn lũy kế. */
function running(ctx: Ctx, list: Movement[], build: (m: Movement) => ReportRow['cells']): ReportRow[] {
  const before = list.filter((m) => !inPeriod(ctx)(m));
  let quantity = quantityOf(before);
  let value = sum(before, (m) => m.inValue - m.outValue);
  return list.filter(inPeriod(ctx)).map((m) => {
    quantity = round3(quantity + m.inQuantity - m.outQuantity);
    value += m.inValue - m.outValue;
    return {
      id: m.id,
      doc: m.doc,
      cells: { ...build(m), inQty: m.inQuantity, inValue: Math.round(m.inValue), outQty: m.outQuantity, outValue: Math.round(m.outValue), balQty: quantity, balValue: Math.round(value) },
    };
  });
}

/** S10-DN: mỗi kho một sổ. */
function s10(ctx: Ctx): ReportResult {
  const columns: ReportColumn[] = [
    cell('voucherNo', 'Số hiệu', 80, { group: 'Chứng từ', link: true }),
    cell('date', 'Ngày, tháng', 74, { group: 'Chứng từ', type: 'date' }),
    cell('description', 'Diễn giải', 162),
    cell('account', 'Tài khoản đối ứng', 50),
    cell('unit', 'ĐVT', 48),
    num('price', 'Đơn giá', 74),
    ...NHAP_XUAT_TON(num, ['Nhập', 'Xuất', 'Tồn']),
    cell('remark', 'Ghi chú', 50),
  ];
  return paper(
    byWarehouse(ctx).flatMap((warehouse): PaperSheet[] => {
      const items = warehouse.items.filter((x) => hasData(totalsOfStock(ctx, x.list)));
      if (!items.length) return [];
      const rows = items.flatMap(({ item, list }): ReportRow[] => {
        const t = totalsOfStock(ctx, list);
        return [
          { id: `b-${item.id}`, banner: `Mã hàng: ${item.code} · Tên hàng: ${item.name}`, cells: {} },
          { id: `o-${item.id}`, cells: { description: 'Số dư đầu kỳ', unit: item.unit, balQty: t.openQty, balValue: t.openValue } },
          ...running(ctx, list, (m) => ({ voucherNo: m.docNo, date: m.voucherDate, description: m.description, account: m.account, unit: item.unit, price: Math.round(m.price) })),
          { id: `s-${item.id}`, strong: true, label: 'Cộng', labelSpan: 6, cells: flows(t) },
        ];
      });
      const all = totalsOfStock(ctx, items.flatMap((x) => x.list));
      rows.push({ id: 'total', strong: true, label: 'Tổng cộng', labelSpan: 6, cells: flows(all) });
      return [
        {
          id: warehouse.code,
          formCode: { code: 'S10-DN', basis: ['(Ban hành theo Thông tư số 200/2014/TT-BTC', 'Ngày 22/12/2014 của Bộ Tài chính)'] },
          title: 'Sổ chi tiết vật liệu, dụng cụ (sản phẩm, hàng hóa)',
          subtitle: period(ctx.params),
          tables: [{ caption: `Mã kho: ${warehouse.code}\nTên kho: ${warehouse.name}\nĐơn vị tính: VND`, columns, letters: ['A', 'B', 'C', 'D', 'E', '1', '2', '3=1x2', '4', '5=1x4', '6', '7=1x6', '8'], rows }],
          notes: ['- Sổ này có ...... trang, đánh số từ trang số ...... đến trang ......', '- Ngày mở sổ: ....................'],
          signs: ['Người ghi sổ', 'Kế toán trưởng', 'Giám đốc'],
        },
      ];
    }),
  );
}

/** Sổ theo chứng từ nhập: kho → mặt hàng → phiếu nhập. */
function lotLedger(ctx: Ctx): ReportResult {
  const columns: ReportColumn[] = [
    cell('voucherNo', 'Số hiệu', 80, { group: 'Chứng từ', link: true }),
    cell('date', 'Ngày', 74, { group: 'Chứng từ', type: 'date' }),
    cell('description', 'Diễn giải', 142),
    cell('lotNo', 'Số lô', 58),
    cell('expiryDate', 'Hạn sử dụng', 74, { type: 'date' }),
    cell('unit', 'ĐVT', 48),
    num('price', 'Đơn giá', 74),
    ...NHAP_XUAT_TON(num, ['Nhập kho', 'Xuất kho', 'Tồn kho']),
  ];
  return paper(
    byWarehouse(ctx).flatMap((warehouse): PaperSheet[] => {
      const received = new Map(warehouse.list.filter((m) => m.lotId && (m.inQuantity !== 0 || m.type === 'opening')).map((m) => [m.lotId!, m]));
      const rows: ReportRow[] = [];
      const shown: Movement[] = [];
      for (const { item, list } of warehouse.items) {
        const receipts = [...groupBy(list, (m) => (m.lotId ? (received.get(m.lotId)?.docNo ?? '') : '')).entries()]
          .filter(([, own]) => hasData(totalsOfStock(ctx, own)))
          .sort(([a, x], [b, y]) => x[0]!.date.localeCompare(y[0]!.date) || a.localeCompare(b));
        if (!receipts.length) continue;
        rows.push({ id: `b-${item.id}`, banner: `Mã hàng: ${item.code} · Tên hàng: ${item.name}`, cells: {} });
        for (const [docNo, own] of receipts) {
          shown.push(...own);
          const first = own[0]!.lotId ? received.get(own[0]!.lotId) : undefined;
          rows.push({ id: `r-${item.id}-${docNo}`, banner: first ? `Số phiếu nhập: ${docNo} · Ngày nhập: ${fmtDate(first.date)}` : 'Chờ hàng về (chưa có phiếu nhập)', cells: {} });
          const lotCells = (m: Movement) => ({ lotNo: m.lotNo, expiryDate: m.expiryDate, unit: item.unit, price: Math.round(m.price) });
          // Lô nhập từ trước kỳ: một dòng số tồn đầu kỳ.
          const earlier = own.filter((m) => !inPeriod(ctx)(m));
          if (earlier.length && first) {
            rows.push({ id: `o-${first.id}`, doc: first.doc, cells: { voucherNo: first.docNo, date: first.voucherDate, description: first.description, ...lotCells(first), balQty: quantityOf(earlier), balValue: valueOf(earlier) } });
          }
          rows.push(...running(ctx, own, (m) => ({ voucherNo: m.docNo, date: m.voucherDate, description: m.description, ...lotCells(m) })));
          rows.push({ id: `s-${item.id}-${docNo}`, strong: true, label: `Cộng theo phiếu nhập: ${docNo || 'chờ hàng về'}`, labelSpan: 7, cells: flows(totalsOfStock(ctx, own)) });
        }
        rows.push({ id: `s-${item.id}`, strong: true, label: `Cộng theo mã hàng: ${item.code}`, labelSpan: 7, cells: flows(totalsOfStock(ctx, receipts.flatMap(([, own]) => own))) });
      }
      if (!shown.length) return [];
      return [
        {
          id: warehouse.code,
          title: 'Sổ chi tiết vật tư, hàng hóa theo chứng từ nhập',
          subtitle: period(ctx.params),
          tables: [{ caption: `Mã kho: ${warehouse.code} · Tên kho: ${warehouse.name}`, columns, rows }],
          signDate: true,
          signs: ['Người lập', 'Kế toán trưởng', 'Giám đốc'],
        },
      ];
    }),
  );
}

/** Thẻ kho: mỗi mặt hàng một thẻ, chia theo số lô và hạn sử dụng. */
function card(ctx: Ctx): ReportResult {
  const columns: ReportColumn[] = [
    cell('stt', 'Số TT', 40),
    cell('date', 'Ngày, tháng', 74, { type: 'date' }),
    cell('inNo', 'Nhập', 80, { group: 'Số hiệu chứng từ', link: true }),
    cell('outNo', 'Xuất', 80, { group: 'Số hiệu chứng từ', link: true }),
    cell('description', 'Diễn giải', 200),
    cell('moveDate', 'Ngày nhập, xuất', 78, { type: 'date' }),
    amountCol('in', 'Nhập', 66, { group: 'Số lượng' }),
    amountCol('out', 'Xuất', 66, { group: 'Số lượng' }),
    amountCol('balance', 'Tồn', 70, { group: 'Số lượng' }),
    cell('sign', 'Ký xác nhận của kế toán', 70),
  ];
  // Không lọc kho thì hai đầu của phiếu chuyển kho triệt tiêu nhau, bỏ (như trang Tồn kho).
  const list = ctx.params.warehouseCodes.length ? ctx.list : ctx.list.filter((m) => m.type !== 'transferIn' && m.type !== 'transferOut');
  const byItem = groupBy(list, (m) => m.itemId);
  return paper(
    [...byItem.keys()].sort(codeOrder(ctx)).flatMap((id): PaperSheet[] => {
      const item = ctx.items.get(id)!;
      const own = byItem.get(id)!;
      if (!hasData(totalsOfStock(ctx, own))) return [];
      const lots = [...groupBy(own, (m) => (m.lotId ? `${m.lotNo}|${m.expiryDate ?? ''}` : '~'))].sort(([a], [b]) => (a.split('|')[1] || '9999').localeCompare(b.split('|')[1] || '9999'));
      const rows = lots.flatMap(([key, moves]): ReportRow[] => {
        const t = totalsOfStock(ctx, moves);
        if (!hasData(t)) return [];
        let balance = t.openQty;
        const first = moves[0]!;
        return [
          {
            id: `b-${key}`,
            banner: key === '~' ? 'Chờ hàng về (chưa có phiếu nhập)' : `Số lô: ${first.lotNo} · Hạn sử dụng: ${fmtDate(first.expiryDate)}`,
            cells: {},
          },
          { id: `o-${key}`, strong: true, cells: { description: 'Số tồn đầu kỳ', balance: t.openQty } },
          ...t.moves.map((m, i): ReportRow => {
            balance = round3(balance + m.inQuantity - m.outQuantity);
            const receiving = m.inQuantity !== 0;
            return {
              id: m.id,
              doc: m.doc,
              cells: { stt: String(i + 1), date: m.voucherDate, inNo: receiving ? m.docNo : '', outNo: receiving ? '' : m.docNo, description: m.description, moveDate: m.date, in: m.inQuantity, out: m.outQuantity, balance },
            };
          }),
          { id: `s-${key}`, strong: true, cells: { description: 'Cộng cuối kỳ', in: t.inQty, out: t.outQty, balance: t.closeQty } },
        ];
      });
      return [
        {
          id,
          title: 'Thẻ kho (sổ kho)',
          subtitle: period(ctx.params),
          heading: 'Tờ số .................',
          tables: [{ caption: `Tên, nhãn hiệu, quy cách vật tư: ${item.name}\nĐơn vị tính: ${item.unit}\nMã số: ${item.code}`, columns, letters: ['A', 'B', 'C', 'D', 'E', 'F', '1', '2', '3', 'G'], rows }],
          notes: ['- Sổ này có ...... trang, đánh số từ trang số 01 đến trang ......', '- Ngày mở sổ: ....................'],
          signDate: true,
          signs: ['Thủ kho', 'Kế toán trưởng', 'Giám đốc'],
        },
      ];
    }),
  );
}

export const stockReportsDb = {
  async run(id: StockReportId, params: ReportParams): Promise<ReportResult> {
    await delay();
    if (id === 'productionProgress' || id === 'productionIssue') return table([], [], { note: NO_PRODUCTION });
    const ctx = await load(params);
    switch (id) {
      case 'stockSummary':
        return clone(summary(ctx));
      case 'stockByGroup':
        return clone(byGroup(ctx));
      case 'stockMatrix':
        return clone(matrix(ctx));
      case 'stockS10':
        return clone(s10(ctx));
      case 'stockDetail':
        return clone(detail(ctx));
      case 'stockLotLedger':
        return clone(lotLedger(ctx));
      case 'stockByReceipt':
        return clone(byReceipt(ctx));
      case 'stockTransferLog':
        return clone(transferLog(ctx));
      case 'stockBranch':
        return clone(branch(ctx));
      case 'stockUninvoiced':
        return clone(await uninvoiced(ctx));
      case 'stockCard':
        return clone(card(ctx));
    }
  },
};
