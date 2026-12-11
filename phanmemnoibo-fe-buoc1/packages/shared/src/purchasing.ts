import type { ID, ISODate } from './common';
import { uid } from './id';

/** 4 trạng thái, tương ứng 0..3 trong CSDL. */
export type PurchaseOrderStatus = 'pending' | 'inProgress' | 'completed' | 'cancelled';

/** Hai trạng thái người mua tự đặt khi cần; hai trạng thái còn lại hệ thống tự tính. */
export type PurchaseOrderManualStatus = Extract<PurchaseOrderStatus, 'inProgress' | 'cancelled'>;

export function isManualPurchaseOrderStatus(status: PurchaseOrderStatus): status is PurchaseOrderManualStatus {
  return status === 'inProgress' || status === 'cancelled';
}

/**
 * Đã chốt (04/12/2026), tính theo số lượng nhận trên các chứng từ mua tham chiếu tới đơn:
 * đơn đã hủy giữ nguyên; mọi dòng nhận đủ là "completed"; đã nhận một phần là "inProgress";
 * chưa nhận gì là "pending", trừ khi người mua tự đặt "Đang thực hiện".
 */
export function resolvePurchaseOrderStatus(
  manualStatus: PurchaseOrderManualStatus | null,
  lines: { quantity: number; receivedQuantity: number }[],
): PurchaseOrderStatus {
  if (manualStatus === 'cancelled') return 'cancelled';
  if (lines.length > 0 && lines.every((l) => l.receivedQuantity >= l.quantity)) return 'completed';
  if (lines.some((l) => l.receivedQuantity > 0)) return 'inProgress';
  return manualStatus ?? 'pending';
}

export const PURCHASE_ORDER_STATUS_LABEL: Record<PurchaseOrderStatus, string> = {
  pending: 'Chưa thực hiện',
  inProgress: 'Đang thực hiện',
  completed: 'Đã thực hiện',
  cancelled: 'Đã hủy bỏ',
};

/** Dòng hàng của đơn mua hàng. Các cột lấy theo lưới "Chi tiết" của MISA (nhìn từ ảnh). */
export interface PurchaseOrderLine {
  id: ID;
  itemCode: string;
  itemName: string;
  specCode: string;
  unit: string;
  quantity: number;
  receivedQuantity: number;
  unitPriceAfterTax: number;
  unitPrice: number;
  amount: number;
  discountRate: number;
  discountAmount: number;
  vatRate: number;
  vatAmount: number;
  /** Kho và ngày dự kiến nhận theo từng dòng (purchase_order_line.warehouse_id, expected_date). */
  warehouseCode: string;
  expectedDate: ISODate | null;
}

export interface PurchaseOrder {
  id: ID;
  orderNo: string;
  orderDate: ISODate;
  deliveryDate: ISODate | null;
  supplierId: ID;
  supplierCode: string;
  supplierName: string;
  supplierAddress: string;
  supplierTaxCode: string;
  description: string;
  /** Nhân viên mua hàng. */
  buyerId: ID | null;
  /** Mã điều khoản thanh toán (xem PAYMENT_TERMS). */
  paymentTerm: string | null;
  /** Số ngày được nợ. Chưa có cột trong SQL v9. */
  creditDays: number | null;
  currencyCode: string;
  exchangeRate: number;
  /** Tab "Khác". Chưa có cột trong SQL v9. */
  deliveryPlace: string;
  otherTerms: string;
  /** Số chứng từ CUKCUK (cột trên danh sách). Chưa có cột trong SQL v9. */
  cukcukNo: string;
  /** Trạng thái đang hiển thị, xem resolvePurchaseOrderStatus. */
  status: PurchaseOrderStatus;
  manualStatus: PurchaseOrderManualStatus | null;
  /** Đã có chứng từ mua tham chiếu tới đơn này (tính từ chứng từ, không lưu). */
  hasPurchaseVoucher: boolean;
  /** Số các chứng từ mua tham chiếu tới đơn (một đơn nhận được nhiều lần). */
  voucherNos: string[];
  /** Giá trị đơn hàng = tổng tiền thanh toán của các dòng. */
  totalAmount: number;
  lines: PurchaseOrderLine[];
}

