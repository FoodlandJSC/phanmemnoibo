/** Mô phỏng các truy vấn báo cáo nhóm "Đơn đặt hàng" của backend. */
import {
  computeSalesOrderTotals,
  resolvePurchaseOrderStatus,
  resolveSalesOrderStatus,
  SALES_ORDER_STATUS_LABEL,
  type ID,
  type OrderReportId,
  type PaperSheet,
  type ReportColumn,
  type ReportGroup,
  type ReportParams,
  type ReportResult,
  type ReportRow,
  type SalesOrderLineInput,
} from '@foodland/shared';
import { fmtDate } from './lib/format';
import { clone, delay } from './delay';
import { inventoryDb } from './source';
import { purchaseStore } from './source';
import { blank, col, date, money, qty } from './reportColumns';
import { salesOrderStore, type StoredSalesOrder } from './source';
import { groupBy, loadSales, netOf, profitOf, sum, UNCOSTED_NOTE, type ReportContext, type SaleLine } from './salesReportData';

const table = (columns: ReportColumn[], rows: ReportRow[], note?: string): ReportResult => ({ kind: 'table', columns, groups: [{ id: 'all', rows }], note });
const ORDER_NO = col('orderNo', 'Số đơn hàng', { width: 100, link: true });
const orderDoc = (id: ID) => ({ kind: 'salesOrder' as const, id });
const round = (value: number) => Math.round(value * 1000) / 1000;
const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 10000) / 100 : 0);
const valueOf = (line: SalesOrderLineInput) => computeSalesOrderTotals([line]).payableAmount;

/** Dòng đơn kèm số đã giao, giá trị đã giao tính từ các dòng chứng từ bán trỏ về. */
function fulfil(order: StoredSalesOrder, sales: SaleLine[]) {
  return order.lines.map((line) => {
    const deliveries = sales.filter((s) => !s.isReturn && s.salesOrderLineId === line.id);
    const delivered = round((line.deliveredBefore ?? 0) + sum(deliveries, (s) => s.quantity));
    const value = valueOf(line);
    // Doanh số đã thực hiện lấy theo tỷ lệ số đã giao trên giá trị dòng đơn.
    const doneValue = line.quantity ? Math.round((value * Math.min(delivered, line.quantity)) / line.quantity) : 0;
    return { line, deliveries, delivered, left: Math.max(round(line.quantity - delivered), 0), value, doneValue };
  });
}

const statusOf = (order: StoredSalesOrder, rows: ReturnType<typeof fulfil>) =>
  resolveSalesOrderStatus(
    order.manualStatus,
    rows.map((r) => ({ quantity: r.line.quantity, deliveredQuantity: r.delivered })),
  );

/** Đơn đặt trong kỳ, chưa hủy, qua bộ lọc khách, nhân viên. */
function ordersInPeriod(ctx: ReportContext) {
  const { from, to, docIds, employeeId } = ctx.params;
  const picked = new Set(docIds);
  return salesOrderStore.orders
    .filter(
      (o) =>
        o.orderDate >= from &&
        o.orderDate <= to &&
        o.manualStatus !== 'cancelled' &&
        ctx.customerPasses(o.customerId) &&
        (!employeeId || o.salesPersonId === employeeId) &&
        (!picked.size || picked.has(o.id)),
    )
    .sort((a, b) => a.orderDate.localeCompare(b.orderDate) || a.orderNo.localeCompare(b.orderNo));
}

const deliveriesUpTo = (ctx: ReportContext) => (ctx.params.doneToPeriodEnd ? ctx.lines.filter((l) => l.postingDate <= ctx.params.to) : ctx.lines);

function progress(ctx: ReportContext): ReportResult {
  const sales = deliveriesUpTo(ctx);
  const rows = ordersInPeriod(ctx).flatMap((order) => {
    const lines = fulfil(order, sales);
    const status = SALES_ORDER_STATUS_LABEL[statusOf(order, lines)];
    return lines
      .filter((r) => ctx.itemPasses(r.line.itemId))
      .map((r): ReportRow => ({
        id: r.line.id,
        doc: orderDoc(order.id),
        cells: {
          orderDate: order.orderDate,
          orderNo: order.orderNo,
          deliveryDate: order.deliveryDate,
          customerName: order.customerName,
          itemName: r.line.itemName,
          unit: r.line.unit,
          quantity: r.line.quantity,
          delivered: r.delivered,
          left: r.left,
          value: r.value,
          doneValue: r.doneValue,
          leftValue: r.value - r.doneValue,
          status,
        },
      }));
  });
  return table(
    [
      date('orderDate', 'Ngày đơn hàng'),
      ORDER_NO,
      date('deliveryDate', 'Ngày giao hàng'),
      col('customerName', 'Tên khách hàng', { width: 200 }),
      col('itemName', 'Tên hàng', { width: 200 }),
      col('unit', 'ĐVT', { width: 60 }),
      qty('quantity', 'Số lượng đặt hàng'),
      qty('delivered', 'Số lượng đã giao'),
      qty('left', 'Số lượng còn lại'),
      money('value', 'Doanh số đặt hàng', { width: 110 }),
      money('doneValue', 'Doanh số đã thực hiện', { width: 110 }),
      money('leftValue', 'Doanh số chưa thực hiện', { width: 110 }),
      col('status', 'Tình trạng', { width: 120 }),
    ],
    rows,
  );
}

