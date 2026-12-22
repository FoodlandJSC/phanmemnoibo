/** Công nợ phải thu khách hàng và phải trả nhà cung cấp. Tính từ chứng từ, không lưu riêng. */
import type { ID, ISODate } from './common';

export type DebtKind = 'receivable' | 'payable';
export type DebtDocKind = 'salesVoucher' | 'purchaseVoucher' | 'salesReturn' | 'purchaseReturn' | 'cashVoucher' | 'opening' | 'netting' | 'glVoucher';
export type DebtStatus = 'normal' | 'doubtful' | 'bad';

export const DEBT_STATUS_LABEL: Record<DebtStatus, string> = {
  normal: 'Nợ bình thường',
  doubtful: 'Nợ khó đòi',
  bad: 'Nợ không thể đòi',
};

/** Một dòng ở lưới "Chi tiết": hóa đơn còn nợ, hoặc chứng từ giảm trừ không gắn với hóa đơn nào. */
export interface DebtDoc {
  id: ID;
  docKind: DebtDocKind;
  /** Mã chứng từ gốc, để mở lại. */
  docId: ID;
  postingDate: ISODate;
  voucherDate: ISODate;
  voucherNo: string;
  invoiceDate: ISODate | null;
  invoiceNo: string;
  dueDate: ISODate | null;
  /** Phải thu (phải trả) theo hóa đơn. */
  amount: number;
  /** Đã thu (đã trả) và giảm trừ gắn với hóa đơn. */
  settled: number;
  /** Còn phải thu (trả) theo hóa đơn. */
  outstanding: number;
  /** Thu trước, giảm trừ khác: chứng từ không gắn với hóa đơn. */
  other: number;
  /** Còn phải thu (trả) = còn theo hóa đơn − thu trước, giảm trừ khác. */
  balance: number;
  status: DebtStatus;
  /** Dùng cho hộp thu tiền, trả tiền. */
  description?: string;
  paymentTerm?: string;
  employeeId?: ID | null;
  /** Phần đã đối trừ (hóa đơn đã trừ bằng chứng từ thanh toán, hoặc chứng từ thanh toán đã trừ vào hóa đơn). */
  offsetDone?: number;
}

export interface DebtRow {
  partnerId: ID;
  code: string;
  name: string;
  invoiceOutstanding: number;
  other: number;
  balance: number;
  address: string;
  taxCode: string;
  phone: string;
  mobile: string;
  fax: string;
  email: string;
  contactName: string;
  contactMobile: string;
  contactEmail: string;
  province: string;
  ward: string;
  groupCodes: string[];
  docs: DebtDoc[];
}

const DAY = 86_400_000;
/** Số ngày từ `from` đến `to` (dương nếu `to` sau `from`). */
export const daysBetween = (from: ISODate, to: ISODate) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

export const AGING_LABELS = ['0-30 ngày', '31-60 ngày', '61-90 ngày', '91-120 ngày', 'trên 120 ngày'] as const;
const OVERDUE_LABELS = ['1-30 ngày', '31-60 ngày', '61-90 ngày', '91-120 ngày', 'trên 120 ngày'] as const;
export const OVERDUE_AGING_LABELS = OVERDUE_LABELS;

export const AGING_RANGES = [30, 60, 90, 120];

/** Hạn thanh toán; không có hạn thì dùng ngày chứng từ, chỉ để sắp xếp và đếm ngày. */
export const dueOf = (doc: Pick<DebtDoc, 'dueDate' | 'voucherDate'>) => doc.dueDate ?? doc.voucherDate;

/** Quá hạn = có hạn thanh toán và hạn đã qua. Không có hạn nợ thì không tính quá hạn `[TỪ ẢNH]`. */
export const isOverdue = (doc: Pick<DebtDoc, 'dueDate'>, asOf: ISODate) => doc.dueDate !== null && daysBetween(doc.dueDate, asOf) > 0;

/**
 * Phân tích tuổi nợ của các hóa đơn còn nợ tính đến `asOf`, theo ba phần như MISA: không có hạn nợ, trước hạn
 * (chia theo số ngày còn lại) và quá hạn (chia theo số ngày đã quá).
 */
