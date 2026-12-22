/** Phiếu thu, phiếu chi tiền mặt (Quỹ → Thu/chi tiền), trường theo ảnh MISA. */
import type { ID, ISODate, Authored } from './common';
import { uid } from './id';

export type CashKind = 'receipt' | 'payment';
export const CASH_KIND_LABEL: Record<CashKind, string> = { receipt: 'Phiếu thu', payment: 'Phiếu chi' };
/** Phương thức chi tiền gửi (ô "Phương thức thanh toán" của form): ủy nhiệm chi, séc chuyển khoản, séc tiền mặt (ảnh MISA 07/12/2026). */
export type BankPayMethod = 'transfer' | 'cheque' | 'chequeCash';
export const BANK_PAY_LABEL: Record<BankPayMethod, string> = { transfer: 'Ủy nhiệm chi', cheque: 'Séc chuyển khoản', chequeCash: 'Séc tiền mặt' };
/** Tiền tố số chứng từ: UNC, SCK, STM. */
export const BANK_PAY_PREFIX: Record<BankPayMethod, string> = { transfer: 'UNC', cheque: 'SCK', chequeCash: 'STM' };
export const BANK_PAY_METHODS: BankPayMethod[] = ['transfer', 'cheque', 'chequeCash'];

/** Tên chứng từ theo phương thức: tiền gửi là "Thu tiền gửi", chi là ủy nhiệm chi hoặc séc (ảnh MISA). */
export const cashDocLabel = (kind: CashKind, method: CashMethod, bankPayMethod: BankPayMethod | null = null) =>
  method === 'bank' ? (kind === 'receipt' ? 'Thu tiền gửi' : BANK_PAY_LABEL[bankPayMethod ?? 'transfer']) : CASH_KIND_LABEL[kind];

export interface CashReason {
  value: string;
  label: string;
  /** TK đối ứng gợi ý cho dòng hạch toán. */
  account: string;
}

/** Lý do nộp theo ảnh MISA; TK gợi ý là [GIẢ ĐỊNH], sửa tay được. */
export const CASH_RECEIPT_REASONS: CashReason[] = [
  { value: 'bankWithdrawal', label: 'Rút tiền gửi về nộp quỹ', account: '1121' },
  { value: 'vatRefund', label: 'Thu hoàn thuế GTGT', account: '1331' },
  { value: 'advanceRefund', label: 'Thu hoàn ứng', account: '141' },
  { value: 'other', label: 'Thu khác', account: '131' },
];
/** [GIẢ ĐỊNH] Chưa có ảnh phiếu chi: lấy hai lý do thấy trên danh sách. */
export const CASH_PAYMENT_REASONS: CashReason[] = [
  { value: 'other', label: 'Chi khác', account: '642' },
  { value: 'staffAdvance', label: 'Tạm ứng cho nhân viên', account: '141' },
  // Lý do của hộp Nộp thuế, Nộp bảo hiểm (FSD); TK gợi ý [GIẢ ĐỊNH].
  { value: 'taxPayment', label: 'Nộp thuế', account: '3331' },
  { value: 'insurancePayment', label: 'Nộp bảo hiểm', account: '3383' },
];
export const cashReasonsOf = (kind: CashKind) => (kind === 'receipt' ? CASH_RECEIPT_REASONS : CASH_PAYMENT_REASONS);
/** TK tiền mặt. */
export const CASH_ACCOUNT = '1111';
/** TK tiền gửi ngân hàng. */
export const BANK_ACCOUNT = '1121';

/** Tiền mặt hay tiền gửi: chỉ khác TK tiền (1111 hay 1121), cách lập phiếu và trừ công nợ giữ nguyên `[XÁC NHẬN]` 07/12/2026. */
export type CashMethod = 'cash' | 'bank';
export const CASH_METHOD_LABEL: Record<CashMethod, string> = { cash: 'Tiền mặt', bank: 'Tiền gửi' };
export const cashAccountOf = (method: CashMethod) => (method === 'bank' ? BANK_ACCOUNT : CASH_ACCOUNT);

/** Tài khoản ngân hàng của công ty (`fund_account` loại BANK trong SQL v9), chọn ở "Nộp vào TK" của phiếu tiền gửi. */
/** Các lựa chọn của ô "Ngầm định khi" (ảnh MISA 08/12/2026). */
export type BankDefaultFor = 'payment' | 'receipt' | 'both';
export const BANK_DEFAULT_LABEL: Record<BankDefaultFor, string> = { payment: 'Chi tiền gửi', receipt: 'Thu tiền gửi', both: 'Thu/chi tiền gửi' };
export const BANK_DEFAULTS: BankDefaultFor[] = ['payment', 'receipt', 'both'];

