/** Chứng từ hàng bán bị trả lại (`sales_return` + `sales_return_line`), trường theo ảnh MISA. */
import type { ID, ISODate, Authored } from './common';
import { uid } from './id';
import { computeQuotationLine } from './quotation';
import type { ReturnSettlement } from './purchaseReturn';

/** 1 Bán hàng hóa, dịch vụ | 2 Bán hàng đại lý bán đúng giá | 3 Bán hàng ủy thác xuất khẩu (bộ loại riêng của trả lại hàng). */
export type SalesReturnType = 1 | 2 | 3;
export const SALES_RETURN_TYPE_LABEL: Record<SalesReturnType, string> = {
  1: '1. Bán hàng hóa, dịch vụ',
  2: '2. Bán hàng đại lý bán đúng giá',
  3: '3. Bán hàng ủy thác xuất khẩu',
};
/** Loại trả lại → loại chứng từ bán gốc (SalesType). */
export const SALES_TYPE_OF_RETURN: Record<SalesReturnType, 1 | 3 | 4> = { 1: 1, 2: 3, 3: 4 };
/** Tên ô đơn vị thứ hai: loại 2 giao đại lý, loại 3 ủy thác. */
export const salesReturnPartnerLabel = (type: SalesReturnType) =>
  type === 2 ? 'Đơn vị giao đại lý' : type === 3 ? 'Đơn vị ủy thác' : '';

/** Đơn giá nhập kho: lấy theo giá xuất kho lúc bán, hoặc nhập tay. */
export type ReturnPriceMode = 'fromIssue' | 'manual';

export interface SalesReturnLine {
  id: ID;
  itemId: ID;
  itemCode: string;
  itemName: string;
  specCode: string;
  unit: string;
  quantity: number;
  /** Giá chưa thuế. */
  unitPrice: number;
  unitPriceAfterTax: number;
  amount: number;
  discountRate: number;
  discountAmount: number;
  vatRate: number;
  vatAmount: number;
  /* Tài khoản */
  /** TK trả lại (bên Nợ). */
  returnAccount: string;
  /** TK công nợ (giảm trừ) hoặc TK tiền (trả lại tiền mặt). */
  settleAccount: string;
  discountAccount: string;
  vatAccount: string;
  vatDescription: string;
  purchaseGroup: string;
  /** Mục thu/chi (khi trả lại tiền mặt). */
  incomeExpenseItem: string;
  /* Nguồn: dòng chứng từ bán gốc, không bắt buộc. */
  salesVoucherLineId: ID | null;
  salesVoucherNo: string;
  salesOrderNo: string;
  loanNo: string;
  /** Số phiếu xuất của lần bán; dùng để lấy giá vốn, kho, hạn dùng. */
  issueNo: string;
  /* Tab Giá vốn: hàng nhập lại kho */
  warehouseCode: string;
  inventoryAccount: string;
  costAccount: string;
  unitCost: number;
  costAmount: number;
  lotNo: string;
  expiryDate: ISODate | null;
  productionOrderNo: string;
  /* Tab Thống kê */
  department: string;
  costObject: string;
  project: string;
  salesContract: string;
  statCode: string;
}

export interface SalesReturn extends Authored {
  id: ID;
  type: SalesReturnType;
  settlement: ReturnSettlement;
  /** "Kiêm phiếu nhập kho": sinh phiếu nhập, hàng thành lô mới. */
  isStockIn: boolean;
  priceMode: ReturnPriceMode;
  customerId: ID;
  customerCode: string;
  customerName: string;
  address: string;
  taxCode: string;
  /** Loại 2: đơn vị giao đại lý; loại 3: đơn vị ủy thác. */
  partnerId: ID | null;
  partnerName: string;
  salesPersonId: ID | null;
  attached: string;
  referenceNote: string;
  postingDate: ISODate;
  voucherDate: ISODate;
  /** Diễn giải; với phiếu chi là lý do chi. */
  description: string;
  /** Số chứng từ giảm công nợ (BTL). */
  debitNo: string;
  /** Số phiếu chi. */
  cashNo: string;
  receiver: string;
  /** Số phiếu nhập. */
  receiptNo: string;
  deliverer: string;
  invoiceForm: string;
  invoiceSeries: string;
  invoiceNo: string;
  invoiceDate: ISODate | null;
  currencyCode: string;
  exchangeRate: number;
  lines: SalesReturnLine[];
}

export type SalesReturnInput = Omit<SalesReturn, 'id'>;
export interface SalesReturnListParams {
  from: ISODate;
  to: ISODate;
}

