/**
 * Đối trừ chứng từ và bù trừ công nợ (Bán hàng, Mua hàng → Đối trừ chứng từ, Bỏ đối trừ, Bù trừ công nợ).
 * Đối trừ trừ phần thu (chi) trước, giảm trừ khác vào hóa đơn còn nợ của cùng một đối tượng, không đổi số dư tài
 * khoản nên không có bút toán. Bù trừ công nợ cấn nợ phải thu 131 với nợ phải trả 331 của cùng một đối tượng nên
 * có chứng từ và bút toán Nợ 331 / Có 131.
 */
import type { ID, ISODate } from './common';
import type { DebtDoc, DebtDocKind, DebtKind } from './debt';

/** Một cặp: chứng từ thanh toán (hoặc giảm trừ) đối trừ vào một chứng từ công nợ. Giữ bản chụp để bỏ đối trừ vẫn hiện được. */
export interface DebtOffsetLine {
  id: ID;
  /** Mã dòng "thu trước, giảm trừ khác" của công nợ (`DebtDoc.id`). */
  paymentDocId: ID;
  paymentKind: DebtDocKind;
  paymentDate: ISODate;
  paymentNo: string;
  /** Mã chứng từ công nợ (`DebtDoc.id`), tức hóa đơn bị trừ. */
  debtDocId: ID;
  debtKind: DebtDocKind;
  debtDate: ISODate;
  debtNo: string;
  invoiceNo: string;
  amount: number;
}

export interface DebtOffset {
  id: ID;
  kind: DebtKind;
  partnerId: ID;
  /** Ngày đối trừ. */
  offsetDate: ISODate;
  lines: DebtOffsetLine[];
}

/** Chứng từ bù trừ công nợ của một đối tượng vừa là khách hàng vừa là nhà cung cấp. */
export interface DebtNettingLine {
  docId: ID;
  docKind: DebtDocKind;
  docDate: ISODate;
  docNo: string;
  invoiceNo: string;
  amount: number;
}

export interface DebtNetting {
  id: ID;
  voucherNo: string;
  partnerId: ID;
  partnerCode: string;
  partnerName: string;
  /** Ngày bù trừ, cũng là ngày hạch toán. */
  date: ISODate;
  description: string;
  receivables: DebtNettingLine[];
  payables: DebtNettingLine[];
  amount: number;
}

export interface OffsetCandidates {
  /** Chứng từ thanh toán còn "chưa đối trừ". */
  payments: DebtDoc[];
  /** Chứng từ công nợ còn nợ. */
  debts: DebtDoc[];
}

/** Một đối tượng trong bước chọn của "Đối trừ chứng từ nhiều đối tượng". */
export interface OffsetPartnerRow {
  partnerId: ID;
  code: string;
  name: string;
  groupCodes: string[];
  taxCode: string;
  address: string;
  /** Tổng thanh toán chưa đối trừ. */
  paymentTotal: number;
  /** Tổng công nợ chưa đối trừ. */
  debtTotal: number;
}

export interface OffsetPair {
  paymentDocId: ID;
  debtDocId: ID;
  amount: number;
}

export interface OffsetPreview {
  partnerId: ID;
  code: string;
  name: string;
  paymentBefore: number;
  paymentOffset: number;
  debtBefore: number;
  debtOffset: number;
  pairs: DebtOffsetLine[];
}

/** Tên loại chứng từ ở hộp đối trừ. */
export function debtDocTypeLabel(doc: Pick<DebtDoc, 'docKind'>, kind: DebtKind): string {
  const receivable = kind === 'receivable';
  switch (doc.docKind) {
    case 'opening':
      return receivable ? 'Công nợ đầu kỳ khách hàng' : 'Công nợ đầu kỳ nhà cung cấp';
    case 'salesVoucher':
      return 'Bán hàng chưa thu tiền';
    case 'purchaseVoucher':
      return 'Mua hàng chưa thanh toán';
    case 'salesReturn':
      return 'Hàng bán trả lại';
    case 'purchaseReturn':
      return 'Trả lại hàng mua';
    case 'cashVoucher':
      return receivable ? 'Phiếu thu tiền khách hàng' : 'Phiếu chi tiền nhà cung cấp';
    case 'netting':
      return 'Bù trừ công nợ';
    case 'glVoucher':
      return 'Chứng từ nghiệp vụ khác';
  }
}

/**
 * Đợt thu nợ: đặt mục tiêu thu hồi công nợ phải thu trong một khoảng thời gian `[GIẢ ĐỊNH]` chỉ lưu thông tin
 * (MISA không có danh sách, nhập rồi cất), chưa gắn phiếu thu nào.
 */
export interface CollectionDrive {
  id: string;
  name: string;
  fromDate: string;
  toDate: string;
  /** Tổng công nợ phải thu tại thời điểm lập đợt (có thể sửa). */
  totalDebt: number;
  /** Mục tiêu thu được, theo % của tổng công nợ và theo số tiền. */
  targetPercent: number;
  targetAmount: number;
  note: string;
  createdAt: string;
}

export type CollectionDriveInput = Omit<CollectionDrive, 'id' | 'createdAt'>;
