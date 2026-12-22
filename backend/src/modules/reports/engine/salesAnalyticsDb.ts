import {
  codesInGroup,
  comparisonRange,
  isSalesIssued,
  salesNumberOf,
  type AccountObject,
  type BreakdownBy,
  type BreakdownRow,
  type SalesMatrix,
  type CustomerStat,
  type CustomerStatus,
  type ISODate,
  type ItemRow,
  type ItemStat,
  type OrderLine,
  type OrderStat,
  type OrderStatus,
  type PeriodTotals,
  type PurchaseLine,
  type SalesAnalyticsParams,
  type SalesOverview,
  type SalesDrill,
  type StaffStat,
  type TrendPoint,
} from '@foodland/shared';
import dayjs from './lib/dayjs';
import { ISO_DATE } from './lib/format';
import { accountObjectsDb } from './source';
import { clone, delay } from './delay';
import { deliveryStore } from './source';
import { itemCategoriesDb } from './source';
import { itemsDb } from './source';
import { partnerGroupsDb } from './source';
import { salesLineCost } from './salesCost';
import { SALES_HISTORY } from './source';
import { salesReturnStore } from './source';
import { salesDatesDb, salesStore } from './source';

/** Một dòng hàng bán (hoặc bị trả lại) đã gắn khách, nhân viên, ngày: nguồn chung của mọi con số. */
interface Fact {
  voucherId: string;
  number: string;
  lineId: string;
  date: ISODate;
  customerId: string;
  salesPersonId: string;
  itemId: string;
  quantity: number;
  /** Chưa thuế, sau chiết khấu; số âm với hàng trả lại. */
  revenue: number;
  /** Giá vốn gồm VAT, phí vận chuyển; null khi chưa xuất kho đúng lô. Số âm với hàng trả lại nhập kho. */
  cost: number | null;
  isReturn: boolean;
  status: OrderStatus;
}

interface Context {
  customers: Map<string, AccountObject>;
  employees: Map<string, AccountObject>;
  items: Map<string, ItemRow>;
  groupName: Map<string, string>;
  categoryName: Map<string, string>;
  /** Mọi dòng bán hợp lệ, không lọc gì: để biết khách mua lần đầu từ khi nào. */
  all: Fact[];
  /** Đã lọc vùng, nhóm khách, nhóm hàng, mặt hàng, khách; chưa lọc nhân viên. */
  base: Fact[];
  /** `base` thêm lọc nhân viên bán hàng (nếu có). */
  facts: Fact[];
  /** Lần mua đầu tiên của từng khách trong toàn bộ lịch sử, mọi nhân viên. */
  first: Map<string, ISODate>;
  /** Ngày bán gần nhất (đến cuối kỳ) của từng khách trong toàn bộ lịch sử. */
  last: Map<string, ISODate>;
  /** Khách có qua bộ lọc vùng và nhóm khách không. */
  customerPasses: (customer: AccountObject) => boolean;
}

const NO_REGION = 'Chưa nhập vùng';
const NO_GROUP = 'Chưa phân nhóm';
const NO_GROUP_KEY = '__none';