export interface CompanyBankAccount {
  id: ID;
  /** Số tài khoản (ảnh MISA có kèm chữ gợi nhớ, ví dụ "0001... MB"). */
  accountNumber: string;
  bankId: ID;
  /** Tên đầy đủ của ngân hàng, đổi theo danh mục Ngân hàng. */
  bankName: string;
  branch: string;
  /** Tỉnh/TP. */
  province: string;
  /** Địa chỉ chi nhánh. */
  branchAddress: string;
  /** Chủ tài khoản. */
  holder: string;
  /** "Ngầm định khi": phiếu tiền gửi mới tự chọn tài khoản này; để trống được. */
  defaultFor: BankDefaultFor | '';
  description: string;
  isActive: boolean;
}
export type CompanyBankAccountInput = Omit<CompanyBankAccount, 'id'>;

/** Danh mục Ngân hàng (ảnh MISA 08/12/2026). */
export interface Bank {
  id: ID;
  /** Tên viết tắt. */
  shortName: string;
  fullName: string;
  nameEn: string;
  headOfficeAddress: string;
  description: string;
  /** Ảnh logo dạng data URL; để trống được. */
  logo: string;
  isActive: boolean;
}
export type BankInput = Omit<Bank, 'id'>;

/** Danh mục Khoản mục chi phí, cây nhiều cấp. */
export interface ExpenseItem {
  id: ID;
  code: string;
  name: string;
  parentId: ID | null;
  description: string;
  isActive: boolean;
}
export type ExpenseItemInput = Omit<ExpenseItem, 'id'>;

export interface CashLine {
  id: ID;
  description: string;
  debitAccount: string;
  creditAccount: string;
  amount: number;
  /** Đối tượng của dòng (khách hàng, nhà cung cấp, nhân viên). */
  partnerId: ID | null;
  partnerCode: string;
  partnerName: string;
  bankAccount: string;
  /* Tab "2. Thuế" của phiếu chi (hóa đơn đầu vào của khoản chi), cột `cash_voucher_line` trong SQL v9. */
  vatAccount: string;
  vatAmount: number;
  vatRate: number;
  preTaxAmount: number;
  invoiceDate: string;
  invoiceNo: string;
  /** Nhóm HHDV mua vào, 1 đến 5 (`purchase_goods_group`). */
  purchaseGoodsGroup: string;
  vendorId: ID | null;
  vendorCode: string;
  vendorName: string;
  vendorTaxCode: string;
  department: string;
  project: string;
  salesOrder: string;
  salesContract: string;
  incomeExpenseItem: string;
  loanNo: string;
  statCode: string;
}

/** Phần phiếu thu (chi) trừ vào một hóa đơn: số tiền và chiết khấu thanh toán. */
export interface CashSettlement {
  /** 'opening' = trừ vào số dư công nợ đầu kỳ. */
  docKind: 'salesVoucher' | 'purchaseVoucher' | 'opening';
  docId: ID;
  amount: number;
  discount: number;
}

export interface CashVoucher extends Authored {
  id: ID;
  kind: CashKind;
  /** Tiền mặt hay tiền gửi. */
  method: CashMethod;
  /** Tài khoản ngân hàng của phiếu tiền gửi (Nộp vào TK, Chi từ TK); phiếu tiền mặt để trống. */
  bankAccountId: ID | null;
  /** Phương thức chi của phiếu chi tiền gửi; phiếu thu và phiếu tiền mặt để trống. */
  bankPayMethod: BankPayMethod | null;
  /** Tài khoản nhận (số, ngân hàng) của ủy nhiệm chi, séc chuyển khoản. */
  receiverAccountNo: string;
  receiverBankName: string;
  /** Séc tiền mặt: người lĩnh tiền là `person`; thêm số CMND, ngày cấp, nơi cấp. */
  idNo: string;
  idIssueDate: ISODate | '';
  idIssuePlace: string;
  voucherNo: string;
  postingDate: ISODate;
  voucherDate: ISODate;
  partnerId: ID | null;
  partnerCode: string;
  partnerName: string;
  address: string;
  /** Người nộp (phiếu thu) hoặc người nhận (phiếu chi). */
  person: string;
  reason: string;
  reasonText: string;
  employeeId: ID | null;
  attached: string;
  referenceNote: string;
  currencyCode: string;
  exchangeRate: number;
  lines: CashLine[];
  /** Có khi lập bằng "Thu tiền khách hàng" hoặc "Trả tiền nhà cung cấp"; khi đó không sửa dòng hạch toán. */
  settlements: CashSettlement[];
}

