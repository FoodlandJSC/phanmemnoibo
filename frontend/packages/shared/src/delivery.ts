import type { ID, ISODate } from './common';

/**
 * Giao nhận hàng. Đơn đi lấy từ chứng từ bán, hàng về lấy từ đơn mua; không có giá tiền vì ai cũng xem.
 * Đơn đi gồm mọi chứng từ bán có hàng. Lập xong chứng từ là "Chờ xuất kho" (kể cả đã tích kiêm phiếu xuất kho, vì kho còn phải lấy hàng ra);
 * kho bấm "Đã lấy hàng" thì sang Chờ giao, rồi Đang giao, Đã giao. [XÁC NHẬN] 21/12/2026. [GIẢ ĐỊNH] Mỗi chứng từ bán giao một lần.
 */
export type ShipmentStatus = 'pending' | 'ready' | 'shipping' | 'delivered';

export const SHIPMENT_STATUS_LABELS: Record<ShipmentStatus, string> = {
  pending: 'Chờ xuất kho',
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
  /** Dòng đang chờ hàng về nên chưa xuất được. */
  waiting: boolean;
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
  /** Đã xuất đủ hàng trên chứng từ (có phiếu xuất, không còn dòng chờ hàng về). Chưa đủ thì kho chưa lấy hàng được. */
  issued: boolean;
  /** Kho bấm "Đã lấy hàng". */
  pickedAt: string | null;
  pickedBy: string;
  deliverer: string;
  /** Phương tiện chọn lúc bắt đầu giao; null khi chưa giao hoặc đơn giao xong không qua bước đó. */
  vehicle: DriverVehicle | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  note: string;
  /** Tài khoản đã bấm "Giao xong". */
  confirmedBy: string;
  lines: ShipmentLine[];
}

export interface DeliveryConfirmInput {
  ids: ID[];
  /** `ready` = kho đã lấy hàng (không cần người giao). */
  status: 'ready' | 'shipping' | 'delivered';
  at: string;
  deliverer: string;
  /** Chỉ dùng khi bắt đầu giao; không gửi thì là xe máy. */
  vehicle?: DriverVehicle;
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

/** Tọa độ để ghim đơn lên bản đồ. `precision`: exact khớp cả địa chỉ, area chỉ tới phường quận, province chỉ tới tỉnh thành. */
export interface ShipmentGeo {
  latitude: number;
  longitude: number;
  precision: 'exact' | 'area' | 'province';
}

export interface ShipmentGeoRequest {
  items: { id: ID; address: string }[];
}

export interface ShipmentGeoResponse {
  /** Chỉ có những đơn đã tra được tọa độ. */
  points: Record<ID, ShipmentGeo>;
  /** Số đơn còn đang tra (dịch vụ bản đồ ngoài tra từng địa chỉ một); nạp lại sau vài giây. */
  pending: number;
  /** Tắt tra tọa độ (GEOCODER_URL rỗng): đơn không có vị trí. */
  disabled: boolean;
}

/** Người giao gửi vị trí điện thoại về; lưu vị trí mới nhất của từng tài khoản. */
export type DriverVehicle = 'motorbike' | 'car';

export interface DriverLocationInput {
  /** Phương tiện người giao đang dùng; không gửi thì giữ lần trước (mặc định xe máy). */
  vehicle?: DriverVehicle;
  latitude: number;
  longitude: number;
  accuracy: number | null;
}

export interface DriverLocation {
  userId: ID;
  /** Tên nhân viên gắn với tài khoản, không có thì tên tài khoản. Trùng với "Người giao" trên đơn. */
  name: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  vehicle: DriverVehicle;
  recordedAt: string;
}