async function load(params: SalesAnalyticsParams): Promise<Context> {
  const [objects, itemList, groups, categories] = await Promise.all([
    accountObjectsDb.list(),
    itemsDb.list(),
    partnerGroupsDb.list(),
    itemCategoriesDb.list(),
  ]);
  const customers = new Map(objects.filter((o) => o.isCustomer).map((o) => [o.id, o]));
  const employees = new Map(objects.filter((o) => o.isEmployee).map((o) => [o.id, o]));
  const items = new Map(itemList.map((i) => [i.id, i]));
  const groupCodes = params.groupCode ? codesInGroup(groups, params.groupCode) : null;
  const categoryCodes = params.categoryCode ? codesInGroup(categories, params.categoryCode) : null;

  const all: Fact[] = [];
  const personOf = (voucherPerson: string | null, customerId: string) => voucherPerson ?? customers.get(customerId)?.salesPersonId ?? '';

  for (const order of SALES_HISTORY) {
    for (const [index, line] of order.lines.entries()) {
      all.push({
        voucherId: order.id,
        number: order.number,
        lineId: `${order.id}-${index}`,
        date: order.date,
        customerId: order.customerId,
        salesPersonId: order.salesPersonId,
        itemId: line.itemId,
        quantity: line.quantity,
        revenue: line.revenue,
        cost: line.cost,
        isReturn: false,
        status: 'delivered',
      });
    }
  }
  for (const voucher of salesStore.vouchers) {
    const status: OrderStatus = deliveryStore.records.get(voucher.id)?.deliveredAt ? 'delivered' : isSalesIssued(voucher) ? 'issued' : 'notIssued';
    for (const line of voucher.lines) {
      all.push({
        voucherId: voucher.id,
        number: salesNumberOf(voucher),
        lineId: line.id,
        date: voucher.postingDate,
        customerId: voucher.customerId,
        salesPersonId: personOf(voucher.salesPersonId, voucher.customerId),
        itemId: line.itemId,
        quantity: line.quantity,
        revenue: line.amount - line.discountAmount,
          cost: salesLineCost(line, items.get(line.itemId)?.type === 'service'),
        isReturn: false,
        status,
      });
    }
  }
  for (const doc of salesReturnStore.returns) {
    for (const line of doc.lines) {
      all.push({
        voucherId: doc.id,
        number: doc.debitNo || doc.cashNo,
        lineId: line.id,
        date: doc.postingDate,
        customerId: doc.customerId,
        salesPersonId: personOf(doc.salesPersonId, doc.customerId),
        itemId: line.itemId,
        quantity: -line.quantity,
        revenue: -(line.amount - line.discountAmount),
        // Hàng trả lại không nhập kho thì giá vốn không lấy lại được (0).
        cost: doc.isStockIn ? -line.costAmount : 0,
        isReturn: true,
        status: 'delivered',
      });
    }
  }

  const customerPasses = (customer: AccountObject) => {
    if (params.region !== undefined && params.region !== '' && (customer.region || NO_REGION) !== params.region) return false;
    if (groupCodes && !customer.groupCodes.some((code) => groupCodes.has(code))) return false;
    if (params.groupCodeExact !== undefined && (customer.groupCodes[0] ?? NO_GROUP_KEY) !== params.groupCodeExact) return false;
    return true;
  };
  const valid = all.filter((fact) => customers.has(fact.customerId) && items.has(fact.itemId));
  const base = valid.filter((fact) => {
    const customer = customers.get(fact.customerId)!;
    const item = items.get(fact.itemId)!;
    if (!customerPasses(customer)) return false;
    if (categoryCodes && !item.categoryCodes.some((code) => categoryCodes.has(code))) return false;
    if (params.itemId && fact.itemId !== params.itemId) return false;
    if (params.customerId && fact.customerId !== params.customerId) return false;
    return true;
  });
  // Lịch sử bán không nạp hết (chỉ nạp kỳ đang xem và kỳ so sánh): ngày đầu, ngày cuối của khách lấy từ SQL.
  const { first, last } = salesDatesDb.get();
  return {
    customers,
    employees,
    items,
    groupName: new Map(groups.map((g) => [g.code, g.name])),
    categoryName: new Map(categories.map((c) => [c.code, c.name])),
    all: valid,
    base,
    facts: params.salesPersonId ? base.filter((f) => f.salesPersonId === params.salesPersonId) : base,
    first,
    last,
    customerPasses,
  };
}

/** Kỳ so sánh: liền trước hoặc cùng kỳ năm trước, theo lựa chọn. */
function previousRange({ from, to, compare }: SalesAnalyticsParams): [ISODate, ISODate] {
  return comparisonRange(from, to, compare);
}