export type CashVoucherInput = Omit<CashVoucher, 'id'>;
export interface CashListParams {
  from: ISODate;
  to: ISODate;
  method: CashMethod;
  /** Lọc theo tài khoản ngân hàng (trang Ngân hàng). */
  bankAccountId?: ID | null;
}

export function createEmptyCashLine(): CashLine {
  return {
    id: uid(),
    description: '',
    debitAccount: '',
    creditAccount: '',
    amount: 0,
    partnerId: null,
    partnerCode: '',
    partnerName: '',
    bankAccount: '',
    vatAccount: '',
    vatAmount: 0,
    vatRate: 0,
    preTaxAmount: 0,
    invoiceDate: '',
    invoiceNo: '',
    purchaseGoodsGroup: '',
    vendorId: null,
    vendorCode: '',
    vendorName: '',
    vendorTaxCode: '',
    department: '',
    project: '',
    salesOrder: '',
    salesContract: '',
    incomeExpenseItem: '',
    loanNo: '',
    statCode: '',
  };
}

/** Giá trị mặc định của các trường chỉ có ở phiếu tiền gửi, để phiếu tạo bằng mã (thu tiền hộp, mẫu) khỏi phải ghi từng trường. */
export const emptyCashVoucherExtras = (): Pick<CashVoucher, 'bankPayMethod' | 'receiverAccountNo' | 'receiverBankName' | 'idNo' | 'idIssueDate' | 'idIssuePlace'> => ({
  bankPayMethod: null,
  receiverAccountNo: '',
  receiverBankName: '',
  idNo: '',
  idIssueDate: '',
  idIssuePlace: '',
});

export const cashTotalOf = (lines: Pick<CashLine, 'amount'>[]) => lines.reduce((sum, l) => sum + (Number(l.amount) || 0), 0);

/** Dòng ở danh sách: phiếu lập ở Quỹ, và phiếu sinh kèm từ chứng từ bán, mua, hàng trả lại. */
export interface CashListRow extends Authored {
  id: ID;
  /** 'cash': phiếu lập ở Quỹ; còn lại mở bằng form của chứng từ sinh ra phiếu. */
  source: 'cash' | 'bankTransfer' | 'salesVoucher' | 'purchaseVoucher' | 'salesReturn' | 'purchaseReturn';
  /** Chuyển tiền nội bộ không tính vào tổng thu, chi (kind chỉ để lọc). */
  kind: CashKind;
  method: CashMethod;
  /** Tên chứng từ ở cột "Loại chứng từ": Phiếu thu, Thu tiền gửi, Ủy nhiệm chi, Chuyển tiền nội bộ... */
  docLabel: string;
  bankAccountId: ID | null;
  /** Chuyển tiền nội bộ: tài khoản đến (tài khoản đi là `bankAccountId`). */
  toBankAccountId?: ID | null;
  /** Số tài khoản ngân hàng, cột "Số tài khoản NH" của danh sách tiền gửi. */
  bankAccountNo: string;
  postingDate: ISODate;
  voucherDate: ISODate;
  voucherNo: string;
  partnerName: string;
  description: string;
  amount: number;
  /** "Lý do thu/chi" của danh sách. */
  reasonLabel: string;
  lines: { id: ID; description: string; debitAccount: string; creditAccount: string; amount: number; partnerCode: string; partnerName: string }[];
}

/** Hộp Nộp thuế, Nộp bảo hiểm: chọn khoản phải nộp rồi lập một phiếu chi. */
export type LiabilityKind = 'tax' | 'insurance';

/** Một khoản phải nộp (thuế, bảo hiểm) ở lưới "Khoản phải nộp". Số phải nộp lấy từ sổ cái khi có dữ liệu. */
export interface CashLiability {
  id: ID;
  /** Khoản phải nộp, ví dụ "Thuế GTGT đầu ra". */
  name: string;
  /** TK phải nộp (Nợ của dòng phiếu chi), ví dụ 3331. */
  account: string;
  /** Số phải nộp. */
  amount: number;
}

