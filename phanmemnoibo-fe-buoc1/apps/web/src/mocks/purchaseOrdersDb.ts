import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import {
  computeLine,
  computeTotals,
  uid,
  PAYMENT_TERMS,
  resolvePurchaseOrderStatus,
  type PurchaseOrder,
  type PurchaseOrderInput,
  type PurchaseOrderLine,
  type PurchaseOrderListParams,
  type PurchaseOrderManualStatus,
  type PurchaseOrderSummary,
} from '@foodland/shared';
import { EMPLOYEES_SEED, ITEMS_SEED, SUPPLIERS_SEED, WAREHOUSES_SEED } from './catalogSeed';
import { clone, delay } from './delay';
import { mulberry32, pick } from './random';

const ORDER_COUNT = 90;

function seedOrders(): PurchaseOrder[] {
  const rnd = mulberry32(20261120);
  const today = dayjs();
  const result: PurchaseOrder[] = [];

  for (let i = 0; i < ORDER_COUNT; i++) {
    const supplier = pick(rnd, SUPPLIERS_SEED);
    const roll = rnd();
    const manualStatus: PurchaseOrderManualStatus | null = roll > 0.85 ? 'inProgress' : roll > 0.8 ? 'cancelled' : null;
    // Giả lập việc đã có chứng từ mua tham chiếu tới đơn (chưa có mock chứng từ mua).
    const hasPurchaseVoucher = manualStatus === 'inProgress' || (manualStatus === null && roll > 0.3);
    const warehouse = pick(rnd, WAREHOUSES_SEED);
    const term = pick(rnd, PAYMENT_TERMS);
    const buyer = pick(rnd, EMPLOYEES_SEED);
    const lineCount = 1 + Math.floor(rnd() * 4);
    const orderDate = today.subtract(Math.floor(i * 1.3), 'day');

    const lines: PurchaseOrderLine[] = Array.from({ length: lineCount }, (_, k) => {
      const item = pick(rnd, ITEMS_SEED);
      const quantity = 5 + Math.floor(rnd() * 95);
      return computeLine({
        id: `pol-${i}-${k}`,
        itemCode: item.code,
        itemName: item.name,
        specCode: '',
        unit: item.unit,
        quantity,
        receivedQuantity: !hasPurchaseVoucher ? 0 : manualStatus === 'inProgress' ? Math.floor(quantity / 2) : quantity,
        unitPriceAfterTax: 0,
        unitPrice: item.purchasePrice,
        amount: 0,
        discountRate: rnd() > 0.8 ? 2 : 0,
        discountAmount: 0,
        vatRate: item.vatRate ?? 0,
        vatAmount: 0,
        warehouseCode: warehouse.code,
        expectedDate: orderDate.add(3, 'day').format(ISO_DATE),
      });
    });

    result.push({
      id: `po-${i}`,
      orderNo: `DMH${10000 + ORDER_COUNT - i}`,
      orderDate: orderDate.format(ISO_DATE),
      deliveryDate: orderDate.add(3, 'day').format(ISO_DATE),
      supplierId: supplier.id,
      supplierCode: supplier.code,
      supplierName: supplier.name,
      supplierAddress: supplier.address,
      supplierTaxCode: supplier.taxCode,
      description: `Mua hàng từ ${supplier.name}`,
      buyerId: buyer.id,
      paymentTerm: term.code,
      creditDays: term.creditDays,
      currencyCode: 'VND',
      exchangeRate: 1,
      deliveryPlace: '',
      otherTerms: '',
      cukcukNo: '',
      manualStatus,
      hasPurchaseVoucher,
      status: resolvePurchaseOrderStatus(manualStatus, hasPurchaseVoucher),
      totalAmount: computeTotals(lines).payableAmount,
      lines,
    });
  }
  return result;
}

let orders: PurchaseOrder[] = seedOrders();

function toSummary(order: PurchaseOrder): PurchaseOrderSummary {
  const summary: PurchaseOrderSummary & { lines?: PurchaseOrderLine[] } = { ...order };
  delete summary.lines;
  return summary;
}

