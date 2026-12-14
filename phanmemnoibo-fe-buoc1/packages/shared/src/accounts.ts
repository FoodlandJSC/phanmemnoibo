/**
 * Danh mục Tài khoản (Hệ thống tài khoản, Tài khoản kết chuyển, Định khoản tự động, Tài khoản ngầm định), theo ảnh MISA 07/12/2026.
 * SQL v9 mới có bảng `account` (số, tên, cha, ngừng theo dõi): các trường còn lại cần người dùng duyệt, xem docs/HANDOVER.md.
 */
import type { ID } from './common';

/** Tính chất tài khoản. */
export type AccountNature = 'debit' | 'credit' | 'both' | 'none';
export const ACCOUNT_NATURE_LABEL: Record<AccountNature, string> = {
  debit: 'Dư Nợ',
  credit: 'Dư Có',
  both: 'Lưỡng tính',
  none: 'Không có số dư',
};
export const ACCOUNT_NATURES: AccountNature[] = ['debit', 'credit', 'both', 'none'];

/** Mức kiểm soát khi tích "Theo dõi chi tiết theo". */
export type TrackingLevel = 'warn' | 'required';
export const TRACKING_LEVEL_LABEL: Record<TrackingLevel, string> = { warn: 'Chỉ cảnh báo', required: 'Bắt buộc nhập' };

/** Loại đối tượng khi theo dõi chi tiết theo "Đối tượng". */
export type AccountObjectKind = 'vendor' | 'customer' | 'employee';
export const ACCOUNT_OBJECT_KIND_LABEL: Record<AccountObjectKind, string> = {
  vendor: 'Nhà cung cấp',
  customer: 'Khách hàng',
  employee: 'Nhân viên',
};

/**
 * Các mục "Theo dõi chi tiết theo" có mức kiểm soát. "Đối tượng THCP" và "Công trình" của MISA bỏ đi vì không cần
 * `[XÁC NHẬN]` 07/12/2026.
 */
export type AccountTrackingKey = 'salesOrder' | 'salesContract' | 'purchaseContract' | 'expenseItem' | 'department' | 'statCode';
export const ACCOUNT_TRACKING_LABEL: Record<AccountTrackingKey, string> = {
  salesOrder: 'Đơn đặt hàng',
  salesContract: 'Hợp đồng bán',
  purchaseContract: 'Hợp đồng mua',
  expenseItem: 'Khoản mục CP',
  department: 'Đơn vị',
  statCode: 'Mã thống kê',
};
export const ACCOUNT_TRACKING_KEYS: AccountTrackingKey[] = ['salesOrder', 'salesContract', 'purchaseContract', 'expenseItem', 'department', 'statCode'];

/** Một tài khoản; `code` là số tài khoản, `parentId` là "TK tổng hợp". Hợp với GroupRecord của trang cây. */
export interface Account {
  id: ID;
  code: string;
  name: string;
  parentId: ID | null;
  /** false = "Ngừng theo dõi". */
  isActive: boolean;
  description: string;
  nameEn: string;
  nameZh: string;
  nameKo: string;
  nature: AccountNature;
  /** Có hạch toán ngoại tệ. */
  foreignCurrency: boolean;
  trackObject: boolean;
  objectKind: AccountObjectKind;
  trackBankAccount: boolean;
  /** null = không tích. */
  tracking: Record<AccountTrackingKey, TrackingLevel | null>;
}

export type AccountInput = Omit<Account, 'id'>;

export const emptyAccountTracking = (): Account['tracking'] => ({
  salesOrder: null,
  salesContract: null,
  purchaseContract: null,
  expenseItem: null,
  department: null,
  statCode: null,
});

/** Loại kết chuyển. */
export type ClosingType = 'production' | 'businessResult';
export const CLOSING_TYPE_LABEL: Record<ClosingType, string> = {
  production: 'Kết chuyển chi phí sản xuất',
  businessResult: 'Kết chuyển xác định kết quả kinh doanh',
};
export const CLOSING_TYPES: ClosingType[] = ['production', 'businessResult'];

/** Bên kết chuyển; để trống được vì ảnh MISA có dòng kết chuyển chi phí sản xuất không ghi bên. */
export type ClosingSide = 'debit' | 'credit' | 'both';
export const CLOSING_SIDE_LABEL: Record<ClosingSide, string> = { debit: 'Nợ', credit: 'Có', both: 'Hai bên' };
export const CLOSING_SIDES: ClosingSide[] = ['debit', 'credit', 'both'];

/** Tài khoản kết chuyển cuối kỳ, ví dụ 511 → 911. */
export interface ClosingAccount {
  id: ID;
  /** Mã kết chuyển, ví dụ 511-911. */
  code: string;
  type: ClosingType;
  fromAccount: string;
  toAccount: string;
  /** Thứ tự kết chuyển. */
  order: number;
  side: ClosingSide | '';
  description: string;
  isActive: boolean;
}

export type ClosingAccountInput = Omit<ClosingAccount, 'id'>;

/** Loại chứng từ của định khoản tự động. */
export type AutoPostingDocType = 'cashReceipt' | 'cashPayment' | 'bankReceipt' | 'bankPayment' | 'other' | 'advanceSettlement';
export const AUTO_POSTING_DOC_LABEL: Record<AutoPostingDocType, string> = {
  cashReceipt: 'Thu tiền mặt',
  cashPayment: 'Chi tiền mặt',
  bankReceipt: 'Thu tiền gửi',
  bankPayment: 'Chi tiền gửi',
  other: 'Nghiệp vụ khác',
  advanceSettlement: 'Quyết toán tạm ứng',
};
export const AUTO_POSTING_DOC_TYPES: AutoPostingDocType[] = ['cashReceipt', 'cashPayment', 'bankReceipt', 'bankPayment', 'other', 'advanceSettlement'];

/** Định khoản tự động: gợi ý TK Nợ, TK Có theo từng nghiệp vụ. */
export interface AutoPosting {
  id: ID;
  docType: AutoPostingDocType;
  name: string;
  debitAccount: string;
  creditAccount: string;
}

export type AutoPostingInput = Omit<AutoPosting, 'id'>;

/** Một dòng chi tiết của tài khoản ngầm định: cột (TK Nợ, TK Có), các tài khoản được chọn, tài khoản ngầm định. */
export interface DefaultAccountDetail {
  id: ID;
  /** Tên cột, ví dụ "TK Nợ". */
  column: string;
  /** Lọc tài khoản: chỉ cho chọn trong các tài khoản này. */
  filterAccounts: string[];
  /** TK ngầm định, để trống được. */
  defaultAccount: string;
}

/** Tài khoản ngầm định theo loại chứng từ (ví dụ "Mua hàng trong nước nhập kho - Tiền mặt"), người dùng tự thêm. */
export interface DefaultAccount {
  id: ID;
  /** Tên loại chứng từ. */
  name: string;
  details: DefaultAccountDetail[];
}

export type DefaultAccountInput = Omit<DefaultAccount, 'id'>;

/** Loại tài sản cố định (ảnh MISA 08/12/2026), cây; hai tài khoản là ngầm định khi ghi tăng tài sản. */
export interface FixedAssetType {
  id: ID;
  code: string;
  name: string;
  parentId: ID | null;
  /** TK nguyên giá, để trống được. */
  assetAccount: string;
  /** TK khấu hao, để trống được. */
  depreciationAccount: string;
  description: string;
  isActive: boolean;
}