/** Dòng trong danh sách (không kèm các dòng hàng; chi tiết lấy khi chọn một đơn). */
export type PurchaseOrderSummary = Omit<PurchaseOrder, 'lines'>;

export type PurchaseOrderInput = Omit<
  PurchaseOrder,
  'id' | 'totalAmount' | 'status' | 'hasPurchaseVoucher' | 'voucherNos'
>;

export interface PurchaseOrderListParams {
  from: ISODate;
  to: ISODate;
  status?: PurchaseOrderStatus | 'all';
}

export function createEmptyPurchaseOrderLine(): PurchaseOrderLine {
  return {
    id: uid(),
    itemCode: '',
    itemName: '',
    specCode: '',
    unit: '',
    quantity: 0,
    receivedQuantity: 0,
    unitPriceAfterTax: 0,
    unitPrice: 0,
    amount: 0,
    discountRate: 0,
    discountAmount: 0,
    vatRate: 0,
    vatAmount: 0,
    warehouseCode: '',
    expectedDate: null,
  };
}

/**
 * Tính lại các cột thành tiền của một dòng.
 * Đã chốt (02/12/2026): Đơn giá sau thuế = Đơn giá (giá gốc) + tiền thuế của một đơn vị.
 * [GIẢ ĐỊNH] Quy tắc làm tròn và các công thức còn lại là tạm, chờ xác nhận với nghiệp vụ MISA:
 *  - Thành tiền = Số lượng x Đơn giá
 *  - Tiền chiết khấu = Thành tiền x Tỷ lệ CK / 100
 *  - Tiền thuế GTGT = (Thành tiền - Tiền chiết khấu) x % thuế / 100
 * Tất cả làm tròn đến đồng.
 */
export function computeLine(line: PurchaseOrderLine): PurchaseOrderLine {
  const quantity = Number(line.quantity) || 0;
  const unitPrice = Number(line.unitPrice) || 0;
  const discountRate = Number(line.discountRate) || 0;
  const vatRate = Number(line.vatRate) || 0;
  const amount = Math.round(quantity * unitPrice);
  const discountAmount = Math.round((amount * discountRate) / 100);
  const vatAmount = Math.round(((amount - discountAmount) * vatRate) / 100);
  const unitPriceAfterTax = Math.round(unitPrice * (1 + vatRate / 100));
  return {
    ...line,
    quantity,
    unitPrice,
    discountRate,
    vatRate,
    amount,
    discountAmount,
    vatAmount,
    unitPriceAfterTax,
  };
}

export interface PurchaseOrderTotals {
  goodsAmount: number;
  discountAmount: number;
  vatAmount: number;
  payableAmount: number;
}

export function computeTotals(lines: PurchaseOrderLine[]): PurchaseOrderTotals {
  let goodsAmount = 0;
  let discountAmount = 0;
  let vatAmount = 0;
  for (const line of lines) {
    goodsAmount += line.amount;
    discountAmount += line.discountAmount;
    vatAmount += line.vatAmount;
  }
  return {
    goodsAmount,
    discountAmount,
    vatAmount,
    payableAmount: goodsAmount - discountAmount + vatAmount,
  };
}

/* ---------- Chứng từ mua hàng ---------- */

/** Loại 3, 4 (nhập khẩu) đã chốt ẩn ở giao diện. */
export type PurchaseVoucherType = 'stock' | 'direct';
export const PURCHASE_VOUCHER_TYPE_LABEL: Record<PurchaseVoucherType, string> = {
  stock: '1. Mua hàng trong nước nhập kho',
  direct: '2. Mua hàng trong nước không qua kho',
};

export type PaymentMethod = 'cash' | 'transfer';
export type InvoiceMode = 'attached' | 'none';

