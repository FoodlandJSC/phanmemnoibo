import type { ID, ISODate } from './common';

/** Cảnh báo sắp hết hạn khi còn từ ngần này tháng (người dùng chốt 03/12/2026). */
export const EXPIRY_WARNING_MONTHS = 3;

/** Giá mua một đơn vị: Giá nhập = giá gốc (chưa thuế, sau chiết khấu) + tiền thuế + phí vận chuyển. */
export interface PurchaseCost {
  costBeforeTax: number;
  costTax: number;
  costShipping: number;
  cost: number;
}

/** Tách đơn giá nhập của lô; null khi lô không đến từ chứng từ mua. */
export type LotCostParts = { [K in 'costBeforeTax' | 'costTax' | 'costShipping']: number | null };

/** Một lô nhập: dòng phiếu nhập. Hạn sử dụng được phép bỏ trống. */
export interface StockLot {
  /** Tỷ lệ thuế GTGT trong đơn giá lô (sổ cái ghi giá chưa thuế). */
  vatShare?: number;
  id: ID;
  itemId: ID;
  receiptNo: string;
  /** Diễn giải trên thẻ kho; bỏ trống là nhập mua. */
  description?: string;
  receiptDate: ISODate;
  warehouseCode: string;
  lotNo?: string;
  expiryDate: ISODate | null;
  quantity: number;
  /** Giá nhập đã gồm thuế và phí vận chuyển (giá vốn của lô). */
  unitCost: number;
  /** Chỉ dữ liệu mẫu không có chứng từ mua mới lưu sẵn phần tách của `unitCost`. */
  costBeforeTax?: number;
  costTax?: number;
  costShipping?: number;
  /** Có = lô sinh ra do chuyển kho (số phiếu chuyển kho); `receiptNo` vẫn là phiếu nhập gốc. */
  transferNo?: string;
  /** Có = lô tồn đầu kỳ: số lượng, giá trị đúng như đã nhập (có thể theo đơn vị phụ). */
  opening?: { unit: string; quantity: number; rate: number; operator: '*' | '/'; value: number; performerId: ID };
}

/** Một dòng xuất bán. */
export interface StockIssue {
  id: ID;
  itemId: ID;
  docNo: string;
  date: ISODate;
  warehouseCode: string;
  /** Lô được chọn; null = "Chờ hàng về". */
  lotId: ID | null;
  customerId: ID;
  quantity: number;
  salePrice: number;
  /** Có khi chứng từ bán lập tham chiếu từ đơn đặt hàng. */
  salesOrderLineId: ID | null;
  /** Xuất trả lại hàng mua: `customerId` là nhà cung cấp, không tính vào số bán. */
  isPurchaseReturn?: boolean;
  /**
   * Phiếu xuất lập ở Kho, không phải bán hàng: 'other' = xuất khác; 'transfer' = chuyển kho (hàng sang lô mới
   * ở kho nhận nên không tính là xuất). `customerId` là đối tượng ('' khi chuyển kho).
   */
  kind?: 'other' | 'transfer';
}

/** Dòng xuất bán hàng (không phải trả hàng mua, xuất khác, chuyển kho). */
export const isSaleIssue = (issue: StockIssue) => !issue.isPurchaseReturn && !issue.kind;

export type StockWarning = 'out' | 'negative' | 'waiting' | 'belowMin' | 'expiring' | 'expired';

/** Một mặt hàng trên trang Tồn kho, cộng theo các kho đang lọc. */
export interface StockRow {
  id: ID;
  code: string;
  name: string;
  unit: string;
  categoryCodes: string[];
  quantity: number;
  /** Đã xuất nhưng chưa có hàng ("Chờ hàng về"). */
  waitingQuantity: number;
  /** Khách đặt chưa giao; 0 khi không có đơn đặt hàng. */
  orderedQuantity: number;
  /** Tồn trừ khách đặt. */
  availableQuantity: number;
  /** Đã đặt nhà cung cấp, chưa nhận. */
  incomingQuantity: number;
  nearestExpiry: ISODate | null;
  value: number;
  minStock: number;
  /* Giá theo ĐVT chính. Giá mua lấy từ lần nhập gần nhất, giá bán chưa thuế. */
  /** Giá gốc (chưa thuế, sau chiết khấu); null khi chỉ có tồn đầu kỳ. */
  costBeforeTax: number | null;
  costTax: number | null;
  costShipping: number | null;
  /** Giá nhập = giá gốc + thuế + phí vận chuyển. */
  cost: number | null;
  fixedSalePrice: number;
  salePrice1: number;
  /** Giá bán thực tế thấp nhất, cao nhất trong kỳ đã chọn. */
  minSalePrice: number | null;
  maxSalePrice: number | null;
  warnings: StockWarning[];
}

export interface StockDetail {
  purchases: ({ id: ID; date: ISODate; docNo: string; supplierName: string; quantity: number; amount: number } & PurchaseCost)[];
  quotes: { id: ID; date: ISODate; quoteNo: string; customerName: string; unit: string; price: number; validUntil: ISODate | null }[];
  warehouses: { id: ID; warehouseCode: string; warehouseName: string; quantity: number; waitingQuantity: number; value: number }[];
  lots: (Omit<StockLot, keyof LotCostParts> & LotCostParts & { remaining: number; value: number })[];
  /** Thẻ kho: nhập, xuất và tồn lũy kế. */
  movements: { id: ID; date: ISODate; docNo: string; description: string; warehouseCode: string; inQuantity: number; outQuantity: number; balance: number }[];
  sales: { id: ID; date: ISODate; docNo: string; customerName: string; quantity: number; salePrice: number; amount: number }[];
  /** Đang về (đơn mua) và khách đặt (đơn đặt hàng) còn lại. */
  pending: { id: ID; kind: 'incoming' | 'customer'; orderNo: string; orderDate: ISODate; partnerName: string; quantity: number }[];
}

/** Một dòng bảng kiểm kê. Chênh lệch = theo kiểm kê − theo sổ. */
export interface StockCountLine {
  id: ID;
  itemCode: string;
  itemName: string;
  warehouseCode: string;
  unit: string;
  /** Số tồn theo phần mềm tại "Đến ngày". */
  bookQuantity: number;
  countedQuantity: number;
  /* Phẩm chất */
  goodQuantity: number;
  poorQuantity: number;
  lostQuantity: number;
}

export interface StockCountMember {
  id: ID;
  name: string;
  title: string;
  represents: string;
}

/** Bảng kiểm kê vật tư, hàng hóa (biên bản kiểm kê). SQL v9 chưa có bảng. */
export interface StockCount {
  id: ID;
  /** Số, ví dụ BBKK00001. */
  countNo: string;
  countDate: ISODate;
  countTime: string;
  /** Kiểm kê đến ngày. */
  toDate: ISODate;
  /** Rỗng = tất cả kho. */
  warehouseCode: string;
  purpose: string;
  conclusion: string;
  isProcessed: boolean;
  members: StockCountMember[];
  lines: StockCountLine[];
}

export type StockCountInput = Omit<StockCount, 'id'>;

/** Cách xử lý chênh lệch của một dòng. */
export function stockCountAction(line: StockCountLine): '' | 'Nhập kho' | 'Xuất kho' {
  const difference = line.countedQuantity - line.bookQuantity;
  if (difference > 0) return 'Nhập kho';
  return difference < 0 ? 'Xuất kho' : '';
}
