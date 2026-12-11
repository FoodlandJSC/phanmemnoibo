import {
  computeSalesOrderLine,
  computeSalesOrderTotals,
  computeSalesTotals,
  resolveSalesOrderStatus,
  SALES_ORDER_STATUS_LABEL,
  salesNumberOf,
  uid,
  type OpenSalesOrderLine,
  type QuoteSourceLine,
  type SalesOrder,
  type SalesOrderInput,
  type SalesOrderListParams,
  type SalesOrderVoucher,
} from '@foodland/shared';
import { clone, delay } from './delay';
import { nextNumber } from './numbering';
import { quotationStore } from './quotationStore';
import { salesOrderStore, type StoredSalesOrder } from './salesOrderStore';
import { salesStore } from './salesStore';

/**
 * Mô phỏng backend của Đơn đặt hàng. Số đã giao của dòng đơn = tổng số lượng các dòng chứng từ bán trỏ về dòng đó
 * (`sales_voucher_line.sales_order_line_id`); tình trạng và giá trị đã xuất hóa đơn cũng tính từ đó.
 */
function hydrate(order: StoredSalesOrder): SalesOrder {
  const linked = new Map<string, SalesOrderVoucher & { invoiced: boolean; amount: number }>();
  const delivered = new Map<string, number>();
  for (const voucher of salesStore.vouchers) {
    for (const line of voucher.lines) {
      if (!line.salesOrderLineId || !order.lines.some((l) => l.id === line.salesOrderLineId)) continue;
      delivered.set(line.salesOrderLineId, (delivered.get(line.salesOrderLineId) ?? 0) + line.quantity);
      const entry = linked.get(voucher.id) ?? {
        id: voucher.id,
        postingDate: voucher.postingDate,
        voucherDate: voucher.voucherDate,
        voucherNo: salesNumberOf(voucher),
        invoiceNo: voucher.invoiceNo,
        payableAmount: computeSalesTotals(voucher.lines).payableAmount,
        invoiced: voucher.withInvoice || voucher.isInvoiced,
        amount: 0,
      };
      entry.amount += line.amount - line.discountAmount + line.vatAmount;
      linked.set(voucher.id, entry);
    }
  }
  const lines = order.lines.map((l) => ({ ...l, deliveredQuantity: delivered.get(l.id) ?? 0 }));
  return {
    ...order,
    lines,
    status: resolveSalesOrderStatus(order.manualStatus, lines),
    vouchers: [...linked.values()].map(({ invoiced: _i, amount: _a, ...voucher }) => voucher),
    totalAmount: computeSalesOrderTotals(lines).payableAmount,
    invoicedAmount: [...linked.values()].filter((v) => v.invoiced).reduce((sum, v) => sum + v.amount, 0),
  };
}

function find(id: string): StoredSalesOrder {
  const found = salesOrderStore.orders.find((o) => o.id === id);
  if (!found) throw new Error('Không tìm thấy đơn đặt hàng.');
  return found;
}

const hasVoucher = (lineId: string) =>
  salesStore.vouchers.some((v) => v.lines.some((l) => l.salesOrderLineId === lineId));

function assertValid(input: SalesOrderInput, exceptId?: string) {
  const number = input.orderNo.toLowerCase();
  if (salesOrderStore.orders.some((o) => o.id !== exceptId && o.orderNo.toLowerCase() === number)) {
    throw new Error(`Số đơn hàng "${input.orderNo}" đã tồn tại.`);
  }
  if (input.deliveryDate && input.deliveryDate < input.orderDate) {
    throw new Error('Ngày giao hàng không được trước ngày đơn hàng.');
  }
  // Dòng đã có chứng từ bán thì không bỏ khỏi đơn.
  const kept = new Set(input.lines.map((l) => l.id));
  const removed = exceptId ? find(exceptId).lines.find((l) => !kept.has(l.id) && hasVoucher(l.id)) : undefined;
  if (removed) throw new Error(`${removed.itemCode}: dòng này đã có chứng từ bán tham chiếu, không bỏ khỏi đơn được.`);
}

function save(id: string, input: SalesOrderInput): SalesOrder {
  const order: StoredSalesOrder = { ...input, id, lines: input.lines.map(computeSalesOrderLine) };
  salesOrderStore.orders = [order, ...salesOrderStore.orders.filter((o) => o.id !== id)];
  return clone(hydrate(order));
}