const cell = (key: string, title: string, width: number, extra: Partial<ReportColumn> = {}): ReportColumn => ({ key, title, width, ...extra });
const num = (key: string, title: string, width: number, extra: Partial<ReportColumn> = {}): ReportColumn => ({ key, title, width, type: 'number', ...extra });
const count = (key: string, title: string, width: number): ReportColumn => ({ key, title, width, type: 'quantity', blankZero: true });

/** Mỗi đơn một trang: thông tin chung, tình trạng từng mặt hàng, các lần giao. */
function progressDetail(ctx: ReportContext): ReportResult {
  const sheets = ordersInPeriod(ctx).map((order): PaperSheet => {
    const rows = fulfil(order, ctx.lines);
    const value = sum(rows, (r) => r.value);
    const done = sum(rows, (r) => r.doneValue);
    const delivered = rows.filter((r) => r.deliveries.length);
    const shipRows = delivered.flatMap((r): ReportRow[] => [
      ...r.deliveries.map((d) => ({
        id: d.lineId,
        doc: { kind: d.docKind, id: d.docId },
        cells: {
          code: d.itemCode,
          itemName: d.itemName,
          unit: d.unit,
          postingDate: d.postingDate,
          date: d.voucherDate,
          voucherNo: d.issueNo || d.number,
          quantity: d.quantity,
          price: d.unitPrice,
          amount: d.amount,
          total: d.amount - d.discount + d.vat,
        },
      })),
      { id: `${r.line.id}-sum`, strong: true, cells: { itemName: `Cộng theo mặt hàng: ${r.line.itemCode}`, quantity: r.delivered, amount: sum(r.deliveries, (d) => d.amount), total: sum(r.deliveries, (d) => d.amount - d.discount + d.vat) } },
    ]);
    const all = delivered.flatMap((r) => r.deliveries);
    shipRows.push({ id: 'total', strong: true, cells: { itemName: 'Tổng cộng', amount: sum(all, (d) => d.amount), total: sum(all, (d) => d.amount - d.discount + d.vat) } });

    return {
      id: order.id,
      title: 'Báo cáo chi tiết tình hình thực hiện đơn đặt hàng',
      subtitle: `Từ ngày ${fmtDate(ctx.params.from)} đến ngày ${fmtDate(ctx.params.to)}`,
      tables: [
        {
          caption: 'Thông tin chung',
          columns: [
            cell('orderNo', 'Số đơn hàng', 90, { link: true }),
            cell('orderDate', 'Ngày đơn hàng', 90, { type: 'date' }),
            cell('deliveryDate', 'Ngày giao hàng', 90, { type: 'date' }),
            cell('customerName', 'Khách hàng', 200),
            num('value', 'Giá trị đặt hàng', 100),
            num('done', 'Giá trị đã giao', 100),
            num('left', 'Giá trị còn lại', 100),
            num('percent', '% hoàn thành', 80, { type: 'quantity' }),
          ],
          rows: [
            {
              id: order.id,
              doc: orderDoc(order.id),
              cells: { orderNo: order.orderNo, orderDate: order.orderDate, deliveryDate: order.deliveryDate, customerName: order.customerName, value, done, left: value - done, percent: percent(done, value) },
            },
          ],
        },
        {
          caption: 'Chi tiết tình trạng của đơn đặt hàng',
          columns: [
            cell('code', 'Mã hàng', 110),
            cell('itemName', 'Tên hàng', 260),
            cell('unit', 'ĐVT', 70),
            count('quantity', 'Số lượng đặt hàng', 100),
            count('delivered', 'Số lượng đã giao', 100),
            count('left', 'Số lượng còn lại', 100),
            count('percent', '% hoàn thành', 80),
          ],
          rows: rows.map((r) => ({
            id: r.line.id,
            cells: { code: r.line.itemCode, itemName: r.line.itemName, unit: r.line.unit, quantity: r.line.quantity, delivered: r.delivered, left: r.left, percent: percent(Math.min(r.delivered, r.line.quantity), r.line.quantity) },
          })),
        },
        {
          caption: 'Chi tiết tình hình giao hàng',
          columns: [
            cell('code', 'Mã hàng', 95),
            cell('itemName', 'Tên hàng', 190),
            cell('unit', 'ĐVT', 55),
            cell('postingDate', 'Ngày hạch toán', 84, { type: 'date' }),
            cell('date', 'Ngày chứng từ', 84, { type: 'date' }),
            cell('voucherNo', 'Số chứng từ', 84, { link: true }),
            count('quantity', 'Số lượng', 66),
            num('price', 'Đơn giá', 80),
            num('amount', 'Thành tiền', 90),
            num('total', 'Tổng tiền thanh toán', 100),
          ],
          letters: ['A', 'B', 'C', 'D', 'E', 'F', '1', '2', '3', '4'],
          rows: shipRows,
        },
      ],
      signs: ['Người lập', 'Kế toán trưởng'],
    };
  });
  return { kind: 'paper', sheets };
}

