import type { ID, ISODate } from './common';

/**
 * Giao nhận hàng. Đơn đi lấy từ chứng từ bán, hàng về lấy từ đơn mua; không có giá tiền vì ai cũng xem.
 * Đơn đi chỉ gồm chứng từ bán đã xuất đủ hàng. [GIẢ ĐỊNH] Mỗi chứng từ bán giao một lần.
 */
export type ShipmentStatus = 'ready' | 'shipping' | 'delivered';

export const SHIPMENT_STATUS_LABELS: Record<ShipmentStatus, string> = {
  ready: 'Chờ giao',
  shipping: 'Đang giao',
  delivered: 'Đã giao',
};

export interface ShipmentLine {
  id: ID;
  itemCode: string;
  itemName: string;
  unit: string;
  quantity: number;
  warehouseCode: string;
}

export interface Shipment {
  /** Mã chứng từ bán. */
  id: ID;
  voucherNo: string;
  voucherDate: ISODate;
  customerName: string;
  phone: string;
  address: string;
  salesPersonName: string;
  status: ShipmentStatus;
  deliverer: string;
  shippedAt: string | null;
  deliveredAt: string | null;
  note: string;
  /** Tài khoản đã bấm "Giao xong". */
  confirmedBy: string;
  lines: ShipmentLine[];
}

export interface DeliveryConfirmInput {
  ids: ID[];
  status: 'shipping' | 'delivered';
  at: string;
  deliverer: string;
  note: string;
}

export type ArrivalStatus = 'waiting' | 'partial' | 'done';

export const ARRIVAL_STATUS_LABELS: Record<ArrivalStatus, string> = {
  waiting: 'Chưa về',
  partial: 'Về một phần',
  done: 'Đã về đủ',
};

/** Một dòng hàng của đơn mua (không gồm đơn đã hủy), hoặc dòng chứng từ mua không lập từ đơn. */
export interface Arrival {
  id: ID;
  /** '' và null khi mua không qua đơn. */
  orderNo: string;
  orderDate: ISODate | null;
  supplierName: string;
  itemCode: string;
  itemName: string;
  unit: string;
  /** null khi mua không qua đơn. */
  quantity: number | null;
  receivedQuantity: number;
  expectedDate: ISODate | null;
  /** Ngày của chứng từ mua nhận gần nhất. */
  arrivedDate: ISODate | null;
  receiptNos: string;
  /** Tài khoản đã lập chứng từ mua nhận hàng. */
  confirmedBy: string;
  status: ArrivalStatus;
  /** Chưa về đủ mà đã quá ngày dự kiến. */
  overdue: boolean;
}