export const salesOrdersDb = {
  /** Đơn còn hiệu lực: phần chưa giao của từng dòng, để chọn vào chứng từ bán. */
  openLines(): OpenSalesOrderLine[] {
    return salesOrderStore.orders
      .map(hydrate)
      .filter((o) => o.status === 'pending' || o.status === 'inProgress')
      .flatMap((o) =>
        o.lines
          .filter((l) => l.quantity > l.deliveredQuantity)
          .map((l) => ({
            id: l.id,
            orderId: o.id,
            orderNo: o.orderNo,
            orderDate: o.orderDate,
            customerId: o.customerId,
            customerCode: o.customerCode,
            customerName: o.customerName,
            description: o.description,
            statusLabel: SALES_ORDER_STATUS_LABEL[o.status],
            itemId: l.itemId,
            itemCode: l.itemCode,
            itemName: l.itemName,
            warehouseCode: l.warehouseCode,
            isPromotion: l.isPromotion,
            unit: l.unit,
            quantity: l.quantity - l.deliveredQuantity,
            unitPrice: l.unitPrice,
            vatRate: l.vatRate,
            discountRate: l.discountRate,
          })),
      );
  },

  /** Dòng báo giá, để lập chứng từ bán hoặc đơn đặt hàng. */
  quoteLines(): QuoteSourceLine[] {
    return quotationStore.quotes.flatMap((q) =>
      q.lines.map((l) => ({
        id: l.id,
        quoteId: q.id,
        quoteNo: q.quoteNo,
        quoteDate: q.quoteDate,
        validUntil: q.validUntil,
        description: q.note,
        currencyCode: q.currencyCode,
        customerId: q.customerId,
        customerName: q.customerName,
        itemId: l.itemId,
        itemCode: l.itemCode,
        itemName: l.itemName,
        isPromotion: l.isPromotion,
        unit: l.unit,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        vatRate: l.vatRate,
        discountRate: l.discountRate,
      })),
    );
  },

  /** Khách, vật tư đã có trên đơn đặt hàng hoặc báo giá thì không xóa được. */
  hasCustomer: (customerId: string) =>
    salesOrderStore.orders.some((o) => o.customerId === customerId) ||
    quotationStore.quotes.some((q) => q.customerId === customerId),
  hasItem: (itemId: string) =>
    salesOrderStore.orders.some((o) => o.lines.some((l) => l.itemId === itemId)) ||
    quotationStore.quotes.some((q) => q.lines.some((l) => l.itemId === itemId)),

  async list(params: SalesOrderListParams): Promise<SalesOrder[]> {
    await delay();
    return clone(
      salesOrderStore.orders
        .filter((o) => o.orderDate >= params.from && o.orderDate <= params.to)
        .map(hydrate)
        .sort((a, b) => b.orderDate.localeCompare(a.orderDate) || b.orderNo.localeCompare(a.orderNo)),
    );
  },

  async get(id: string): Promise<SalesOrder> {
    await delay(60);
    return clone(hydrate(find(id)));
  },

  async create(input: SalesOrderInput): Promise<SalesOrder> {
    await delay();
    assertValid(input);
    return save(`so-${uid()}`, input);
  },

  async update(id: string, input: SalesOrderInput): Promise<SalesOrder> {
    await delay();
    find(id);
    assertValid(input, id);
    return save(id, input);
  },

  async remove(id: string): Promise<void> {
    await delay();
    const order = find(id);
    if (order.lines.some((l) => hasVoucher(l.id))) {
      throw new Error('Đơn hàng đã có chứng từ bán tham chiếu, không xóa được.');
    }
    salesOrderStore.orders = salesOrderStore.orders.filter((o) => o.id !== id);
  },

  /** [GIẢ ĐỊNH] Số tự sinh: DDH + 4 chữ số; sửa tay được. */
  async nextNo(): Promise<string> {
    await delay(60);
    return nextNumber('DDH', 4, 0, salesOrderStore.orders.map((o) => o.orderNo));
  },

  /** Phần khách đặt chưa giao theo kho, cho trang Tồn kho. */
  openForStock() {
    return this.openLines().map((l) => ({
      id: l.id,
      orderNo: l.orderNo,
      orderDate: l.orderDate,
      customerId: l.customerId,
      itemId: l.itemId,
      warehouseCode: l.warehouseCode,
      remaining: l.quantity,
    }));
  },
};