/**
 * Đơn có phát sinh bán trong kỳ: dòng chứng từ bán trỏ về đơn, cùng hàng trả lại của các dòng đó. Đơn đặt từ
 * trước kỳ vẫn tính nếu giao hàng trong kỳ (như MISA).
 */
function orderSales(ctx: ReportContext) {
  const picked = new Set(ctx.params.docIds);
  const inPeriod = ctx.lines.filter((l) => l.postingDate >= ctx.params.from && l.postingDate <= ctx.params.to);
  return salesOrderStore.orders
    .filter((o) => !picked.size || picked.has(o.id))
    .map((order) => {
      const orderLines = new Set(order.lines.map((l) => l.id));
      const own = new Set(ctx.lines.filter((l) => l.salesOrderLineId && orderLines.has(l.salesOrderLineId)).map((l) => l.lineId));
      return { order, lines: inPeriod.filter((l) => (l.isReturn ? !!l.sourceLineId && own.has(l.sourceLineId) : own.has(l.lineId))) };
    })
    .filter((entry) => entry.lines.length > 0)
    .sort((a, b) => a.order.orderDate.localeCompare(b.order.orderDate) || a.order.orderNo.localeCompare(b.order.orderNo));
}

function profit(ctx: ReportContext): ReportResult {
  const rows = orderSales(ctx).map(({ order, lines }): ReportRow => {
    const totals = profitOf(lines);
    const revenue = sum(lines.filter((l) => !l.isReturn), (l) => l.amount);
    return {
      id: order.id,
      doc: orderDoc(order.id),
      cells: {
        orderNo: order.orderNo,
        orderDate: order.orderDate,
        customerName: order.customerName,
        revenue,
        reduction: revenue - totals.net,
        net: totals.net,
        cost: totals.cost,
        profit: totals.profit,
        rate: totals.rate,
      },
    };
  });
  return table(
    [
      { ...ORDER_NO, width: 90 },
      { ...date('orderDate', 'Ngày đơn hàng'), width: 88 },
      col('customerName', 'Tên khách hàng', { width: 180 }),
      money('revenue', 'Doanh thu', { width: 100 }),
      money('reduction', 'Giảm trừ doanh thu', { width: 90 }),
      money('net', 'Doanh thu thuần', { width: 100 }),
      money('cost', 'Giá nhập', { width: 100 }),
      blank('sellingExpense', 'CP bán hàng', 70),
      blank('adminExpense', 'CP quản lý', 70),
      blank('otherExpense', 'CP khác', 70),
      money('profit', 'Lợi nhuận', { width: 100 }),
      col('rate', 'Tỷ suất lợi nhuận/Doanh thu (%)', { type: 'quantity', width: 90 }),
    ],
    rows,
    UNCOSTED_NOTE,
  );
}

function profitDetail(ctx: ReportContext): ReportResult {
  const groups = orderSales(ctx).map(({ order, lines }): ReportGroup => {
    const totals = profitOf(lines);
    const byDoc = [...groupBy(lines, (l) => l.docId).values()];
    const head = (key: string, description: string, amount: number | null): ReportRow => ({ id: `${order.id}-${key}`, strong: true, cells: { description, amount } });
    const docRow = (key: string, own: SaleLine[], voucherNo: string, description: string, amount: number): ReportRow => ({
      id: `${order.id}-${key}-${own[0]!.docId}`,
      doc: { kind: own[0]!.docKind, id: own[0]!.docId },
      cells: { postingDate: own[0]!.postingDate, date: own[0]!.voucherDate, voucherNo, description, amount },
    });
    return {
      id: order.id,
      title: `Số đơn hàng: ${order.orderNo}`,
      rows: [
        head('revenue', 'DOANH THU', totals.net),
        ...byDoc.map((own) => docRow('revenue', own, own[0]!.number, own[0]!.description, sum(own, netOf))),
        head('expense', 'CHI PHÍ', totals.cost),
        head('cost', 'Giá nhập hàng bán', totals.cost),
        ...byDoc
          .map((own) => own.filter((l) => l.cost))
          .filter((own) => own.length)
          .map((own) => docRow('cost', own, own[0]!.issueNo || own[0]!.number, `Xuất kho bán hàng ${order.customerName}`, sum(own, (l) => (l.isReturn ? -(l.cost ?? 0) : (l.cost ?? 0))))),
        head('other', 'Chi phí khác', null),
        head('profit', 'LỢI NHUẬN', totals.profit),
      ],
    };
  });
  return {
    kind: 'table',
    columns: [
      date('postingDate', 'Ngày hạch toán'),
      date('date', 'Ngày chứng từ'),
      col('voucherNo', 'Số chứng từ', { width: 110, link: true }),
      col('description', 'Diễn giải', { width: 460 }),
      col('amount', 'Số tiền', { type: 'number', width: 160 }),
    ],
    groups,
    note: UNCOSTED_NOTE,
  };
}