/** Số hiện ở cột "Số chứng từ": giảm công nợ hoặc phiếu chi; chỉ có phiếu nhập thì lấy số phiếu nhập. */
export const salesReturnNumberOf = (
  r: Pick<SalesReturn, 'settlement' | 'debitNo' | 'cashNo' | 'receiptNo'>,
) => (r.settlement === 'cash' ? r.cashNo : r.debitNo) || r.receiptNo;

export function createEmptySalesReturnLine(): SalesReturnLine {
  return {
    id: uid(),
    itemId: '',
    itemCode: '',
    itemName: '',
    specCode: '',
    unit: '',
    quantity: 1,
    unitPrice: 0,
    unitPriceAfterTax: 0,
    amount: 0,
    discountRate: 0,
    discountAmount: 0,
    vatRate: 0,
    vatAmount: 0,
    returnAccount: '5213',
    settleAccount: '131',
    discountAccount: '5211',
    vatAccount: '33311',
    vatDescription: '',
    purchaseGroup: '',
    incomeExpenseItem: '',
    salesVoucherLineId: null,
    salesVoucherNo: '',
    salesOrderNo: '',
    loanNo: '',
    issueNo: '',
    warehouseCode: '',
    inventoryAccount: '',
    costAccount: '632',
    unitCost: 0,
    costAmount: 0,
    lotNo: '',
    expiryDate: null,
    productionOrderNo: '',
    department: '',
    costObject: '',
    project: '',
    salesContract: '',
    statCode: '',
  };
}

/** Cùng công thức làm tròn với báo giá; ủy thác xuất khẩu không có thuế GTGT. */
export function computeSalesReturnLine(line: SalesReturnLine, type: SalesReturnType = 1): SalesReturnLine {
  const computed = computeQuotationLine({
    id: line.id,
    itemId: line.itemId,
    itemCode: line.itemCode,
    itemName: line.itemName,
    isPromotion: false,
    unit: line.unit,
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    amount: 0,
    discountRate: line.discountRate,
    discountAmount: 0,
    vatRate: type === 3 ? 0 : line.vatRate,
    vatAmount: 0,
  });
  return {
    ...line,
    quantity: computed.quantity,
    unitPrice: computed.unitPrice,
    amount: computed.amount,
    discountRate: computed.discountRate,
    discountAmount: computed.discountAmount,
    vatRate: computed.vatRate,
    vatAmount: computed.vatAmount,
    unitPriceAfterTax: Math.round(computed.unitPrice * (1 + computed.vatRate / 100)),
    costAmount: Math.round(computed.quantity * (Number(line.unitCost) || 0)),
  };
}

export function computeSalesReturnTotals(lines: SalesReturnLine[]) {
  const sum = (of: (l: SalesReturnLine) => number) => lines.reduce((total, l) => total + of(l), 0);
  const goodsAmount = sum((l) => l.amount);
  const discountAmount = sum((l) => l.discountAmount);
  const vatAmount = sum((l) => l.vatAmount);
  return {
    quantity: sum((l) => l.quantity),
    goodsAmount,
    discountAmount,
    vatAmount,
    payableAmount: goodsAmount - discountAmount + vatAmount,
    costAmount: sum((l) => l.costAmount),
  };
}

/** Dòng chứng từ bán còn nhận lại được, để chọn vào chứng từ trả lại. */
export interface SalesReturnSource {
  /** Mã dòng chứng từ bán. */
  id: ID;
  voucherId: ID;
  voucherNo: string;
  postingDate: ISODate;
  voucherDate: ISODate;
  invoiceNo: string;
  customerId: ID;
  customerName: string;
  partnerId: ID | null;
  partnerName: string;
  itemId: ID;
  itemCode: string;
  itemName: string;
  unit: string;
  warehouseCode: string;
  /** Số đã bán. */
  quantity: number;
  /** Còn nhận lại được. */
  available: number;
  unitPrice: number;
  discountRate: number;
  vatRate: number;
  salesOrderNo: string;
  /** Phiếu xuất của lần bán (rỗng khi không kiêm phiếu xuất). */
  issueNo: string;
  unitCost: number;
  lotNo: string;
  expiryDate: ISODate | null;
}

/** Phiếu xuất đã bán, để chọn "Số phiếu xuất" lấy giá vốn, kho, hạn dùng. */
export interface SoldIssue {
  docNo: string;
  itemId: ID;
  itemCode: string;
  customerId: ID;
  warehouseCode: string;
  unitCost: number;
  lotNo: string;
  expiryDate: ISODate | null;
}