/** Phí vận chuyển trả cho nhà cung cấp cùng tiền hàng, hay trả riêng cho bên vận chuyển. */
export type ShippingPayee = 'supplier' | 'carrier';
export const SHIPPING_PAYEE_LABEL: Record<ShippingPayee, string> = {
  supplier: 'Trả nhà cung cấp',
  carrier: 'Trả bên vận chuyển',
};

export interface PurchaseVoucherLine {
  id: ID;
  itemId: ID;
  itemCode: string;
  itemName: string;
  unit: string;
  warehouseCode: string;
  /** TK kho (loại 1) hoặc TK chi phí (loại 2). */
  debitAccount: string;
  /** TK công nợ hoặc TK tiền. */
  creditAccount: string;
  quantity: number;
  unitPriceAfterTax: number;
  unitPrice: number;
  amount: number;
  discountRate: number;
  discountAmount: number;
  vatRate: number;
  vatAmount: number;
  /** Phần phí vận chuyển chia cho dòng này, xem allocateShipping. */
  shippingAmount: number;
  /** Giá trị nhập kho = thành tiền − chiết khấu + thuế + phí vận chuyển (giá vốn gồm VAT). */
  stockValue: number;
  lotNo: string;
  /** Hạn sử dụng, được phép bỏ trống. */
  expiryDate: ISODate | null;
  /** Dòng đơn mua được tham chiếu. */
  purchaseOrderLineId: ID | null;
  purchaseOrderNo: string;
  /* Tab Thuế */
  vatDescription: string;
  reducedVatAmount: number;
  vatAccount: string;
  purchaseGroup: string;
  /* Tab Thống kê */
  expenseItem: string;
  department: string;
  costObject: string;
  project: string;
  salesOrder: string;
  purchaseContract: string;
  salesContract: string;
  loanNo: string;
  statCode: string;
}

export interface PurchaseVoucher {
  id: ID;
  type: PurchaseVoucherType;
  /** false = chưa thanh toán (vào công nợ). */
  isPaid: boolean;
  paymentMethod: PaymentMethod;
  invoiceMode: InvoiceMode;
  /** Số phiếu nhập hoặc số chứng từ ghi nợ. */
  voucherNo: string;
  postingDate: ISODate;
  voucherDate: ISODate;
  supplierId: ID;
  supplierCode: string;
  supplierName: string;
  supplierAddress: string;
  supplierTaxCode: string;
  deliverer: string;
  description: string;
  buyerId: ID | null;
  /** Kèm theo ... chứng từ gốc. */
  attached: string;
  /* Phiếu chi */
  cashNo: string;
  cashPostingDate: ISODate;
  cashDate: ISODate;
  receiver: string;
  payReason: string;
  /* Hóa đơn */
  invoiceForm: string;
  invoiceSeries: string;
  invoiceNo: string;
  invoiceDate: ISODate | null;
  /* Công nợ */
  paymentTerm: string | null;
  creditDays: number | null;
  dueDate: ISODate | null;
  currencyCode: string;
  exchangeRate: number;
  /** Phí vận chuyển công ty chịu cho lần mua này. */
  shippingFee: number;
  shippingPayee: ShippingPayee;
  lines: PurchaseVoucherLine[];
}

export type PurchaseVoucherInput = Omit<PurchaseVoucher, 'id'>;

export function createEmptyVoucherLine(): PurchaseVoucherLine {
  return {
    id: uid(),
    itemId: '',
    itemCode: '',
    itemName: '',
    unit: '',
    warehouseCode: '',
    debitAccount: '',
    creditAccount: '',
    quantity: 0,
    unitPriceAfterTax: 0,
    unitPrice: 0,
    amount: 0,
    discountRate: 0,
    discountAmount: 0,
    vatRate: 0,
    vatAmount: 0,
    shippingAmount: 0,
    stockValue: 0,
    lotNo: '',
    expiryDate: null,
    purchaseOrderLineId: null,
    purchaseOrderNo: '',
    vatDescription: '',
    reducedVatAmount: 0,
    vatAccount: '1331',
    purchaseGroup: '',
    expenseItem: '',
    department: '',
    costObject: '',
    project: '',
    salesOrder: '',
    purchaseContract: '',
    salesContract: '',
    loanNo: '',
    statCode: '',
  };
}

