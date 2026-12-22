/** Đơn đặt hàng của khách (`sales_order` + `sales_order_line`), trường theo ảnh MISA. */
import type { ID, ISODate, Authored } from './common';
import { uid } from './id';
import type { QuotationLine } from './quotation';
import { computeQuotationLine } from './quotation';

export type SalesOrderStatus = 'pending' | 'inProgress' | 'completed' | 'cancelled';
/** Trạng thái người bán tự đặt; còn lại tính từ số lượng đã giao. */
export type SalesOrderManualStatus = 'inProgress' | 'completed' | 'cancelled';

export const SALES_ORDER_STATUS_LABEL: Record<SalesOrderStatus, string> = {
  pending: 'Chưa thực hiện',
  inProgress: 'Đang thực hiện',
  completed: 'Hoàn thành',
  cancelled: 'Đã hủy bỏ',
};

/**
 * Hủy thì giữ nguyên; tự đặt "Hoàn thành" hoặc giao đủ mọi dòng là hoàn thành; giao một phần là đang thực hiện;
 * chưa giao gì là chưa thực hiện, trừ khi người bán tự đặt "Đang thực hiện".
 */
export function resolveSalesOrderStatus(
  manual: SalesOrderManualStatus | null,
  lines: { quantity: number; deliveredQuantity: number }[],
): SalesOrderStatus {
  if (manual === 'cancelled') return 'cancelled';
  if (manual === 'completed') return 'completed';
  if (lines.length > 0 && lines.every((l) => l.deliveredQuantity >= l.quantity)) return 'completed';
  if (lines.some((l) => l.deliveredQuantity > 0)) return 'inProgress';
  return manual ?? 'pending';
}

export interface SalesOrderLine {
  id: ID;
  itemId: ID;
  itemCode: string;
  itemName: string;
  /** Kho lấy theo kho ngầm định của mặt hàng, không hiện ở lưới. */
  warehouseCode: string;
  /** Hàng khuyến mại: không tính tiền. */
  isPromotion: boolean;
  unit: string;
  quantity: number;
  /** Tính từ các dòng chứng từ bán tham chiếu tới dòng này, không lưu. */
  deliveredQuantity: number;
  /** Phần đã giao trước khi dùng phần mềm (chuyển từ MISA), đã cộng trong `deliveredQuantity`. */
  deliveredBefore?: number;
  unitPrice: number;
  amount: number;
  vatRate: number;
  vatAmount: number;
  discountRate: number;
  discountAmount: number;
}

export interface SalesOrder extends Authored {
  /** Lý do không sửa, xóa được (đã giao xong và qua ngày); rỗng nếu còn sửa được. */
  lockedReason?: string;
  id: ID;
  orderNo: string;
  orderDate: ISODate;
  deliveryDate: ISODate | null;
  customerId: ID;
  customerCode: string;
  customerName: string;
  address: string;
  taxCode: string;
  receiverName: string;
  description: string;
  salesPersonId: ID | null;
  paymentTerm: string | null;
  creditDays: number | null;
  referenceNote: string;
  /** Lập từ báo giá. */
  quotationId: ID | null;
  /** Hộp "Tính giá thành" (chưa dùng vào việc gì). */
  calcCost: boolean;
  deliveryPlace: string;
  otherTerms: string;
  currencyCode: string;
  exchangeRate: number;
  manualStatus: SalesOrderManualStatus | null;
  /** Các số sau tính từ chứng từ bán, không lưu. */
  status: SalesOrderStatus;
  /** Chứng từ bán tham chiếu tới đơn. */
  vouchers: SalesOrderVoucher[];
  /** Giá trị đơn hàng = tổng tiền thanh toán các dòng. */
  totalAmount: number;
  /** Giá trị đã xuất hóa đơn của các dòng đã giao. */
  invoicedAmount: number;
  lines: SalesOrderLine[];
}

export interface SalesOrderVoucher {
  id: ID;
  postingDate: ISODate;
  voucherDate: ISODate;
  voucherNo: string;
  invoiceNo: string;
  payableAmount: number;
}