/** Bốn loại thuế của chứng từ mua hàng nhập khẩu ở hộp Nộp thuế (Thuế hàng nhập khẩu). */
export type ImportTaxKey = 'import' | 'special' | 'environment' | 'vat';
export const IMPORT_TAX_LABEL: Record<ImportTaxKey, string> = {
  import: 'Thuế nhập khẩu',
  special: 'Thuế tiêu thụ đặc biệt',
  environment: 'Thuế bảo vệ môi trường',
  vat: 'Thuế GTGT',
};
/** Nhãn ngắn ở ô tích chọn. */
export const IMPORT_TAX_SHORT: Record<ImportTaxKey, string> = { import: 'Thuế nhập khẩu', special: 'Thuế TTĐB', environment: 'Thuế BVMT', vat: 'Thuế GTGT' };
export const IMPORT_TAX_KEYS: ImportTaxKey[] = ['import', 'special', 'environment', 'vat'];

/**
 * Một chứng từ mua hàng có thuế nhập khẩu còn phải nộp. Chứng từ mua hiện chưa có các trường thuế nhập khẩu, TTĐB, BVMT
 * nên danh sách để trống; khi thêm trường vào chứng từ mua thì lấy ở đây `[XÁC NHẬN]` 07/12/2026.
 */
export interface ImportTaxDoc {
  id: ID;
  postingDate: ISODate;
  voucherDate: ISODate;
  voucherNo: string;
  invoiceNo: string;
  /** Số phải nộp và TK thuế (Nợ của dòng phiếu chi) của từng loại thuế. */
  parts: Record<ImportTaxKey, { payable: number; account: string }>;
  /** TKĐƯ thuế GTGT (133 thì có thể loại khỏi danh sách). */
  vatCreditAccount: string;
  /** TK thuế GTGT khấu trừ. */
  vatDeductAccount: string;
}

/** Một hóa đơn còn nợ để chọn ở hộp "Thu tiền khách hàng" hoặc "Trả tiền nhà cung cấp". */
export interface SettleDoc {
  id: ID;
  /** 'opening' = trừ vào số dư công nợ đầu kỳ. */
  docKind: 'salesVoucher' | 'purchaseVoucher' | 'opening';
  docId: ID;
  /** Đối tượng của hóa đơn (hộp "hàng loạt" gộp nhiều khách hàng). */
  partnerId: ID;
  partnerCode: string;
  partnerName: string;
  voucherDate: ISODate;
  voucherNo: string;
  invoiceNo: string;
  /** Ngày hóa đơn, cột của hộp Trả tiền nhà cung cấp. */
  invoiceDate: ISODate | null;
  description: string;
  dueDate: ISODate | null;
  /** Số phải thu (trả) theo hóa đơn. */
  amount: number;
  /** Số chưa thu (trả). */
  outstanding: number;
  paymentTerm: string;
  employeeId: ID | null;
}

/** Một dòng của phiếu Chuyển tiền nội bộ (tab "1. Chi tiết"). */
export interface BankTransferLine {
  id: ID;
  description: string;
  debitAccount: string;
  creditAccount: string;
  amount: number;
  project: string;
}

/**
 * Chuyển tiền nội bộ giữa hai tài khoản ngân hàng của công ty, một phiếu (ảnh MISA 07/12/2026). Ở BE là `cash_voucher`
 * doc_type INTERNAL_TRANSFER, tài khoản đích ở `cash_voucher_line.bank_fund_id` (CHANGES_FSD_DB mục 4).
 */
export interface BankTransfer {
  id: ID;
  /** Số chứng từ, ví dụ CTNB0774. */
  transferNo: string;
  postingDate: ISODate;
  voucherDate: ISODate;
  fromAccountId: ID | null;
  toAccountId: ID | null;
  /** Lý do chuyển. */
  reason: string;
  referenceNote: string;
  currencyCode: string;
  exchangeRate: number;
  lines: BankTransferLine[];
}

export type BankTransferInput = Omit<BankTransfer, 'id'>;

export function createEmptyBankTransferLine(): BankTransferLine {
  return { id: uid(), description: '', debitAccount: BANK_ACCOUNT, creditAccount: BANK_ACCOUNT, amount: 0, project: '' };
}

export const bankTransferTotalOf = (lines: Pick<BankTransferLine, 'amount'>[]) => lines.reduce((sum, l) => sum + (Number(l.amount) || 0), 0);
