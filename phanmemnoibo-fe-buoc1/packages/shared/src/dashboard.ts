import type { ID, ISODate } from './common';

/**
 * Bàn làm việc → Tổng quan. Gộp các biểu đồ của MISA, tính từ chứng từ đã có; không có bảng riêng.
 *
 * `[GIẢ ĐỊNH]` định nghĩa:
 * - Doanh thu giống Thống kê bán hàng: tiền hàng trừ chiết khấu, chưa thuế, trừ hàng bị trả lại.
 * - Lợi nhuận = giá bán − giá nhập, giống Thống kê bán hàng `[XÁC NHẬN]` 10/12/2026; không trừ chi phí khác.
 * - Quá hạn, tuổi nợ: cùng cách tính với trang Công nợ (`debtAging`).
 */
export interface DashboardParams {
  from: ISODate;
  to: ISODate;
}

export interface DashboardMonth {
  /** `YYYY-MM`. */
  key: string;
  revenue: number;
  /** Doanh thu của các dòng chưa xuất kho nên chưa có giá vốn. */
  uncosted: number;
  cogs: number;
  receipts: number;
  payments: number;
}

export type AgingKey = 'noDue' | 'notDue' | 'd30' | 'd60' | 'over60';
export const DASH_AGING_LABELS: Record<AgingKey, string> = { noDue: 'Không có hạn nợ', notDue: 'Chưa đến hạn', d30: 'Quá 1–30 ngày', d60: '31–60 ngày', over60: 'Trên 60 ngày' };

export interface DebtSummary {
  /** Còn nợ theo hóa đơn = trong hạn + quá hạn. */
  total: number;
  overdue: number;
  /** Thu (trả) trước, giảm trừ chưa gắn hóa đơn. */
  prepaid: number;
  aging: Record<AgingKey, number>;
  /** Đối tượng quá hạn nhiều nhất; `days` là số ngày của hóa đơn quá hạn lâu nhất. */
  topOverdue: { partnerId: ID; code: string; name: string; overdue: number; days: number }[];
}

export interface Dashboard {
  /** Ngày chốt số dư: cuối kỳ nhưng không quá hôm nay. */
  asOf: ISODate;
  revenue: number;
  prevRevenue: number;
  cogs: number;
  uncostedRevenue: number;
  cash: number;
  bank: number;
  months: DashboardMonth[];
  receivable: DebtSummary;
  payable: DebtSummary;
  topItems: { itemId: ID; name: string; revenue: number }[];
  stock: { value: number; out: number; negative: number; belowMin: number };
}
