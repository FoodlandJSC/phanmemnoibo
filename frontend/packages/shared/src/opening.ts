/**
 * Số dư ban đầu (Nghiệp vụ → Nhập số dư ban đầu), theo ảnh MISA 08/12/2026.
 * SQL v9 mới có tồn đầu kỳ (phiếu nhập loại 0); số dư tài khoản, ngân hàng, công nợ chưa có bảng, xem docs/HANDOVER.md.
 */
import type { ID, ISODate } from './common';
import type { AccountObjectKind } from './accounts';

export interface OpeningAmounts {
  debit: number;
  credit: number;
}

/** Số dư của tài khoản không theo dõi chi tiết theo đối tượng hay tài khoản ngân hàng. */
export interface AccountOpening extends OpeningAmounts {
  id: ID;
  accountNo: string;
}

export interface BankOpening extends OpeningAmounts {
  id: ID;
  bankAccountId: ID;
  accountNo: string;
}

/** Dòng "Chi tiết theo nhân viên, đơn vị, đơn hàng, hợp đồng". Đơn hàng, hợp đồng, khế ước của phần mềm cũ nên gõ tay. */
export interface PartnerOpeningDetail extends OpeningAmounts {
  id: ID;
  /** Không có ở công nợ nhân viên. */
  employeeId: ID | null;
  departmentCode: string;
  purchaseOrder: string;
  salesOrder: string;
  purchaseContract: string;
  salesContract: string;
  loanNo: string;
}

/** Dòng "Chi tiết theo Hóa đơn" (chỉ khách hàng, nhà cung cấp). */
export interface PartnerOpeningInvoice {
  id: ID;
  date: ISODate | '';
  docNo: string;
  dueDate: ISODate | null;
  /** Giá trị hóa đơn. */
  amount: number;
  /** Số còn phải thu (phải trả). */
  outstanding: number;
  /** Số thu trước (trả trước). */
  prepaid: number;
  employeeId: ID | null;
}

export interface PartnerOpening extends OpeningAmounts {
  id: ID;
  kind: AccountObjectKind;
  accountNo: string;
  partnerId: ID;
  details: PartnerOpeningDetail[];
  invoices: PartnerOpeningInvoice[];
}

/**
 * Số dư của đối tượng khi đã nhập chi tiết; null = chưa có chi tiết, gõ thẳng ở hộp số dư.
 * Theo ảnh MISA: Nợ, Có của tab 1 bù trừ nhau còn một bên. [GIẢ ĐỊNH] Chỉ có chi tiết hóa đơn thì tính từ hóa đơn.
 */
export function partnerOpeningBalance(
  kind: AccountObjectKind,
  details: PartnerOpeningDetail[],
  invoices: PartnerOpeningInvoice[],
): OpeningAmounts | null {
  let net: number;
  if (details.length > 0) {
    net = details.reduce((sum, d) => sum + d.debit - d.credit, 0);
  } else if (invoices.length > 0) {
    const owed = invoices.reduce((sum, v) => sum + v.outstanding - v.prepaid, 0);
    net = kind === 'vendor' ? -owed : owed;
  } else {
    return null;
  }
  return net >= 0 ? { debit: net, credit: 0 } : { debit: 0, credit: -net };
}

export type BankOpeningRow = BankOpening & { bankAccountNo: string; bankName: string };
export type PartnerOpeningRow = PartnerOpening & { code: string; name: string };

export interface OpeningOverview {
  accounts: AccountOpening[];
  banks: BankOpeningRow[];
  partners: PartnerOpeningRow[];
  /** Ngày của số dư đầu kỳ (Hệ thống → Khóa sổ). */
  openingDate: ISODate;
}

/** Một dòng tồn đầu kỳ: một lô nhập, số lượng theo ĐVT được chọn, quy về đơn vị chính. */
export interface OpeningStockLine {
  id: ID;
  receiptDate: ISODate;
  receiptNo: string;
  itemId: ID | null;
  itemCode: string;
  itemName: string;
  warehouseCode: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  /** Giá trị tồn chưa thuế (đối chiếu với số dư TK kho); mặc định = số lượng × đơn giá, sửa được. */
  value: number;
  /** % thuế GTGT và tiền thuế. Giá vốn của lô (phân tích lãi lỗ, định giá bán) = `value` + `vatAmount`. */
  vatRate: number;
  vatAmount: number;
  lotNo: string;
  expiryDate: ISODate | null;
  /** Tỷ lệ chuyển đổi từ ĐVT được chọn về đơn vị chính. */
  rate: number;
  operator: '*' | '/';
  /** Người thực hiện đã thêm dòng; null = dòng mới chưa cất. */
  performerId: ID | null;
}

/** Số lượng theo đơn vị chính. */
export const openingMainQuantity = (line: Pick<OpeningStockLine, 'quantity' | 'rate' | 'operator'>) =>
  line.operator === '*' ? line.quantity * line.rate : line.quantity / (line.rate || 1);

/** Kết quả "Kiểm tra công nợ HĐ, tồn kho VTHH": chỗ số dư đầu kỳ chưa khớp chi tiết. */
export interface OpeningDebtIssue {
  kind: AccountObjectKind;
  accountNo: string;
  code: string;
  name: string;
  /** Số dư còn phải thu (khách hàng) hoặc còn phải trả (nhà cung cấp). */
  balance: number;
  /** Tổng các hóa đơn đã nhập chi tiết. */
  invoiceTotal: number;
  reason: string;
}

export interface OpeningStockIssue {
  accountNo: string;
  /** Số dư Nợ ròng của tài khoản ở tab "Số dư tài khoản". */
  ledger: number;
  /** Tổng giá trị tồn kho đầu kỳ của các mặt hàng hạch toán vào tài khoản này. */
  stock: number;
}

export interface OpeningCheck {
  debts: OpeningDebtIssue[];
  stock: OpeningStockIssue[];
}

/** Tiền thuế GTGT cộng thêm vào giá chưa thuế. */
export const openingVat = (value: number, rate: number) => Math.round((value * rate) / 100);