/** Tồn kho đối chiếu với hàng khách đặt chưa giao và hàng đã đặt mua chưa nhận, chốt tại một ngày. */
function stock(ctx: ReportContext): ReportResult {
  const { to, skipCompleted } = ctx.params;
  const sales = ctx.lines.filter((l) => l.postingDate <= to);
  const ordered = salesOrderStore.orders
    .filter((o) => o.orderDate <= to && o.manualStatus !== 'cancelled' && !(skipCompleted && o.manualStatus === 'completed'))
    .flatMap((o) => fulfil(o, sales));
  const lots = inventoryDb.lots().filter((l) => l.receiptDate <= to);
  const issues = inventoryDb.issues().filter((x) => x.date <= to);
  const received = groupBy(
    purchaseStore.vouchers.filter((v) => v.postingDate <= to).flatMap((v) => v.lines),
    (l) => l.purchaseOrderLineId,
  );
  const incoming = purchaseStore.orders
    .filter((o) => o.orderDate <= to)
    .flatMap((o) => {
      const lines = o.lines.map((l) => ({ ...l, receivedQuantity: (l.receivedBefore ?? 0) + sum(received.get(l.id) ?? [], (r) => r.quantity) }));
      const status = resolvePurchaseOrderStatus(o.manualStatus, lines);
      return status === 'pending' || status === 'inProgress' ? lines : [];
    });

  const rows = [...ctx.items.values()]
    .filter((item) => (item.type === 'goods' || item.type === 'product') && ctx.itemPasses(item.id))
    .sort((a, b) => a.code.localeCompare(b.code))
    .flatMap((item): ReportRow[] => {
      const waiting = round(sum(ordered.filter((r) => r.line.itemId === item.id), (r) => r.left));
      const onHand = round(sum(lots.filter((l) => l.itemId === item.id), (l) => l.quantity) - sum(issues.filter((x) => x.itemId === item.id), (x) => x.quantity));
      const coming = round(sum(incoming.filter((l) => l.itemCode === item.code), (l) => Math.max(l.quantity - l.receivedQuantity, 0)));
      if (!waiting && !onHand && !coming) return [];
      const gap = round(waiting - onHand);
      return [{ id: item.id, cells: { code: item.code, itemName: item.name, unit: item.unit, waiting, onHand, gap, coming, need: round(gap - coming) } }];
    });
  return table(
    [
      col('code', 'Mã hàng', { width: 130 }),
      col('itemName', 'Tên hàng', { width: 280 }),
      col('unit', 'ĐVT', { width: 70 }),
      qty('waiting', 'Số lượng đặt hàng chưa giao', { width: 140 }),
      qty('onHand', 'Số lượng tồn kho', { width: 120 }),
      qty('gap', 'Chênh lệch', { width: 110, parens: true }),
      qty('coming', 'Số lượng đặt mua chưa nhận', { width: 140 }),
      qty('need', 'Số còn phải đặt mua', { width: 130, parens: true }),
    ],
    rows,
    'Chênh lệch = đặt chưa giao − tồn kho. Còn phải đặt mua = chênh lệch − đặt mua chưa nhận; số trong ngoặc là đang dư.',
  );
}

export const orderReportsDb = {
  async run(id: OrderReportId, params: ReportParams): Promise<ReportResult> {
    await delay();
    const ctx = await loadSales(params);
    switch (id) {
      case 'orderProgress':
        return clone(progress(ctx));
      case 'orderProgressDetail':
        return clone(progressDetail(ctx));
      case 'orderProfit':
        return clone(profit(ctx));
      case 'orderProfitDetail':
        return clone(profitDetail(ctx));
      case 'orderStock':
        return clone(stock(ctx));
    }
  },
};
