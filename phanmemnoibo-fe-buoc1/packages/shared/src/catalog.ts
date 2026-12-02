import type { ID } from './common';

/** Vật tư hàng hóa (bản rút gọn dùng cho bản mẫu FE; đặc tả đầy đủ xem docs). */
export interface Item {
  id: ID;
  code: string;
  name: string;
  unit: string;
  /** Giá mua mặc định (chưa thuế). */
  purchasePrice: number;
  /** Thuế suất GTGT, đơn vị %. */
  vatRate: number;
}

/** Nhà cung cấp (bản rút gọn dùng cho bản mẫu FE). */
export interface Supplier {
  id: ID;
  code: string;
  name: string;
  address: string;
  taxCode?: string;
}