export type SalesOrderInput = Omit<
  SalesOrder,
  'id' | 'status' | 'vouchers' | 'totalAmount' | 'invoicedAmount' | 'lines'
> & { lines: Omit<SalesOrderLine, 'deliveredQuantity'>[] };

export interface SalesOrderListParams {
  from: ISODate;
  to: ISODate;
}

export type SalesOrderLineInput = Omit<SalesOrderLine, 'deliveredQuantity'>;

export function createEmptySalesOrderLine(): SalesOrderLineInput {
  return {
    id: uid(),
    itemId: '',
    itemCode: '',
    itemName: '',
    warehouseCode: '',
    isPromotion: false,
    unit: '',
    quantity: 1,
    unitPrice: 0,
    amount: 0,
    vatRate: 0,
    vatAmount: 0,
    discountRate: 0,
    discountAmount: 0,
  };
}

/** Cùng công thức với báo giá: chiết khấu trên thành tiền, thuế trên phần còn lại. */
export function computeSalesOrderLine<T extends SalesOrderLineInput>(line: T): T {
  const computed = computeQuotationLine({
    id: line.id,
    itemId: line.itemId,
    itemCode: line.itemCode,
    itemName: line.itemName,
    isPromotion: line.isPromotion,
    unit: line.unit,
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    amount: 0,
    discountRate: line.discountRate,
    discountAmount: 0,
    vatRate: line.vatRate,
    vatAmount: 0,
  });
  return {
    ...line,
    quantity: computed.quantity,
    unitPrice: computed.unitPrice,
    amount: computed.amount,
    discountRate: computed.discountRate,
    discountAmount: computed.discountAmount,
    vatRate: computed.vatRate,
    vatAmount: computed.vatAmount,
  };
}

export function computeSalesOrderTotals(lines: SalesOrderLineInput[]) {
  const sum = (of: (l: SalesOrderLineInput) => number) => lines.reduce((total, l) => total + of(l), 0);
  const goodsAmount = sum((l) => l.amount);
  const discountAmount = sum((l) => l.discountAmount);
  const vatAmount = sum((l) => l.vatAmount);
  return {
    quantity: sum((l) => l.quantity),
    goodsAmount,
    discountAmount,
    vatAmount,
    payableAmount: goodsAmount - discountAmount + vatAmount,
  };
}

/** Dòng báo giá thành dòng đơn đặt hàng (lập đơn từ báo giá). */
export function orderLineFromQuotation(line: QuotationLine, warehouseCode: string): SalesOrderLineInput {
  return computeSalesOrderLine({
    ...createEmptySalesOrderLine(),
    itemId: line.itemId,
    itemCode: line.itemCode,
    itemName: line.itemName,
    warehouseCode,
    isPromotion: line.isPromotion,
    unit: line.unit,
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    vatRate: line.vatRate,
    discountRate: line.discountRate,
  });
}

/** Dòng đơn đặt hàng còn phải giao, để chọn vào chứng từ bán. */
export interface OpenSalesOrderLine {
  id: ID;
  orderId: ID;
  orderNo: string;
  orderDate: ISODate;
  customerId: ID;
  customerCode: string;
  customerName: string;
  /** Diễn giải của đơn. */
  description: string;
  statusLabel: string;
  itemId: ID;
  itemCode: string;
  itemName: string;
  warehouseCode: string;
  isPromotion: boolean;
  unit: string;
  /** Còn phải giao. */
  quantity: number;
  unitPrice: number;
  vatRate: number;
  discountRate: number;
}

/** Dòng báo giá, để chọn vào chứng từ bán. */
export interface QuoteSourceLine {
  id: ID;
  quoteId: ID;
  quoteNo: string;
  quoteDate: ISODate;
  validUntil: ISODate | null;
  /** Ghi chú của báo giá. */
  description: string;
  currencyCode: string;
  customerId: ID;
  customerName: string;
  itemId: ID;
  itemCode: string;
  itemName: string;
  isPromotion: boolean;
  unit: string;
  quantity: number;
  unitPrice: number;
  vatRate: number;
  discountRate: number;
}