function assertUniqueOrderNo(orderNo: string, exceptId?: string) {
  const duplicated = orders.some(
    (o) => o.id !== exceptId && o.orderNo.toLowerCase() === orderNo.toLowerCase(),
  );
  if (duplicated) throw new Error(`Số đơn hàng "${orderNo}" đã tồn tại.`);
}

/**
 * Dữ liệu giả trong bộ nhớ, mô phỏng backend. Tải lại trang là về dữ liệu mẫu.
 * Khi có backend thật, thay lớp gọi trong features/.../api bằng http client cùng chữ ký.
 */
export const purchaseOrdersDb = {
  /** Nhà cung cấp đã có đơn mua chưa (để chặn xóa trong danh mục). */
  hasSupplier(supplierId: string): boolean {
    return orders.some((o) => o.supplierId === supplierId);
  },

  hasItem(itemCode: string): boolean {
    return orders.some((o) => o.lines.some((l) => l.itemCode === itemCode));
  },

  renameItem(oldCode: string, newCode: string): void {
    orders = orders.map((o) => ({
      ...o,
      lines: o.lines.map((l) => (l.itemCode === oldCode ? { ...l, itemCode: newCode } : l)),
    }));
  },

  async list(params: PurchaseOrderListParams): Promise<PurchaseOrderSummary[]> {
    await delay();
    return orders
      .filter(
        (o) =>
          o.orderDate >= params.from &&
          o.orderDate <= params.to &&
          (!params.status || params.status === 'all' || o.status === params.status),
      )
      .sort((a, b) => b.orderDate.localeCompare(a.orderDate) || b.orderNo.localeCompare(a.orderNo))
      .map(toSummary);
  },

  async get(id: string): Promise<PurchaseOrder> {
    await delay();
    const found = orders.find((o) => o.id === id);
    if (!found) throw new Error('Không tìm thấy đơn mua hàng.');
    return clone(found);
  },

  async create(input: PurchaseOrderInput): Promise<PurchaseOrder> {
    await delay();
    assertUniqueOrderNo(input.orderNo);
    const lines = input.lines.map(computeLine);
    const order: PurchaseOrder = {
      ...input,
      id: `po-${uid()}`,
      lines,
      hasPurchaseVoucher: false,
      status: resolvePurchaseOrderStatus(input.manualStatus, false),
      totalAmount: computeTotals(lines).payableAmount,
    };
    orders = [order, ...orders];
    return clone(order);
  },

  async update(id: string, input: PurchaseOrderInput): Promise<PurchaseOrder> {
    await delay();
    const current = orders.find((o) => o.id === id);
    if (!current) throw new Error('Không tìm thấy đơn mua hàng.');
    assertUniqueOrderNo(input.orderNo, id);
    const lines = input.lines.map(computeLine);
    const order: PurchaseOrder = {
      ...input,
      id,
      lines,
      hasPurchaseVoucher: current.hasPurchaseVoucher,
      status: resolvePurchaseOrderStatus(input.manualStatus, current.hasPurchaseVoucher),
      totalAmount: computeTotals(lines).payableAmount,
    };
    orders = orders.map((o) => (o.id === id ? order : o));
    return clone(order);
  },

  async remove(id: string): Promise<void> {
    await delay();
    const found = orders.find((o) => o.id === id);
    if (!found) throw new Error('Không tìm thấy đơn mua hàng.');
    // [GIẢ ĐỊNH] Đơn đã có chứng từ mua tham chiếu thì không cho xóa.
    if (found.hasPurchaseVoucher) {
      throw new Error('Đơn hàng đã có chứng từ mua tham chiếu, không thể xóa.');
    }
    orders = orders.filter((o) => o.id !== id);
  },

  async nextOrderNo(): Promise<string> {
    await delay(60);
    let max = 10000;
    for (const o of orders) {
      const match = /^DMH(\d+)$/.exec(o.orderNo);
      if (match) max = Math.max(max, Number(match[1]));
    }
    return `DMH${max + 1}`;
  },
};
