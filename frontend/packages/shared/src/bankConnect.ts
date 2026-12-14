import type { ID, ISODate } from './common';

/**
 * Tra cứu qua ngân hàng điện tử `[GIẢ ĐỊNH]`: chưa kết nối ngân hàng thật nên số liệu do phần mềm mô phỏng từ sổ sách,
 * thêm vài giao dịch chỉ ngân hàng có (phí quản lý tài khoản, lãi tiền gửi) để thấy chênh lệch chưa ghi sổ.
 */
export interface BankBalanceInfo {
  accountId: ID;
  accountNumber: string;
  bankName: string;
  holder: string;
  /** Thời điểm tra cứu, định dạng đã hiển thị. */
  queriedAt: string;
  /** Số dư theo sổ sách của tài khoản. */
  bookBalance: number;
  /** Số dư ngân hàng báo. */
  bankBalance: number;
  /** Giao dịch ngân hàng đã có nhưng chưa ghi sổ: cộng (tiền vào) trừ (tiền ra). */
  unbookedNet: number;
  unbookedCount: number;
}

export interface BankTransaction {
  id: string;
  date: ISODate;
  content: string;
  /** Tiền ra khỏi tài khoản (ghi nợ). */
  debit: number;
  /** Tiền vào tài khoản (ghi có). */
  credit: number;
  /** Số dư sau giao dịch theo ngân hàng. */
  balance: number;
  /** Số chứng từ đã ghi sổ; trống nếu chưa ghi sổ. */
  voucherNo: string;
  booked: boolean;
}