function sales(facts: Fact[]) {
  return facts.filter((f) => !f.isReturn);
}
const within = (facts: Fact[], from: ISODate, to: ISODate) => facts.filter((f) => f.date >= from && f.date <= to);
const sum = (facts: Fact[], of: (f: Fact) => number) => facts.reduce((total, f) => total + of(f), 0);
function groupBy<T, K>(list: T[], keyOf: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of list) {
    const key = keyOf(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return groups;
}
const distinct = (facts: Fact[], of: (f: Fact) => string) => new Set(facts.map(of)).size;

/** Lợi nhuận = giá bán − giá nhập trên các dòng đã có giá nhập, gồm cả hàng trả lại; null khi không dòng nào có. */
function profitOf(facts: Fact[]): number | null {
  const costed = facts.filter((f) => f.cost !== null);
  return costed.length ? sum(costed, (f) => f.revenue - (f.cost ?? 0)) : null;
}

/** Giá nhập (giá vốn) của hàng đã bán, chỉ các dòng đã xuất kho đúng lô; null khi không dòng nào có. */
function costOf(facts: Fact[]): number | null {
  const costed = facts.filter((f) => f.cost !== null);
  return costed.length ? sum(costed, (f) => f.cost ?? 0) : null;
}

/** Giá bán bình quân = doanh thu / số lượng (đã trừ hàng trả lại); null khi số lượng bằng 0. */
function avgPriceOf(facts: Fact[]): number | null {
  const quantity = sum(facts, (f) => f.quantity);
  return quantity !== 0 ? sum(facts, (f) => f.revenue) / quantity : null;
}

/** Giá nhập bình quân = tổng giá nhập / số lượng của các dòng đã có giá nhập; null khi chưa có. */
function avgCostOf(facts: Fact[]): number | null {
  const costed = facts.filter((f) => f.cost !== null);
  const quantity = sum(costed, (f) => f.quantity);
  return costed.length && quantity !== 0 ? sum(costed, (f) => f.cost ?? 0) / quantity : null;
}

function totals(facts: Fact[]): PeriodTotals {
  const sold = sales(facts);
  return {
    revenue: sum(facts, (f) => f.revenue),
    quantity: sum(facts, (f) => f.quantity),
    orders: distinct(sold, (f) => f.voucherId),
    customers: distinct(sold, (f) => f.customerId),
    itemKinds: distinct(sold, (f) => f.itemId),
    profit: profitOf(facts),
  };
}

/**
 * Khách mới = khách mới được thêm vào dữ liệu khách hàng trong kỳ (không phải khách mua lần đầu trong kỳ).
 * Xem theo một nhân viên (`person`): khách mới của nhân viên là khách mới thêm và nằm trong danh sách phụ trách của họ.
 */
function isNewCustomer(customer: AccountObject, { from, to }: SalesAnalyticsParams, person?: string): boolean {
  return customer.createdDate >= from && customer.createdDate <= to && (!person || customer.salesPersonId === person);
}

/**
 * Danh sách phụ trách của nhân viên tại đầu kỳ: khách giao cho họ và đã có trong danh mục từ trước kỳ. Khách mới thêm
 * trong kỳ chưa nằm trong danh sách này, đến kỳ sau mới thành khách phụ trách.
 */
function isAssigned(customer: AccountObject, person: string | undefined, from: ISODate): boolean {
  return Boolean(person) && customer.salesPersonId === person && customer.createdDate < from;
}

/** `boughtAny`: khách có mua trong kỳ, bất kể nhân viên nào bán. */
function statusOf(
  customer: AccountObject,
  inCurrent: Set<string>,
  inPrevious: Set<string>,
  boughtAny: Set<string>,
  first: Map<string, ISODate>,
  params: SalesAnalyticsParams,
): CustomerStatus {
  if (isNewCustomer(customer, params, params.salesPersonId)) return 'new';
  if (inCurrent.has(customer.id)) {
    return params.salesPersonId && !isAssigned(customer, params.salesPersonId, params.from) ? 'outside' : 'bought';
  }
  if (isAssigned(customer, params.salesPersonId, params.from) && boughtAny.has(customer.id)) return 'other';
  if (inPrevious.has(customer.id)) return 'lost';
  return first.has(customer.id) ? 'idle' : 'never';
}

function bucketOf(date: ISODate, unit: 'day' | 'week' | 'month'): { key: string; label: string } {
  const d = dayjs(date);
  if (unit === 'day') return { key: date, label: d.format('DD/MM') };
  if (unit === 'week') {
    const start = d.startOf('week');
    return { key: start.format(ISO_DATE), label: start.format('DD/MM') };
  }
  return { key: d.format('YYYY-MM'), label: d.format('MM/YYYY') };
}

function trendOf(facts: Fact[], from: ISODate, to: ISODate): { unit: 'day' | 'week' | 'month'; points: TrendPoint[] } {
  const days = dayjs(to).diff(dayjs(from), 'day') + 1;
  const unit = days <= 31 ? 'day' : days <= 140 ? 'week' : 'month';
  const points = new Map<string, TrendPoint>();
  // Đi từng ngày, các ngày cùng tuần hoặc tháng gộp vào một cột.
  for (let d = dayjs(from); !d.isAfter(dayjs(to)); d = d.add(1, 'day')) {
    const { key, label } = bucketOf(d.format(ISO_DATE), unit);
    points.set(key, { key, label, revenue: 0, orders: 0 });
  }
  const orderSeen = new Set<string>();
  for (const f of within(facts, from, to)) {
    const { key } = bucketOf(f.date, unit);
    const point = points.get(key);
    if (!point) continue;
    point.revenue += f.revenue;
    if (!f.isReturn && !orderSeen.has(f.voucherId)) {
      orderSeen.add(f.voucherId);
      point.orders += 1;
    }
  }
  return { unit, points: [...points.values()] };
}

/**
 * Thống kê theo khách. Mặc định gồm khách có mua ở kỳ này hoặc kỳ so sánh;
 * `includeAssigned` thêm mọi khách đang giao cho nhân viên (kể cả chưa mua, để thấy ai không phát sinh đơn).
 */
function customerStats(ctx: Context, params: SalesAnalyticsParams, includeAssigned = false): CustomerStat[] {
  const [prevFrom, prevTo] = previousRange(params);
  const current = within(ctx.facts, params.from, params.to);
  const previous = within(ctx.facts, prevFrom, prevTo);
  const inCurrent = new Set(sales(current).map((f) => f.customerId));
  const inPrevious = new Set(sales(previous).map((f) => f.customerId));
  const boughtAny = new Set(sales(within(ctx.base, params.from, params.to)).map((f) => f.customerId));
  const end = dayjs(params.to).isAfter(dayjs()) ? dayjs() : dayjs(params.to);
  const ids = new Set([...inCurrent, ...inPrevious]);
  for (const customer of ctx.customers.values()) {
    if (!ctx.customerPasses(customer)) continue;
    // Danh sách phụ trách của nhân viên (kể cả khách chưa mua).
    if (includeAssigned && isAssigned(customer, params.salesPersonId, params.from)) ids.add(customer.id);
    // Khách mới thêm trong kỳ hiện cả khi chưa mua gì (không áp khi đang lọc theo mặt hàng hoặc khách).
    if (!params.itemId && !params.customerId && !params.categoryCode && isNewCustomer(customer, params, params.salesPersonId)) ids.add(customer.id);
  }
  const lastOf = (rows: Fact[], id: string) =>
    sales(rows)
      .filter((f) => f.customerId === id && f.date <= params.to)
      .map((f) => f.date)
      .sort()
      .slice(-1)[0] ?? '';

  return [...ids].flatMap((id): CustomerStat[] => {
    const customer = ctx.customers.get(id);
    if (!customer) return [];
    const mine = current.filter((f) => f.customerId === id);
    const bought = sales(mine);
    const lastDate = lastOf(ctx.facts, id) || (ctx.last.get(id) ?? '');
    const groupCode = customer.groupCodes[0];
    return [
      {
        customerId: id,
        code: customer.code,
        name: customer.name,
        groupName: groupCode ? (ctx.groupName.get(groupCode) ?? groupCode) : NO_GROUP,
        region: customer.region || NO_REGION,
        salesPersonName: ctx.employees.get(customer.salesPersonId ?? '')?.name ?? '',
        orders: distinct(bought, (f) => f.voucherId),
        quantity: sum(mine, (f) => f.quantity),
        revenue: sum(mine, (f) => f.revenue),
        prevRevenue: sum(
          previous.filter((f) => f.customerId === id),
          (f) => f.revenue,
        ),
        profit: profitOf(mine),
        cost: costOf(mine),
        itemKinds: distinct(bought, (f) => f.itemId),
        createdDate: customer.createdDate,
        assigned: isAssigned(customer, params.salesPersonId, params.from),
        firstDate: ctx.first.get(id) ?? '',
        lastDate,
        daysSince: lastDate ? Math.max(end.diff(dayjs(lastDate), 'day'), 0) : null,
        status: statusOf(customer, inCurrent, inPrevious, boughtAny, ctx.first, params),
      },
    ];
  });
}

/** Mọi mặt hàng có bán ở kỳ này hoặc kỳ so sánh. */
function itemStats(ctx: Context, params: SalesAnalyticsParams): ItemStat[] {
  const [prevFrom, prevTo] = previousRange(params);
  const current = within(ctx.facts, params.from, params.to);
  const previous = within(ctx.facts, prevFrom, prevTo);
  const ids = new Set([...sales(current), ...sales(previous)].map((f) => f.itemId));
  const stats = [...ids]
    .flatMap((itemId): ItemStat[] => {
      const item = ctx.items.get(itemId);
      if (!item) return [];
      const rows = current.filter((f) => f.itemId === itemId);
      const prevRows = previous.filter((f) => f.itemId === itemId);
      const sold = sales(rows);
      const category = item.categoryCodes[0];
      return [
        {
          itemId,
          code: item.code,
          name: item.name,
          unit: item.unit,
          categoryName: category ? (ctx.categoryName.get(category) ?? category) : '',
          quantity: sum(rows, (f) => f.quantity),
          prevQuantity: sum(prevRows, (f) => f.quantity),
          revenue: sum(rows, (f) => f.revenue),
          prevRevenue: sum(prevRows, (f) => f.revenue),
          profit: profitOf(rows),
          prevProfit: profitOf(prevRows),
          cost: costOf(rows),
          prevCost: costOf(prevRows),
          avgPrice: avgPriceOf(rows),
          prevAvgPrice: avgPriceOf(prevRows),
          avgCost: avgCostOf(rows),
          prevAvgCost: avgCostOf(prevRows),
          uncostedRevenue: sum(rows.filter((f) => f.cost === null), (f) => f.revenue),
          bcg: null,
          orders: distinct(sold, (f) => f.voucherId),
          customers: distinct(sold, (f) => f.customerId),
          lastDate: sales([...rows, ...prevRows]).map((f) => f.date).sort().slice(-1)[0] ?? '',
        },
      ];
    })
    .sort((a, b) => b.revenue - a.revenue);
  return classifyItems(stats);
}

/** Phần trăm mặt hàng đứng đầu về lợi nhuận được coi là "lợi nhuận cao". */
const BCG_TOP_SHARE = 0.2;

/**
 * Phân loại mặt hàng kiểu ma trận BCG theo lợi nhuận `[XÁC NHẬN 18/12/2026: tính theo lợi nhuận; ngưỡng là đề xuất]`.
 * Cao = nằm trong 20% mặt hàng lợi nhuận lớn nhất kỳ (và lợi nhuận > 0); tăng = lợi nhuận kỳ này lớn hơn kỳ so sánh.
 * Sản phẩm lãi cao (ngôi sao): cao và tăng. Sản phẩm bán đều (bò sữa): cao, không tăng. Sản phẩm đang tăng trưởng (dấu hỏi): thấp và tăng. Sản phẩm không bán được / lãi thấp / bán ít (chó mực): thấp, không tăng.
 * Mặt hàng chưa dòng nào có giá nhập (ở cả hai kỳ) thì chưa phân loại được, để null.
 */
export function classifyItems(stats: ItemStat[]): ItemStat[] {
  const known = stats.filter((s) => s.profit !== null || s.prevProfit !== null);
  const ranked = [...known].sort((a, b) => (b.profit ?? 0) - (a.profit ?? 0));
  const topCount = Math.max(1, Math.ceil(ranked.length * BCG_TOP_SHARE));
  const high = new Set(ranked.slice(0, topCount).filter((s) => (s.profit ?? 0) > 0).map((s) => s.itemId));
  const knownIds = new Set(known.map((s) => s.itemId));
  return stats.map((s) => {
    if (!knownIds.has(s.itemId)) return s;
    const grows = (s.profit ?? 0) > (s.prevProfit ?? 0);
    const bcg = high.has(s.itemId) ? (grows ? 'star' : 'cow') : grows ? 'question' : 'dog';
    return { ...s, bcg };
  });
}

function orderStats(ctx: Context, facts: Fact[]): OrderStat[] {
  const byVoucher = groupBy(sales(facts), (f) => f.voucherId);
  return [...byVoucher]
    .map(([voucherId, rows]): OrderStat => {
      const first = rows[0]!;
      return {
        voucherId,
        isVoucher: !voucherId.startsWith('hist-'),
        number: first.number,
        date: first.date,
        customerName: ctx.customers.get(first.customerId)?.name ?? '',
        salesPersonName: ctx.employees.get(first.salesPersonId)?.name ?? '',
        itemKinds: distinct(rows, (f) => f.itemId),
        quantity: sum(rows, (f) => f.quantity),
        revenue: sum(rows, (f) => f.revenue),
        profit: profitOf(rows),
        status: first.status,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number));
}

/**
 * Số khách mới, số khách không mua trong kỳ và doanh thu kỳ so sánh của nhóm khách đó.
 * Khách mới: xem `isNewCustomer`. Toàn công ty: khách không mua = có mua ở kỳ so sánh mà kỳ này không mua.
 * Với một nhân viên (`person`): khách trong danh sách phụ trách mà kỳ này không mua gì (của bất kỳ nhân viên nào).
 */
function customerCounts(ctx: Context, facts: Fact[], params: SalesAnalyticsParams, person?: string) {
  const [prevFrom, prevTo] = previousRange(params);
  const boughtAny = new Set(sales(within(ctx.base, params.from, params.to)).map((f) => f.customerId));
  const previous = within(facts, prevFrom, prevTo);
  const inactive = new Set(person ? [] : sales(previous).map((f) => f.customerId).filter((id) => !boughtAny.has(id)));
  let newCustomers = 0;
  for (const customer of ctx.customers.values()) {
    if (!ctx.customerPasses(customer)) continue;
    if (isNewCustomer(customer, params, person)) {
      newCustomers += 1;
      inactive.delete(customer.id);
    } else if (isAssigned(customer, person, params.from) && !boughtAny.has(customer.id)) {
      inactive.add(customer.id);
    }
  }
  return {
    newCustomers,
    inactiveCustomers: inactive.size,
    lostRevenue: sum(
      previous.filter((f) => inactive.has(f.customerId)),
      (f) => f.revenue,
    ),
  };
}

export const salesAnalyticsDb = {
  async overview(params: SalesAnalyticsParams): Promise<SalesOverview> {
    await delay(60);
    const ctx = await load(params);
    const [prevFrom, prevTo] = previousRange(params);
    const counts = customerCounts(ctx, ctx.facts, params, params.salesPersonId);
    const trend = trendOf(ctx.facts, params.from, params.to);
    return clone({
      current: totals(within(ctx.facts, params.from, params.to)),
      previous: totals(within(ctx.facts, prevFrom, prevTo)),
      previousFrom: prevFrom,
      previousTo: prevTo,
      ...counts,
      trendUnit: trend.unit,
      trend: trend.points,
    });
  },

  /** Doanh thu, giá vốn theo tháng; `uncosted` là doanh thu của dòng chưa có giá vốn. */
  async monthly(params: SalesAnalyticsParams): Promise<{ month: string; revenue: number; cogs: number; uncosted: number }[]> {
    await delay(60);
    const ctx = await load(params);
    return [...groupBy(within(ctx.facts, params.from, params.to), (f) => f.date.slice(0, 7))].map(([month, facts]) => ({
      month,
      revenue: sum(facts, (f) => f.revenue),
      cogs: sum(facts, (f) => f.cost ?? 0),
      uncosted: sum(sales(facts).filter((f) => f.cost === null), (f) => f.revenue),
    }));
  },

  async items(params: SalesAnalyticsParams): Promise<ItemStat[]> {
    await delay(60);
    const ctx = await load(params);
    return clone(itemStats(ctx, params));
  },

  async customers(params: SalesAnalyticsParams): Promise<CustomerStat[]> {
    await delay(60);
    const ctx = await load(params);
    return clone(customerStats(ctx, params));
  },

  async breakdown(params: SalesAnalyticsParams, by: BreakdownBy): Promise<BreakdownRow[]> {
    await delay(60);
    const ctx = await load(params);
    const [prevFrom, prevTo] = previousRange(params);
    const current = within(ctx.facts, params.from, params.to);
    const previous = within(ctx.facts, prevFrom, prevTo);
    // Vùng: khóa là tên vùng. Kênh: khóa là mã nhóm khách (hai nhóm trùng tên vẫn tách riêng).
    const keyOf = (f: Fact): string => {
      const customer = ctx.customers.get(f.customerId);
      if (by === 'region') return customer?.region || NO_REGION;
      return customer?.groupCodes[0] ?? NO_GROUP_KEY;
    };
    const keys = new Set([...current, ...previous].map(keyOf));
    return clone(
      [...keys]
        .map((key): BreakdownRow => {
          const mine = current.filter((f) => keyOf(f) === key);
          const sold = sales(mine);
          const byItem = [...groupBy(mine, (f) => f.itemId)].map(([id, rows]) => ({ id, revenue: sum(rows, (f) => f.revenue) }));
          const top = byItem.sort((a, b) => b.revenue - a.revenue)[0];
          return {
            key,
            label: by === 'region' ? key : key === NO_GROUP_KEY ? NO_GROUP : (ctx.groupName.get(key) ?? key),
            groupCode: by === 'channel' ? key : '',
            customers: distinct(sold, (f) => f.customerId),
            orders: distinct(sold, (f) => f.voucherId),
            quantity: sum(mine, (f) => f.quantity),
            revenue: sum(mine, (f) => f.revenue),
            prevRevenue: sum(previous.filter((f) => keyOf(f) === key), (f) => f.revenue),
            profit: profitOf(mine),
            cost: costOf(mine),
            topItem: top ? (ctx.items.get(top.id)?.name ?? '') : '',
          };
        })
        .sort((a, b) => b.revenue - a.revenue),
    );
  },

  /** Doanh thu theo vùng (hoặc kênh) và nhóm hàng của kỳ đang xem. */
  async matrix(params: SalesAnalyticsParams, by: BreakdownBy): Promise<SalesMatrix> {
    await delay(60);
    const ctx = await load(params);
    const OTHER = '__other__';
    const mine = within(ctx.facts, params.from, params.to);
    const rowOf = (f: Fact): string => {
      const customer = ctx.customers.get(f.customerId);
      return by === 'region' ? customer?.region || NO_REGION : (customer?.groupCodes[0] ?? NO_GROUP_KEY);
    };
    const colOf = (f: Fact): string => ctx.items.get(f.itemId)?.categoryCodes[0] ?? '';
    const rowLabel = (key: string) => (by === 'region' ? key : key === NO_GROUP_KEY ? NO_GROUP : (ctx.groupName.get(key) ?? key));
    const colLabel = (key: string) => (key ? (ctx.categoryName.get(key) ?? key) : 'Chưa phân nhóm hàng');
    const top = (keyOf: (f: Fact) => string, limit: number) =>
      [...groupBy(mine, keyOf)]
        .map(([key, rows]) => ({ key, revenue: sum(rows, (f) => f.revenue) }))
        .filter((x) => x.revenue > 0)
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, limit);
    const rowKeys = new Set(top(rowOf, 12).map((x) => x.key));
    const colKeys = new Set(top(colOf, 10).map((x) => x.key));
    const rowId = (f: Fact) => (rowKeys.has(rowOf(f)) ? rowOf(f) : OTHER);
    const colId = (f: Fact) => (colKeys.has(colOf(f)) ? colOf(f) : OTHER);
    const axis = (keyOf: (f: Fact) => string, label: (key: string) => string) =>
      [...groupBy(mine, keyOf)]
        .map(([key, rows]) => ({ key, label: key === OTHER ? 'Khác' : label(key), revenue: sum(rows, (f) => f.revenue) }))
        .filter((x) => x.revenue > 0 || x.key === OTHER)
        .sort((a, b) => (a.key === OTHER ? 1 : b.key === OTHER ? -1 : b.revenue - a.revenue));
    const cells = [...groupBy(mine, (f) => `${rowId(f)}\u0000${colId(f)}`)].map(([key, rows]) => {
      const [row, col] = key.split('\u0000') as [string, string];
      const sold = sales(rows);
      return { row, col, revenue: sum(rows, (f) => f.revenue), quantity: sum(rows, (f) => f.quantity), customers: distinct(sold, (f) => f.customerId), orders: distinct(sold, (f) => f.voucherId) };
    });
    return clone({ rows: axis(rowId, rowLabel), cols: axis(colId, colLabel), cells });
  },

  async staff(params: SalesAnalyticsParams): Promise<StaffStat[]> {
    await delay(60);
    const ctx = await load({ ...params, salesPersonId: undefined });
    const [prevFrom, prevTo] = previousRange(params);
    const owned = [...ctx.customers.values()].filter((c) => c.salesPersonId && ctx.customerPasses(c));
    const assigned = owned.filter((c) => c.createdDate < params.from);
    const people = new Set([
      ...sales([...within(ctx.base, params.from, params.to), ...within(ctx.base, prevFrom, prevTo)]).map((f) => f.salesPersonId),
      ...owned.map((c) => c.salesPersonId as string),
    ]);
    return clone(
      [...people]
        .map((id): StaffStat => {
          const mine = ctx.base.filter((f) => f.salesPersonId === id);
          const current = totals(within(mine, params.from, params.to));
          const counts = customerCounts(ctx, mine, params, id);
          const employee = ctx.employees.get(id);
          return {
            salesPersonId: id,
            code: employee?.code ?? '',
            name: employee?.name ?? '(Chưa rõ nhân viên)',
            revenue: current.revenue,
            prevRevenue: totals(within(mine, prevFrom, prevTo)).revenue,
            profit: current.profit,
            orders: current.orders,
            customers: current.customers,
            newCustomers: counts.newCustomers,
            inactiveCustomers: counts.inactiveCustomers,
            lostRevenue: counts.lostRevenue,
            itemKinds: current.itemKinds,
            assignedCustomers: assigned.filter((c) => c.salesPersonId === id).length,
          };
        })
        .sort((a, b) => b.revenue - a.revenue),
    );
  },

  /**
   * Khách, mặt hàng, đơn của bộ lọc hiện tại (một vùng, một kênh, một mặt hàng, một nhân viên...).
   * `includeAssigned`: thêm khách đang giao cho nhân viên nhưng chưa mua.
   */
  async detail(params: SalesAnalyticsParams, includeAssigned = false): Promise<SalesDrill> {
    await delay(60);
    const ctx = await load(params);
    return clone({
      customers: customerStats(ctx, params, includeAssigned),
      items: itemStats(ctx, params),
      orders: orderStats(ctx, within(ctx.facts, params.from, params.to)),
    });
  },

  /** Các dòng hàng của một đơn bán (chứng từ thật hoặc đơn lịch sử mẫu). */
  async orderLines(voucherId: string): Promise<OrderLine[]> {
    await delay(60);
    const ctx = await load({ from: '0001-01-01', to: '9999-12-31' });
    return clone(
      sales(ctx.all)
        .filter((f) => f.voucherId === voucherId)
        .map((f): OrderLine => {
          const item = ctx.items.get(f.itemId);
          return {
            id: f.lineId,
            itemCode: item?.code ?? '',
            itemName: item?.name ?? '',
            unit: item?.unit ?? '',
            quantity: f.quantity,
            unitPrice: f.quantity ? Math.round(f.revenue / f.quantity) : 0,
            revenue: f.revenue,
          };
        }),
    );
  },

  /** Khách đã mua những gì trong khoảng thời gian đã chọn (không lọc theo nhóm hàng). */
  async customerHistory(customerId: string, from: ISODate, to: ISODate): Promise<PurchaseLine[]> {
    await delay(60);
    const ctx = await load({ from, to });
    return clone(
      within(ctx.facts, from, to)
        .filter((f) => f.customerId === customerId)
        .map((f): PurchaseLine => {
          const item = ctx.items.get(f.itemId);
          return {
            id: f.lineId,
            date: f.date,
            number: f.number,
            itemCode: item?.code ?? '',
            itemName: item?.name ?? '',
            unit: item?.unit ?? '',
            quantity: f.quantity,
            revenue: f.revenue,
            isReturn: f.isReturn,
          };
        })
        .sort((a, b) => b.date.localeCompare(a.date)),
    );
  },
};
