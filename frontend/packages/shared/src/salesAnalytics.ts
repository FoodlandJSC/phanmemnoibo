import type { ID, ISODate } from './common';

/**
 * Thống kê bán hàng cho marketing, thị trường và các sếp (yêu cầu mới 09/12/2026).
 * Tính từ chứng từ bán và hàng bán trả lại; không có bảng riêng.
 *
 * `[GIẢ ĐỊNH]` định nghĩa:
 * - Doanh thu = tiền hàng trừ chiết khấu, chưa thuế, trừ hàng bán bị trả lại trong kỳ.
 * - Lợi nhuận = giá bán − giá nhập `[XÁC NHẬN]` 10/12/2026; giá nhập = giá gốc + thuế + phí vận chuyển − chiết khấu.
 *   Giá bán đang lấy bằng doanh thu ở trên (chưa thuế). Chỉ tính dòng đã xuất kho đúng lô; hàng trả lại nhập kho trừ
 *   lại cả giá nhập; dịch vụ giá nhập 0. Không trừ chi phí khác.
 * - Kỳ trước = khoảng liền trước, dài bằng kỳ đang xem.
 * - Khách mới = lần mua đầu tiên (toàn bộ lịch sử) rơi trong kỳ. Quay lại = mua trong kỳ và đã mua từ trước kỳ.
 *   Mất = có mua ở kỳ trước nhưng không mua trong kỳ này.
 */
export type CompareMode = 'previous' | 'lastYear';

export const COMPARE_LABELS: Record<CompareMode, string> = {
  previous: 'Kỳ liền trước',
  lastYear: 'Cùng kỳ năm trước',
};

/**
 * Kỳ dùng để so sánh.
 * `previous` (kỳ liền trước), theo lịch:
 * - Trọn tháng, quý, năm: tháng, quý, năm liền trước (tháng 11 so với cả tháng 10).
 * - Từ mùng 1 đến giữa chừng: đúng các ngày đó của tháng, quý trước (01/12 - 09/12 so với 01/11 - 09/11).
 * - Từ 01/01 đến giữa năm (đầu năm đến hiện tại): đúng khoảng đó của năm trước.
 * - Khoảng khác (một ngày, một tuần, khoảng tự chọn không bắt đầu từ mùng 1): khoảng liền trước cùng số ngày.
 * `lastYear`: đúng khoảng đó của năm trước.
 */
export function comparisonRange(from: ISODate, to: ISODate, mode: CompareMode = 'previous'): [ISODate, ISODate] {
  const day = (iso: ISODate) => new Date(`${iso}T00:00:00Z`);
  const text = (date: Date) => date.toISOString().slice(0, 10);
  const lastDayOfMonth = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const isMonthEnd = (date: Date) => date.getUTCDate() === lastDayOfMonth(date.getUTCFullYear(), date.getUTCMonth());
  /** Lùi `months` tháng; ngày cuối tháng vẫn là cuối tháng, ngày không có (31/11) lấy ngày cuối tháng. */
  const shift = (iso: ISODate, months: number) => {
    const date = day(iso);
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() - months;
    const last = lastDayOfMonth(year, month);
    return text(new Date(Date.UTC(year, month, isMonthEnd(date) ? last : Math.min(date.getUTCDate(), last))));
  };
  if (mode === 'lastYear') return [shift(from, 12), shift(to, 12)];

  const DAY = 86_400_000;
  const start = day(from);
  const end = day(to);
  const days = Math.round((end.getTime() - start.getTime()) / DAY) + 1;
  // Một ngày hoặc một tuần bắt đầu đúng mùng 1 vẫn so với hôm trước, tuần trước.
  if (start.getUTCDate() === 1 && days !== 1 && days !== 7) {
    let months = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth() + 1;
    const wholeBlock = isMonthEnd(end) && [3, 6, 12].includes(months);
    if (start.getUTCMonth() === 0 && days > 31 && months <= 12 && !wholeBlock) months = 12;
    return [shift(from, months), shift(to, months)];
  }
  return [text(new Date(start.getTime() - days * DAY)), text(new Date(start.getTime() - DAY))];
}

export interface SalesAnalyticsParams {
  from: ISODate;
  to: ISODate;
  /** Kỳ so sánh; mặc định kỳ liền trước. */
  compare?: CompareMode;
  /** Vùng miền của khách hàng. */
  region?: string;
  /** Nhóm khách hàng (kênh), gồm cả nhóm con. */
  groupCode?: string;
  /** Nhóm vật tư hàng hóa, gồm cả nhóm con. */
  categoryCode?: string;
  /** Chỉ đúng nhóm khách hàng này, không gồm nhóm con (khi mở chi tiết một dòng của bảng theo kênh). */
  groupCodeExact?: string;
  /** Chỉ tính đơn của nhân viên bán hàng này. */
  salesPersonId?: ID;
  /** Chỉ một mặt hàng (khi mở danh sách bán của mặt hàng). */
  itemId?: ID;
  /** Chỉ một khách hàng. */
  customerId?: ID;
}

