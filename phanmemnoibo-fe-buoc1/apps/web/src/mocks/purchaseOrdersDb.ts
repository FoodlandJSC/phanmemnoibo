import {
  computeLine,
  computeTotals,
  resolvePurchaseOrderStatus,
  uid,
  type OpenOrderLine,
  type PurchaseOrder,
  type PurchaseOrderInput,
  type PurchaseOrderListParams,
  type PurchaseOrderSummary,
} from '@foodland/shared';
import { clone, delay } from './delay';
import { purchaseStore, type StoredOrder } from './purchaseStore';

/** Gắn các số liệu tính từ chứng từ mua: số lượng nhận, chứng từ tham chiếu, tình trạng. */
function hydrate(order: StoredOrder): PurchaseOrder {
  const voucherNos = new Set<string>();
  const lines = order.lines.map((line) => {
    let receivedQuantity = 0;
    for (const voucher of purchaseStore.vouchers) {
      for (const voucherLine of voucher.lines) {
        if (voucherLine.purchaseOrderLineId !== line.id) continue;
        receivedQuantity += voucherLine.quantity;
        voucherNos.add(voucher.voucherNo);
      }
    }
    return { ...line, receivedQuantity };
  });
  return {
    ...order,
    lines,
    voucherNos: [...voucherNos],
    hasPurchaseVoucher: voucherNos.size > 0,
    status: resolvePurchaseOrderStatus(order.manualStatus, lines),
  };
}

function toSummary(order: PurchaseOrder): PurchaseOrderSummary {
  const summary: PurchaseOrderSummary & { lines?: PurchaseOrder['lines'] } = { ...order };
  delete summary.lines;
  return summary;
}

function find(id: string): StoredOrder {
  const found = purchaseStore.orders.find((o) => o.id === id);
  if (!found) throw new Error('Không tìm thấy đơn mua hàng.');
  return found;
}

function assertUniqueOrderNo(orderNo: string, exceptId?: string) {
  const duplicated = purchaseStore.orders.some(
    (o) => o.id !== exceptId && o.orderNo.toLowerCase() === orderNo.toLowerCase(),
  );
  if (duplicated) throw new Error(`Số đơn hàng "${orderNo}" đã tồn tại.`);
}

function toStored(id: string, input: PurchaseOrderInput): StoredOrder {
  const lines = input.lines.map(computeLine);
  return { ...input, id, lines, totalAmount: computeTotals(lines).payableAmount };
}

/** Phần chưa nhận của các đơn còn hiệu lực. */
function openLines(): OpenOrderLine[] {
  return purchaseStore.orders
    .map(hydrate)
    .filter((o) => o.status === 'pending' || o.status === 'inProgress')
    .flatMap((o) =>
      o.lines
        .filter((l) => l.quantity > l.receivedQuantity)
        .map((l) => ({
          id: l.id,
          orderId: o.id,
          orderNo: o.orderNo,
          orderDate: o.orderDate,
          supplierId: o.supplierId,
          supplierName: o.supplierName,
          itemCode: l.itemCode,
          itemName: l.itemName,
          unit: l.unit,
          warehouseCode: l.warehouseCode,
          quantity: l.quantity - l.receivedQuantity,
          unitPrice: l.unitPrice,
          discountRate: l.discountRate,
          vatRate: l.vatRate,
        })),
    );
}

/**
 * Dữ liệu giả trong bộ nhớ, mô phỏng backend. Tải lại trang là về dữ liệu mẫu.
 * Khi có backend thật, thay lớp gọi trong features/.../api bằng http client cùng chữ ký.
 */
export const purchaseOrdersDb = {
  /* Đối tượng, vật tư đã nằm trên chứng từ mua (đơn hoặc chứng từ) thì không xóa được. */
  hasSupplier(supplierId: string): boolean {
    return [...purchaseStore.orders, ...purchaseStore.vouchers].some((d) => d.supplierId === supplierId);
  },

  hasBuyer(employeeId: string): boolean {
    return [...purchaseStore.orders, ...purchaseStore.vouchers].some((d) => d.buyerId === employeeId);
  },

  hasItem(itemCode: string): boolean {
    return (
      purchaseStore.orders.some((o) => o.lines.some((l) => l.itemCode === itemCode)) ||
      purchaseStore.vouchers.some((v) => v.lines.some((l) => l.itemCode === itemCode))
    );
  },

  renameItem(oldCode: string, newCode: string): void {
    const rename = <T extends { itemCode: string }>(line: T) =>
      line.itemCode === oldCode ? { ...line, itemCode: newCode } : line;
    purchaseStore.orders = purchaseStore.orders.map((o) => ({ ...o, lines: o.lines.map(rename) }));
    purchaseStore.vouchers = purchaseStore.vouchers.map((v) => ({ ...v, lines: v.lines.map(rename) }));
  },

  openLines,

  /** Phần đã đặt nhà cung cấp mà chưa nhận. */
  incomingLines: openLines,

  async list(params: PurchaseOrderListParams): Promise<PurchaseOrderSummary[]> {
    await delay();
    return purchaseStore.orders
      .filter((o) => o.orderDate >= params.from && o.orderDate <= params.to)
      .map(hydrate)
      .filter((o) => !params.status || params.status === 'all' || o.status === params.status)
      .sort((a, b) => b.orderDate.localeCompare(a.orderDate) || b.orderNo.localeCompare(a.orderNo))
      .map(toSummary);
  },

  async get(id: string): Promise<PurchaseOrder> {
    await delay();
    return clone(hydrate(find(id)));
  },

  async create(input: PurchaseOrderInput): Promise<PurchaseOrder> {
    await delay();
    assertUniqueOrderNo(input.orderNo);
    const order = toStored(`po-${uid()}`, input);
    purchaseStore.orders = [order, ...purchaseStore.orders];
    return clone(hydrate(order));
  },

  async update(id: string, input: PurchaseOrderInput): Promise<PurchaseOrder> {
    await delay();
    find(id);
    assertUniqueOrderNo(input.orderNo, id);
    const order = toStored(id, input);
    purchaseStore.orders = purchaseStore.orders.map((o) => (o.id === id ? order : o));
    return clone(hydrate(order));
  },

  async remove(id: string): Promise<void> {
    await delay();
    // [GIẢ ĐỊNH] Đơn đã có chứng từ mua tham chiếu thì không cho xóa.
    if (hydrate(find(id)).hasPurchaseVoucher) {
      throw new Error('Đơn hàng đã có chứng từ mua tham chiếu, không thể xóa.');
    }
    purchaseStore.orders = purchaseStore.orders.filter((o) => o.id !== id);
  },

  async nextOrderNo(): Promise<string> {
    await delay(60);
    let max = 10000;
    for (const o of purchaseStore.orders) {
      const match = /^DMH(\d+)$/.exec(o.orderNo);
      if (match) max = Math.max(max, Number(match[1]));
    }
    return `DMH${max + 1}`;
  },
};
