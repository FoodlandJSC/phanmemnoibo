import type { ID, ISODate, Authored } from './common';

/**
 * Phiếu xuất kho lập trực tiếp ở Kho (loại "Khác": xuất sử dụng, hủy hàng, biếu tặng...).
 * Phiếu xuất bán hàng sinh từ chứng từ bán, phiếu xuất trả hàng mua sinh từ chứng từ trả lại, không nằm ở đây.
 */
export const STOCK_ISSUE_TYPE_LABEL = '4. Khác (Xuất sử dụng, góp vốn, hủy hàng...)';
export const STOCK_ISSUE_NAME = 'Xuất kho khác';
/** TK Nợ điền sẵn, sửa được. [GIẢ ĐỊNH] 642 (chi phí quản lý). */
export const ISSUE_DEBIT_ACCOUNT = '642';

export interface StockIssueLine {
  id: ID;
  itemId: ID;
  itemCode: string;
  itemName: string;
  /** Kho của lô đã chọn. */
  warehouseCode: string;
  debitAccount: string;
  creditAccount: string;
  specCode: string;
  unit: string;
  quantity: number;
  /** Đơn giá = giá vốn của lô đã chọn (đích danh). */
  unitPrice: number;
  amount: number;
  /** Lô (phiếu nhập) được chọn để xuất. */
  lotId: ID | null;
  receiptNo: string;
  lotNo: string;
  expiryDate: ISODate | null;
  /** Số CT đối trừ, số khế ước. */
  offsetNo: string;
  loanNo: string;
  /* Tab Thống kê */
  objectCode: string;
  objectName: string;
  expenseItem: string;
  department: string;
  statCode: string;
}

export interface StockIssueDoc {
  id: ID;
  issueNo: string;
  postingDate: ISODate;
  voucherDate: ISODate;
  /** Đối tượng: khách hàng, nhà cung cấp hoặc nhân viên. */
  objectId: ID | null;
  objectCode: string;
  objectName: string;
  receiver: string;
  address: string;
  reason: string;
  attached: string;
  referenceNote: string;
  /** Tab "3. Khác". */
  deliveryPlace: string;
  lines: StockIssueLine[];
}

export type StockIssueDocInput = Omit<StockIssueDoc, 'id'>;

export function createEmptyIssueLine(): StockIssueLine {
  return {
    id: '',
    itemId: '',
    itemCode: '',
    itemName: '',
    warehouseCode: '',
    debitAccount: ISSUE_DEBIT_ACCOUNT,
    creditAccount: '',
    specCode: '',
    unit: '',
    quantity: 1,
    unitPrice: 0,
    amount: 0,
    lotId: null,
    receiptNo: '',
    lotNo: '',
    expiryDate: null,
    offsetNo: '',
    loanNo: '',
    objectCode: '',
    objectName: '',
    expenseItem: '',
    department: '',
    statCode: '',
  };
}

export function computeIssueLine(line: StockIssueLine): StockIssueLine {
  const quantity = Number(line.quantity) || 0;
  const unitPrice = Number(line.unitPrice) || 0;
  return { ...line, quantity, unitPrice, amount: Math.round(quantity * unitPrice) };
}

export const stockIssueNumberOf = (doc: Pick<StockIssueDoc, 'issueNo'>) => doc.issueNo;

/**
 * Chuyển kho nội bộ: đổi hàng từ kho này sang kho khác, giữ nguyên lô, hạn dùng và giá vốn.
 * Tổng tồn không đổi nên không tính là nhập, xuất.
 */
export interface StockTransferLine {
  id: ID;
  itemId: ID;
  itemCode: string;
  itemName: string;
  /** Kho của lô đã chọn. */
  fromWarehouse: string;
  toWarehouse: string;
  debitAccount: string;
  creditAccount: string;
  specCode: string;
  unit: string;
  quantity: number;
  /** Giá vốn của lô, không đổi khi chuyển. */
  unitPrice: number;
  amount: number;
  lotId: ID | null;
  receiptNo: string;
  lotNo: string;
  expiryDate: ISODate | null;
  statCode: string;
  offsetNo: string;
}

export interface StockTransfer extends Authored {
  id: ID;
  transferNo: string;
  postingDate: ISODate;
  voucherDate: ISODate;
  /** Người vận chuyển: nhân viên (hoặc gõ tên). */
  transporterId: ID | null;
  transporterName: string;
  description: string;
  referenceNote: string;
  lines: StockTransferLine[];
}

export type StockTransferInput = Omit<StockTransfer, 'id'>;

export function createEmptyTransferLine(): StockTransferLine {
  return {
    id: '',
    itemId: '',
    itemCode: '',
    itemName: '',
    fromWarehouse: '',
    toWarehouse: '',
    debitAccount: '',
    creditAccount: '',
    specCode: '',
    unit: '',
    quantity: 1,
    unitPrice: 0,
    amount: 0,
    lotId: null,
    receiptNo: '',
    lotNo: '',
    expiryDate: null,
    statCode: '',
    offsetNo: '',
  };
}

export function computeTransferLine(line: StockTransferLine): StockTransferLine {
  const quantity = Number(line.quantity) || 0;
  const unitPrice = Number(line.unitPrice) || 0;
  return { ...line, quantity, unitPrice, amount: Math.round(quantity * unitPrice) };
}

/** Một dòng của danh sách chuyển kho. */
export interface StockTransferRow extends Authored {
  id: ID;
  postingDate: ISODate;
  voucherDate: ISODate;
  transferNo: string;
  description: string;
  totalAmount: number;
  transporterName: string;
  fromWarehouses: string;
  toWarehouses: string;
  lines: StockTransferLine[];
}