export interface PeriodTotals {
  revenue: number;
  quantity: number;
  orders: number;
  customers: number;
  itemKinds: number;
  /** null khi không dòng nào có giá vốn. */
  profit: number | null;
}

/**
 * new: khách mới thêm vào dữ liệu khách hàng trong kỳ (khi xem theo nhân viên: và nằm trong danh sách phụ trách của họ),
 * dù đã mua hay chưa. bought: có mua trong kỳ (không phải khách mới).
 * other: khách phụ trách có mua trong kỳ nhưng đơn do nhân viên khác bán (chỉ khi xem theo nhân viên).
 * outside: nhân viên có bán cho khách nhưng khách không thuộc danh sách phụ trách và không phải khách mới của họ
 * (chỉ khi xem theo nhân viên).
 * lost: có mua ở kỳ so sánh, kỳ này không mua. idle: đã từng mua nhưng không mua ở cả hai kỳ.
 * never: chưa từng mua (chỉ có ở danh sách khách phụ trách).
 */
export type CustomerStatus = 'new' | 'bought' | 'other' | 'outside' | 'lost' | 'idle' | 'never';

export interface TrendPoint {
  key: string;
  label: string;
  revenue: number;
  orders: number;
}

export interface SalesOverview {
  current: PeriodTotals;
  previous: PeriodTotals;
  previousFrom: ISODate;
  previousTo: ISODate;
  newCustomers: number;
  /**
   * Toàn công ty: khách có mua ở kỳ so sánh mà kỳ này không mua. Xem theo một nhân viên: khách trong danh sách phụ
   * trách không mua gì trong kỳ.
   */
  inactiveCustomers: number;
  /** Doanh thu ở kỳ so sánh của các khách không mua trong kỳ. */
  lostRevenue: number;
  trendUnit: 'day' | 'week' | 'month';
  trend: TrendPoint[];
}

export interface ItemStat {
  itemId: ID;
  code: string;
  name: string;
  unit: string;
  categoryName: string;
  quantity: number;
  prevQuantity: number;
  revenue: number;
  prevRevenue: number;
  /** Lợi nhuận; null khi chưa dòng nào có giá nhập. */
  profit: number | null;
  /** Lợi nhuận kỳ so sánh; null khi kỳ đó chưa dòng nào có giá nhập. */
  prevProfit: number | null;
  /** Tổng giá nhập (giá vốn) của hàng đã bán; chỉ dòng đã xuất kho đúng lô. null khi chưa dòng nào có. */
  cost: number | null;
  prevCost: number | null;
  /** Giá bán bình quân = doanh thu / số lượng; giá nhập bình quân = giá nhập / số lượng của dòng đã có giá nhập. */
  avgPrice: number | null;
  prevAvgPrice: number | null;
  avgCost: number | null;
  prevAvgCost: number | null;
  /** Doanh thu của các dòng chưa có giá nhập (không nằm trong lợi nhuận). */
  uncostedRevenue: number;
  /** Phân loại theo lợi nhuận (ma trận BCG); null khi chưa có giá nhập để tính. */
  bcg: ItemBcg | null;
  orders: number;
  customers: number;
  lastDate: ISODate;
}

/** Bốn loại theo ma trận BCG: lãi cao (ngôi sao), bán đều (bò sữa), đang tăng trưởng (dấu hỏi), không bán được / lãi thấp / bán ít (chó mực). */
export type ItemBcg = 'star' | 'cow' | 'question' | 'dog';
export const ITEM_BCG_LABELS: Record<ItemBcg, string> = {
  star: 'Sản phẩm lãi cao',
  cow: 'Sản phẩm bán đều',
  question: 'Sản phẩm đang tăng trưởng',
  dog: 'Sản phẩm không bán được / lãi thấp / bán ít',
};
export const ITEM_BCG_ORDER: ItemBcg[] = ['star', 'cow', 'question', 'dog'];
/** Ý nghĩa và việc nên làm với từng loại. */
export const ITEM_BCG_HINTS: Record<ItemBcg, { rule: string; advice: string }> = {
  star: { rule: 'Lãi cao, đang tăng', advice: '' },
  cow: { rule: 'Lãi cao, không tăng', advice: '' },
  question: { rule: 'Lãi thấp, đang tăng', advice: '' },
  dog: { rule: 'Lãi thấp, không tăng', advice: '' },
};

