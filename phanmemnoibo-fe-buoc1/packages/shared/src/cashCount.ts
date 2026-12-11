/** Kiểm kê quỹ (biên bản kiểm kê tiền mặt), trường theo ảnh MISA và bảng `cash_count` của SQL v9. */
import type { ID, ISODate } from './common';
import { uid } from './id';

/** Mệnh giá mặc định của bảng kiểm kê (ảnh MISA: 1.000 đến 500.000). */
export const CASH_DENOMINATIONS = [1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000];

export interface CashCountDenomination {
  id: ID;
  denomination: number;
  /** Số lượng (tờ). */
  quantity: number;
  /** Số tiền = mệnh giá × số lượng. */
  amount: number;
  note: string;
}

export interface CashCountMember {
  id: ID;
  fullName: string;
  jobTitle: string;
  representative: string;
}

export interface CashCount {
  id: ID;
  /** Biên bản số, ví dụ KKQ00006. */
  countNo: string;
  countDate: ISODate;
  countTime: string;
  /** Kiểm kê đến ngày. */
  toDate: ISODate;
  currencyCode: string;
  purpose: string;
  referenceNote: string;
  /** I. Số dư theo sổ kế toán tiền mặt, chốt lúc kiểm. */
  bookBalance: number;
  denominations: CashCountDenomination[];
  members: CashCountMember[];
  /** Kết quả xử lý. */
  reason: string;
  conclusion: string;
  isResolved: boolean;
  /** Phiếu thu hoặc chi lập bằng "Xử lý chênh lệch". */
  adjustVoucherId: ID | null;
}

export type CashCountInput = Omit<CashCount, 'id'>;

/** Bản ghi kèm số phiếu xử lý chênh lệch, để hiển thị. */
export type CashCountDetail = CashCount & { adjustVoucherNo: string };

export const cashCountDenominationAmount = (d: Pick<CashCountDenomination, 'denomination' | 'quantity'>) =>
  (Number(d.denomination) || 0) * (Number(d.quantity) || 0);

/** II. Số kiểm kê thực tế. */
export const cashCountActual = (denominations: Pick<CashCountDenomination, 'denomination' | 'quantity'>[]) =>
  denominations.reduce((sum, d) => sum + cashCountDenominationAmount(d), 0);

/** III. Chênh lệch = I − II. Dương: sổ nhiều hơn thực tế (quỹ thiếu); âm: quỹ thừa. */
export const cashCountDifference = (bookBalance: number, denominations: Pick<CashCountDenomination, 'denomination' | 'quantity'>[]) =>
  bookBalance - cashCountActual(denominations);

export function createDefaultDenominations(): CashCountDenomination[] {
  return CASH_DENOMINATIONS.map((denomination) => ({ id: uid(), denomination, quantity: 0, amount: 0, note: '' }));
}

export function createEmptyCashCountMember(): CashCountMember {
  return { id: uid(), fullName: '', jobTitle: '', representative: '' };
}

/** Một dòng ở hộp "Đối chiếu chênh lệch ghi chép giữa kế toán và thủ quỹ". */
export interface CashReconcileRow {
  id: ID;
  /** 'cash': phiếu lập ở Quỹ; còn lại là phiếu sinh kèm chứng từ khác. */
  source: 'cash' | 'bankTransfer' | 'salesVoucher' | 'purchaseVoucher' | 'salesReturn' | 'purchaseReturn';
  kind: 'receipt' | 'payment';
  postingDate: ISODate;
  voucherNo: string;
  description: string;
  /** Số tiền trên sổ kế toán. */
  amount: number;
}
