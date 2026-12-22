import type { ID, ISODate, Authored } from './common';

/** Phiếu nhập lập trực tiếp ở Kho. Phiếu nhập mua hàng sinh từ chứng từ mua, không nằm ở đây. */
export type StockReceiptType = 'production' | 'salesReturn' | 'other';

export const STOCK_RECEIPT_TYPE_LABEL: Record<StockReceiptType, string> = {
  production: '1. Thành phẩm sản xuất',
  salesReturn: '2. Hàng bán bị trả lại',
  other: '3. Khác (NVL thừa, HH thuê gia công...)',
};

/** Cột "Loại chứng từ" ở danh sách (theo tiêu đề cửa sổ MISA). */
export const STOCK_RECEIPT_NAME: Record<StockReceiptType, string> = {
  production: 'Nhập kho thành phẩm sản xuất',
  salesReturn: 'Nhập kho từ hàng bán trả lại',
  other: 'Nhập kho khác',
};

/** TK Có điền sẵn, sửa được. */
export const RECEIPT_CREDIT_ACCOUNT: Record<StockReceiptType, string> = {
  production: '154',
  salesReturn: '632',
  other: '3381',
};

/** "Đơn giá nhập kho" của hàng bán bị trả lại. */
export type ReceiptPriceMode = 'fromIssue' | 'manual';

export interface StockReceiptLine {
  id: ID;
  itemId: ID;
  itemCode: string;
  itemName: string;
  warehouseCode: string;
  debitAccount: string;
  creditAccount: string;
  specCode: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  amount: number;
  lotNo: string;
  expiryDate: ISODate | null;
  productionOrderNo: string;
  finishedProduct: string;
  /** Số phiếu xuất gốc (hàng bán bị trả lại). */
  issueNo: string;
  loanNo: string;
  /* Tab Thống kê */
  expenseItem: string;
  department: string;
  costObject: string;
  project: string;
  salesOrder: string;
  salesContract: string;
  statCode: string;
}

export interface StockReceipt {
  id: ID;
  type: StockReceiptType;
  receiptNo: string;
  postingDate: ISODate;
  voucherDate: ISODate;
  /** Đối tượng / Khách hàng; với thành phẩm sản xuất là người giao hàng (nhân viên). */
  objectId: ID | null;
  objectCode: string;
  objectName: string;
  deliverer: string;
  description: string;
  salesPersonId: ID | null;
  attached: string;
  /** Tham chiếu, ví dụ số bảng kiểm kê đã sinh phiếu. */
  referenceNote: string;
  productionOrderNo: string;
  salesReturnNo: string;
  priceMode: ReceiptPriceMode;
  lines: StockReceiptLine[];
}

export type StockReceiptInput = Omit<StockReceipt, 'id'>;

/** Dòng xuất có thể trả lại, để lấy giá vốn và hạn dùng của lô gốc. */
export interface ReturnableIssue {
  docNo: string;
  itemCode: string;
  customerId: ID;
  warehouseCode: string;
  unitCost: number;
  expiryDate: ISODate | null;
}

/** Một dòng của danh sách Nhập/xuất kho. */
export interface StockVoucherRow extends Authored {
  id: ID;
  /** 'purchase', 'sales', 'purchaseReturn': phiếu sinh từ chứng từ mua, bán, trả lại; mở bằng form của chứng từ đó. */
  source: 'receipt' | 'issue' | 'purchase' | 'sales' | 'purchaseReturn' | 'salesReturn';
  postingDate: ISODate;
  voucherDate: ISODate;
  voucherNo: string;
  description: string;
  totalAmount: number;
  /** Người giao / người nhận. */
  person: string;
  objectName: string;
  typeName: string;
  lines: {
    id: ID;
    itemCode: string;
    itemName: string;
    warehouseCode: string;
    unit: string;
    quantity: number;
    unitPrice: number;
    amount: number;
    lotNo: string;
    expiryDate: ISODate | null;
  }[];
}

export function createEmptyReceiptLine(): StockReceiptLine {
  return {
    id: '',
    itemId: '',
    itemCode: '',
    itemName: '',
    warehouseCode: '',
    debitAccount: '',
    creditAccount: '',
    specCode: '',
    unit: '',
    quantity: 1,
    unitPrice: 0,
    amount: 0,
    lotNo: '',
    expiryDate: null,
    productionOrderNo: '',
    finishedProduct: '',
    issueNo: '',
    loanNo: '',
    expenseItem: '',
    department: '',
    costObject: '',
    project: '',
    salesOrder: '',
    salesContract: '',
    statCode: '',
  };
}

export function computeReceiptLine(line: StockReceiptLine): StockReceiptLine {
  const quantity = Number(line.quantity) || 0;
  const unitPrice = Number(line.unitPrice) || 0;
  return { ...line, quantity, unitPrice, amount: Math.round(quantity * unitPrice) };
}
