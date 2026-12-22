import type { ID, ISODate, Authored } from './common';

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

/**
 * Mức cảnh báo của một mặt hàng ở trang Tồn kho, để đẩy hàng cần xử lý lên đầu danh sách. `[ĐỀ XUẤT]`, chưa được người dùng duyệt.
 * - Đỏ (khẩn): tồn âm, đã hết hạn, chờ hàng về (khách đang chờ), hết hàng mà có mức tối thiểu.
 * - Vàng: dưới mức tối thiểu (còn hàng), hạn còn dưới `EXPIRY_WARNING_MONTHS` tháng.
 * - Bình thường: không có cảnh báo.
 * - Hết hàng (xám): chỉ hết hàng, không có mức tối thiểu. Xếp cuối vì phần lớn là hàng trong danh mục chưa từng nhập kho.
 */
export type StockAlertLevel = 'critical' | 'warning' | 'ok' | 'empty';
export const STOCK_ALERT_ORDER: StockAlertLevel[] = ['critical', 'warning', 'ok', 'empty'];

export interface StockAlert {
  level: StockAlertLevel;
  /** Cảnh báo nặng nhất, dùng làm nhãn. */
  label: string;
  /** Số cảnh báo khác đi kèm. */
  more: number;
  /** Thứ tự xếp: mức, rồi loại cảnh báo, rồi độ nặng trong cùng loại. */
  sortKey: [number, number, number];
}

type AlertInput = Pick<StockRow, 'warnings' | 'quantity' | 'minStock' | 'waitingQuantity' | 'nearestExpiry'>;

export function stockAlertOf(row: AlertInput): StockAlert {
  const has = (w: StockWarning) => row.warnings.includes(w);
  const found: { level: StockAlertLevel; order: number; label: string; tie: number }[] = [];
  const dateKey = row.nearestExpiry ? Date.parse(row.nearestExpiry) / 86_400_000 : 0;
  if (has('negative')) found.push({ level: 'critical', order: 0, label: 'Tồn âm', tie: row.quantity });
  if (has('expired')) found.push({ level: 'critical', order: 1, label: 'Đã hết hạn', tie: dateKey });
  if (has('waiting')) found.push({ level: 'critical', order: 2, label: 'Chờ hàng về', tie: -row.waitingQuantity });
  if (has('out') && has('belowMin')) found.push({ level: 'critical', order: 3, label: 'Hết hàng, dưới mức tối thiểu', tie: -row.minStock });
  else if (has('belowMin')) found.push({ level: 'warning', order: 4, label: 'Dưới mức tối thiểu', tie: -(row.minStock - row.quantity) });
  if (has('expiring')) found.push({ level: 'warning', order: 5, label: `Hạn còn dưới ${EXPIRY_WARNING_MONTHS} tháng`, tie: dateKey });
  if (found.length === 0) {
    return has('out')
      ? { level: 'empty', label: 'Hết hàng', more: 0, sortKey: [STOCK_ALERT_ORDER.indexOf('empty'), 6, 0] }
      : { level: 'ok', label: '', more: 0, sortKey: [STOCK_ALERT_ORDER.indexOf('ok'), 7, 0] };
  }
  const worst = found.reduce((a, b) => (b.order < a.order ? b : a));
  return { level: worst.level, label: worst.label, more: found.length - 1, sortKey: [STOCK_ALERT_ORDER.indexOf(worst.level), worst.order, worst.tie] };
}

/** So sánh hai mặt hàng theo mức cảnh báo: nặng lên trước. */
export function compareStockAlert(a: StockAlert, b: StockAlert): number {
  return a.sortKey[0] - b.sortKey[0] || a.sortKey[1] - b.sortKey[1] || a.sortKey[2] - b.sortKey[2] || b.more - a.more;
}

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
export interface StockCount extends Authored {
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