export interface CustomerStat {
  customerId: ID;
  code: string;
  name: string;
  groupName: string;
  region: string;
  salesPersonName: string;
  orders: number;
  quantity: number;
  revenue: number;
  prevRevenue: number;
  /** Lợi nhuận; null khi chưa dòng nào có giá nhập. */
  profit: number | null;
  /** Tổng giá nhập (chi phí) của hàng đã bán, chỉ dòng đã xuất kho đúng lô; null khi chưa dòng nào có. */
  cost: number | null;
  itemKinds: number;
  /** Ngày khách được thêm vào phần mềm. */
  createdDate: ISODate;
  /** true: khách đang giao cho nhân viên đang xem (theo nhân viên phụ trách ghi trên khách hàng). */
  assigned: boolean;
  /** Lần mua đầu tiên của khách, tính trên mọi đơn; rỗng nếu chưa mua. */
  firstDate: ISODate | '';
  /** Lần mua gần nhất đến cuối kỳ, tính trên mọi đơn; rỗng nếu chưa mua. */
  lastDate: ISODate | '';
  /** Số ngày từ lần mua gần nhất đến cuối kỳ. */
  daysSince: number | null;
  status: CustomerStatus | null;
}

export type BreakdownBy = 'region' | 'channel';

export interface BreakdownRow {
  key: string;
  label: string;
  /** Mã nhóm khách hàng (bảng theo kênh). */
  groupCode: string;
  customers: number;
  orders: number;
  quantity: number;
  revenue: number;
  prevRevenue: number;
  /** Lợi nhuận; null khi chưa dòng nào có giá nhập. */
  profit: number | null;
  /** Tổng giá nhập (chi phí) của hàng đã bán, chỉ dòng đã xuất kho đúng lô; null khi chưa dòng nào có. */
  cost: number | null;
  /** Mặt hàng doanh thu cao nhất của nhóm. */
  topItem: string;
}

/**
 * Ma trận doanh thu: dòng là vùng miền (hoặc kênh), cột là nhóm hàng, để biết vùng nào tiêu thụ nhóm hàng nào.
 * Chỉ giữ 12 dòng và 10 cột doanh thu cao nhất, phần còn lại gộp vào "Khác".
 */
export interface SalesMatrix {
  rows: { key: string; label: string; revenue: number }[];
  cols: { key: string; label: string; revenue: number }[];
  cells: { row: string; col: string; revenue: number; quantity: number; customers: number; orders: number }[];
}

export interface StaffStat {
  salesPersonId: ID;
  code: string;
  name: string;
  revenue: number;
  prevRevenue: number;
  profit: number | null;
  orders: number;
  customers: number;
  /** Khách mới thêm vào dữ liệu khách hàng trong kỳ và thuộc danh sách phụ trách của nhân viên. */
  newCustomers: number;
  /** Khách trong danh sách phụ trách không mua gì trong kỳ (kể cả mua qua nhân viên khác cũng không tính). */
  inactiveCustomers: number;
  /** Doanh thu ở kỳ so sánh của các khách không mua trong kỳ. */
  lostRevenue: number;
  itemKinds: number;
  /** Số khách đang được giao phụ trách (theo nhân viên phụ trách ghi trên khách hàng). */
  assignedCustomers: number;
}

export type OrderStatus = 'notIssued' | 'issued' | 'delivered';

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  notIssued: 'Chưa xuất',
  issued: 'Đã xuất',
  delivered: 'Đã giao',
};

export interface OrderStat {
  voucherId: ID;
  /** true: là chứng từ bán thật, mở được; false: đơn lịch sử mẫu. */
  isVoucher: boolean;
  number: string;
  date: ISODate;
  customerName: string;
  salesPersonName: string;
  itemKinds: number;
  quantity: number;
  revenue: number;
  profit: number | null;
  status: OrderStatus;
}

/** Một dòng hàng khách đã mua, cho hộp "khách mua những gì, khi nào". */
export interface PurchaseLine {
  id: ID;
  date: ISODate;
  number: string;
  itemCode: string;
  itemName: string;
  unit: string;
  quantity: number;
  revenue: number;
  /** true với dòng hàng bán bị trả lại. */
  isReturn: boolean;
}

/** Một dòng hàng của đơn bán, cho hộp chi tiết đơn. */
export interface OrderLine {
  id: ID;
  itemCode: string;
  itemName: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  revenue: number;
}

export interface StaffDetail {
  customers: CustomerStat[];
  items: ItemStat[];
  orders: OrderStat[];
}

/** Danh sách khách, mặt hàng, đơn của một bộ lọc bất kỳ (một vùng, một kênh, một mặt hàng, một nhân viên). */
export type SalesDrill = StaffDetail;