export function debtAging(docs: DebtDoc[], asOf: ISODate, ranges: number[] = AGING_RANGES) {
  const bucket = (days: number) => {
    const index = ranges.findIndex((limit) => days <= limit);
    return index < 0 ? ranges.length : index;
  };
  let noDue = 0;
  const before = new Array<number>(ranges.length + 1).fill(0);
  const overdue = new Array<number>(ranges.length + 1).fill(0);
  const status: Record<DebtStatus, number> = { normal: 0, doubtful: 0, bad: 0 };
  for (const doc of docs) {
    if (doc.outstanding <= 0) continue;
    status[doc.status] += doc.outstanding;
    if (doc.dueDate === null) noDue += doc.outstanding;
    else if (isOverdue(doc, asOf)) overdue[bucket(daysBetween(doc.dueDate, asOf))]! += doc.outstanding;
    else before[bucket(daysBetween(asOf, doc.dueDate))]! += doc.outstanding;
  }
  return { noDue, before, overdue, status };
}

/**
 * Mức độ quá hạn của một đối tượng, để biết đòi nợ (hoặc trả nợ) ai trước: đỏ khi có hóa đơn quá hạn trên `DEBT_LATE_DAYS` ngày,
 * vàng khi có hóa đơn quá hạn từ 1 đến `DEBT_LATE_DAYS` ngày, xanh khi chưa có hóa đơn nào quá hạn (kể cả hóa đơn không có hạn nợ).
 * `[ĐỀ XUẤT]` ngưỡng 30 ngày, chưa được người dùng duyệt.
 */
export type DebtLevel = 'late' | 'warn' | 'ok';
export const DEBT_LATE_DAYS = 30;
export const DEBT_LEVEL_ORDER: DebtLevel[] = ['late', 'warn', 'ok'];
export const DEBT_LEVEL_LABELS: Record<DebtLevel, string> = {
  late: `Quá hạn trên ${DEBT_LATE_DAYS} ngày`,
  warn: `Quá hạn 1–${DEBT_LATE_DAYS} ngày`,
  ok: 'Chưa quá hạn',
};

/** Số ngày đã quá hạn của một hóa đơn còn nợ; 0 nếu chưa quá hạn, không còn nợ hoặc không có hạn nợ. */
export function overdueDaysOf(doc: Pick<DebtDoc, 'dueDate' | 'outstanding'>, asOf: ISODate): number {
  if (doc.outstanding <= 0 || doc.dueDate === null) return 0;
  return Math.max(0, daysBetween(doc.dueDate, asOf));
}

export const levelOfDays = (days: number): DebtLevel => (days > DEBT_LATE_DAYS ? 'late' : days > 0 ? 'warn' : 'ok');

export interface DebtLevelInfo {
  level: DebtLevel;
  /** Số ngày quá hạn của hóa đơn quá hạn lâu nhất. */
  maxDays: number;
  /** Tổng tiền các hóa đơn đã quá hạn, không vượt quá số còn phải thu (trả) của đối tượng. */
  overdueAmount: number;
}

/** Mức độ quá hạn của một đối tượng tính đến `asOf`. Đối tượng không còn nợ ròng thì luôn là xanh. */
export function debtLevelOf(row: Pick<DebtRow, 'balance' | 'docs'>, asOf: ISODate): DebtLevelInfo {
  if (row.balance <= 0) return { level: 'ok', maxDays: 0, overdueAmount: 0 };
  let maxDays = 0;
  let overdueAmount = 0;
  for (const doc of row.docs) {
    const days = overdueDaysOf(doc, asOf);
    if (days <= 0) continue;
    maxDays = Math.max(maxDays, days);
    overdueAmount += doc.outstanding;
  }
  return { level: levelOfDays(maxDays), maxDays, overdueAmount: Math.min(overdueAmount, row.balance) };
}

/** Bộ lọc "PT theo tuổi nợ": mọi hóa đơn, chưa đến hạn hoặc quá hạn (cả hai chia theo số ngày). */
export type AgingFilter = 'all' | 'before' | 'overdue';
