/** Chứng từ trả lại hàng mua (`purchase_return` + `purchase_return_line`), trường theo ảnh MISA. */
import type { ID, ISODate, Authored } from './common';
import { uid } from './id';
import { computeLine, createEmptyPurchaseOrderLine } from './purchasing';

/** Giảm trừ công nợ | Thu tiền mặt. */
export type ReturnSettlement = 'offsetDebt' | 'cash';

export interface PurchaseReturnLine {
  id: ID;
  itemId: ID;
  itemCode: string;
  itemName: string;
  warehouseCode: string;
  /** Lô xuất trả; chỉ có khi trả lại hàng trong kho. */
  lotId: ID | null;
  receiptNo: string;
  /** Giá vốn của lô. */
  unitCost: number;
  /** TK công nợ (giảm trừ) hoặc TK tiền (thu tiền mặt). */
  debitAccount: string;
  /** TK kho hoặc TK chi phí. */
  creditAccount: string;
  specCode: string;
  unit: string;
  quantity: number;
  /** Được phép bằng 0, ví dụ đổi hàng. */
  unitPrice: number;
  unitPriceAfterTax: number;
  amount: number;
  vatDescription: string;
  vatRate: number;
  vatAmount: number;
  vatAccount: string;
  purchaseGroup: string;
  lotNo: string;
  expiryDate: ISODate | null;
  /* Dòng lấy từ chứng từ mua (không bắt buộc). */
  purchaseVoucherLineId: ID | null;
  purchaseVoucherNo: string;
  purchaseInvoiceNo: string;
  purchaseInvoiceDate: ISODate | null;
  purchaseOrderNo: string;
  offsetDocNo: string;
  purchaseContract: string;
  loanNo: string;
  statCode: string;
  /* Tab Thống kê (khi không trả hàng trong kho) */
  expenseItem: string;
  department: string;
  costObject: string;
  project: string;
  salesOrder: string;
  salesContract: string;
}

export interface PurchaseReturn extends Authored {
  id: ID;
  settlement: ReturnSettlement;
  /** "Trả lại hàng trong kho": sinh phiếu xuất. */
  isStockOut: boolean;
  supplierId: ID;
  supplierCode: string;
  supplierName: string;
  supplierAddress: string;
  supplierTaxCode: string;
  buyerId: ID | null;
  /** Kèm theo ... chứng từ gốc. */
  attached: string;
  referenceNote: string;
  postingDate: ISODate;
  voucherDate: ISODate;
  /* Phiếu xuất */
  issueNo: string;
  receiver: string;
  issueReason: string;
  /* Chứng từ giảm công nợ (không trả hàng trong kho) */
  debitNo: string;
  description: string;
  /* Phiếu thu */
  cashNo: string;
  payer: string;
  cashReason: string;
  /* Hóa đơn */
  invoiceForm: string;
  invoiceSeries: string;
  invoiceNo: string;
  invoiceDate: ISODate | null;
  invoicePaymentMethod: string;
  bankAccount: string;
  /* Tab Khác */
  printList: boolean;
  listNo: string;
  listDate: ISODate | null;
  commonItemName: string;
  currencyCode: string;
  exchangeRate: number;
  lines: PurchaseReturnLine[];
}

export type PurchaseReturnInput = Omit<PurchaseReturn, 'id'>;

/** Số hiện ở cột "Số chứng từ": phiếu xuất, không có thì phiếu thu hoặc chứng từ giảm công nợ. */
export const returnNumberOf = (r: Pick<PurchaseReturn, 'isStockOut' | 'settlement' | 'issueNo' | 'cashNo' | 'debitNo'>) =>
  r.isStockOut ? r.issueNo : r.settlement === 'cash' ? r.cashNo : r.debitNo;

export function createEmptyReturnLine(): PurchaseReturnLine {
  return {
    id: uid(),
    itemId: '',
    itemCode: '',
    itemName: '',
    warehouseCode: '',
    lotId: null,
    receiptNo: '',
    unitCost: 0,
    debitAccount: '',
    creditAccount: '',
    specCode: '',
    unit: '',
    quantity: 0,
    unitPrice: 0,
    unitPriceAfterTax: 0,
    amount: 0,
    vatDescription: '',
    vatRate: 0,
    vatAmount: 0,
    vatAccount: '1331',
    purchaseGroup: '',
    lotNo: '',
    expiryDate: null,
    purchaseVoucherLineId: null,
    purchaseVoucherNo: '',
    purchaseInvoiceNo: '',
    purchaseInvoiceDate: null,
    purchaseOrderNo: '',
    offsetDocNo: '',
    purchaseContract: '',
    loanNo: '',
    statCode: '',
    expenseItem: '',
    department: '',
    costObject: '',
    project: '',
    salesOrder: '',
    salesContract: '',
  };
}

/** Cùng công thức làm tròn với dòng đơn mua; chứng từ trả lại không có chiết khấu. */
export function computeReturnLine(line: PurchaseReturnLine): PurchaseReturnLine {
  const base = computeLine({
    ...createEmptyPurchaseOrderLine(),
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    vatRate: line.vatRate,
  });
  return {
    ...line,
    quantity: base.quantity,
    unitPrice: base.unitPrice,
    vatRate: base.vatRate,
    unitPriceAfterTax: base.unitPriceAfterTax,
    amount: base.amount,
    vatAmount: base.vatAmount,
  };
}

export function computeReturnTotals(lines: PurchaseReturnLine[]) {
  const sum = (of: (l: PurchaseReturnLine) => number) => lines.reduce((total, l) => total + of(l), 0);
  const goodsAmount = sum((l) => l.amount);
  const vatAmount = sum((l) => l.vatAmount);
  return {
    quantity: sum((l) => l.quantity),
    goodsAmount,
    vatAmount,
    payableAmount: goodsAmount + vatAmount,
    costAmount: sum((l) => Math.round(l.quantity * l.unitCost)),
  };
}

/** Dòng chứng từ mua còn trả lại được, để chọn vào chứng từ trả lại. */
export interface ReturnSource {
  /** Mã dòng chứng từ mua. */
  id: ID;
  voucherId: ID;
  voucherNo: string;
  postingDate: ISODate;
  voucherDate: ISODate;
  invoiceNo: string;
  invoiceDate: ISODate | null;
  currencyCode: string;
  exchangeRate: number;
  supplierId: ID;
  supplierName: string;
  itemId: ID;
  itemCode: string;
  itemName: string;
  unit: string;
  warehouseCode: string;
  /** Số đã mua trên dòng. */
  quantity: number;
  /** Còn trả được. */
  available: number;
  /** Đơn giá sau chiết khấu, chưa thuế. */
  unitPrice: number;
  vatRate: number;
  purchaseOrderNo: string;
  /** Lô của dòng mua; null khi chứng từ không qua kho. */
  lotId: ID | null;
  unitCost: number;
  lotNo: string;
  expiryDate: ISODate | null;
}