/** Dùng chung công thức với dòng đơn mua (computeLine). */
export function computeVoucherLine(line: PurchaseVoucherLine): PurchaseVoucherLine {
  const base = computeLine({
    ...createEmptyPurchaseOrderLine(),
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    discountRate: line.discountRate,
    vatRate: line.vatRate,
  });
  return {
    ...line,
    quantity: base.quantity,
    unitPrice: base.unitPrice,
    discountRate: base.discountRate,
    vatRate: base.vatRate,
    unitPriceAfterTax: base.unitPriceAfterTax,
    amount: base.amount,
    discountAmount: base.discountAmount,
    vatAmount: base.vatAmount,
    stockValue: base.amount - base.discountAmount + base.vatAmount + (line.shippingAmount || 0),
  };
}

/**
 * Chia phí vận chuyển cho các dòng theo tỷ lệ tiền hàng sau chiết khấu (chốt 10/12/2026) và cộng vào giá trị nhập
 * kho. Phần lẻ do làm tròn dồn vào dòng cuối. Dòng chưa chọn hàng không nhận phí.
 */
export function allocateShipping(lines: PurchaseVoucherLine[], fee: number): PurchaseVoucherLine[] {
  const total = Math.max(Math.round(fee || 0), 0);
  // Tính lại thành tiền trước khi lấy làm tỷ lệ chia.
  const computed = lines.map(computeVoucherLine);
  const goods = (l: PurchaseVoucherLine) => (l.itemCode ? l.amount - l.discountAmount : 0);
  // Mọi dòng đều không có tiền (hàng tặng) thì chia theo số lượng.
  const byMoney = computed.some((l) => goods(l) > 0);
  const weight = (l: PurchaseVoucherLine) => (byMoney ? goods(l) : l.itemCode ? l.quantity : 0);
  const weights = computed.reduce((sum, l) => sum + weight(l), 0);
  let last = -1;
  computed.forEach((l, index) => {
    if (weight(l) > 0) last = index;
  });
  let rest = total;
  return computed.map((line, index) => {
    const share = weights > 0 && weight(line) > 0 ? (index === last ? rest : Math.round((total * weight(line)) / weights)) : 0;
    rest -= share;
    return computeVoucherLine({ ...line, shippingAmount: share });
  });
}

/** `payee`: phí vận chuyển trả nhà cung cấp thì cộng vào tổng tiền thanh toán. */
export function computeVoucherTotals(lines: PurchaseVoucherLine[], payee: ShippingPayee = 'carrier') {
  const sum = (of: (l: PurchaseVoucherLine) => number) => lines.reduce((total, l) => total + of(l), 0);
  const goodsAmount = sum((l) => l.amount);
  const discountAmount = sum((l) => l.discountAmount);
  const vatAmount = sum((l) => l.vatAmount);
  const shippingAmount = sum((l) => l.shippingAmount || 0);
  return {
    goodsAmount,
    discountAmount,
    vatAmount,
    shippingAmount,
    payableAmount: goodsAmount - discountAmount + vatAmount + (payee === 'supplier' ? shippingAmount : 0),
    stockValue: sum((l) => l.stockValue),
  };
}

export interface PurchaseVoucherListParams {
  from: ISODate;
  to: ISODate;
}

/** Phần còn phải nhận của một dòng đơn mua, để chọn vào chứng từ mua. */
export interface OpenOrderLine {
  id: ID;
  orderId: ID;
  orderNo: string;
  orderDate: ISODate;
  supplierId: ID;
  supplierName: string;
  itemCode: string;
  itemName: string;
  unit: string;
  warehouseCode: string;
  quantity: number;
  unitPrice: number;
  discountRate: number;
  vatRate: number;
}
