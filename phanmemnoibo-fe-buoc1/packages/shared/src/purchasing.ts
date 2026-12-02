import type { ID, ISODate } from './common';
import { uid } from './id';

export type PurchaseOrderStatus = 'pending' | 'completed';

export const PURCHASE_ORDER_STATUS_LABEL: Record<PurchaseOrderStatus, string> = {
  pending: 'Chưa thực hiện',
  completed: 'Hoàn thành',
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
  description: string;
  status: PurchaseOrderStatus;
  /** Giá trị đơn hàng = tổng tiền thanh toán của các dòng. */
  totalAmount: number;
  lines: PurchaseOrderLine[];
}

/** Dòng trong danh sách (không kèm các dòng hàng; chi tiết lấy khi chọn một đơn). */
export type PurchaseOrderSummary = Omit<PurchaseOrder, 'lines'>;

export type PurchaseOrderInput = Omit<PurchaseOrder, 'id' | 'totalAmount'>;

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
  };
}

/**
 * Tính lại các cột thành tiền của một dòng.
 * [GIẢ ĐỊNH] Quy tắc làm tròn và công thức dưới đây là tạm, chờ xác nhận với nghiệp vụ MISA:
 *  - Thành tiền = Số lượng x Đơn giá
 *  - Tiền chiết khấu = Thành tiền x Tỷ lệ CK / 100
 *  - Tiền thuế GTGT = (Thành tiền - Tiền chiết khấu) x % thuế / 100
 *  - Đơn giá sau thuế = Đơn giá x (1 + % thuế / 100)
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
