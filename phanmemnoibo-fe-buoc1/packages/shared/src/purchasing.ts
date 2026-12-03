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
 * Đã chốt (03/12/2026): trạng thái người mua đặt tay được ưu tiên; không có thì
 * đã có chứng từ mua tham chiếu tới đơn là "completed", chưa có là "pending".
 */
export function resolvePurchaseOrderStatus(
  manualStatus: PurchaseOrderManualStatus | null,
  hasPurchaseVoucher: boolean,
): PurchaseOrderStatus {
  return manualStatus ?? (hasPurchaseVoucher ? 'completed' : 'pending');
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
  /** Giá trị đơn hàng = tổng tiền thanh toán của các dòng. */
  totalAmount: number;
  lines: PurchaseOrderLine[];
}

/** Dòng trong danh sách (không kèm các dòng hàng; chi tiết lấy khi chọn một đơn). */
export type PurchaseOrderSummary = Omit<PurchaseOrder, 'lines'>;

export type PurchaseOrderInput = Omit<PurchaseOrder, 'id' | 'totalAmount' | 'status' | 'hasPurchaseVoucher'>;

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
