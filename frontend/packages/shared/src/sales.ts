import type { ID, ISODate, Authored } from './common';

/** Chứng từ bán hàng. Đủ 4 loại như MISA (người dùng chốt 04/12/2026); số loại khớp `business_type` SQL v9. */
export type SalesType = 1 | 2 | 3 | 4;

export const SALES_TYPE_LABEL: Record<SalesType, string> = {
  1: '1. Bán hàng hóa, dịch vụ trong nước',
  2: '2. Bán hàng xuất khẩu',
  3: '3. Bán hàng đại lý bán đúng giá',
  4: '4. Bán hàng ủy thác xuất khẩu',
};

/** Loại 2 và 4: thuế xuất khẩu, thông tin vận chuyển, không thu tiền ngay. */
export const isExportSale = (type: SalesType) => type === 2 || type === 4;

/** Loại 3 và 4 có thêm "Đơn vị giao đại lý" hoặc "Đơn vị ủy thác". */
export const salesPartnerLabel = (type: SalesType) =>
  type === 3 ? 'Đơn vị giao đại lý' : type === 4 ? 'Đơn vị ủy thác' : null;

export type SalesPaymentMethod = 'cash' | 'transfer';

export interface SalesVoucherLine {
  id: ID;
  /* Tab Hàng tiền */
  itemId: ID;
  itemCode: string;
  itemName: string;
  warehouseCode: string;
  /** Hàng khuyến mại: không tính tiền, vẫn trừ kho. */
  isPromotion: boolean;
  unit: string;
  quantity: number;
  specCode: string;
  /** Giá bán chưa thuế. */
  unitPrice: number;
  /** Tính từ đơn giá và % thuế GTGT. */
  unitPriceAfterTax: number;
  amount: number;
  discountRate: number;
  discountAmount: number;
  vatRate: number;
  vatAmount: number;
  debitAccount: string;
  revenueAccount: string;
  discountAccount: string;
  /* Tab Thuế */
  vatDescription: string;
  vatAccount: string;
  vatOffsetDocNo: string;
  /* Thuế xuất khẩu (loại 2, 4) */
  exportTaxBase: number;
  exportTaxRate: number;
  exportTaxAmount: number;
  exportTaxAccount: string;
  /* Tab Giá vốn: phiếu nhập được chọn đích danh */
  lotId: ID | null;
  /** Số phiếu nhập của lô. */
  receiptNo: string;
  /** "Chờ hàng về": xuất khi chưa có lô, tồn được âm. */
  waiting: boolean;
  costAccount: string;
  inventoryAccount: string;
  unitCost: number;
  costAmount: number;
  lotNo: string;
  expiryDate: ISODate | null;
  costOffsetDocNo: string;
  /* Tab Thống kê */
  department: string;
  project: string;
  salesOrder: string;
  /** Dòng đơn đặt hàng gốc (`sales_order_line_id`); số đã giao của đơn tính từ đây. */
  salesOrderLineId: ID | null;
  salesContract: string;
  costObject: string;
  statCode: string;
  statOffsetDocNo: string;
  /** Số khế ước. */
  loanNo: string;
}

export interface SalesVoucher extends Authored {
  /** Lý do không sửa, xóa được (đã giao xong và qua ngày); rỗng nếu còn sửa được. */
  lockedReason?: string;
  id: ID;
  type: SalesType;
  isPaid: boolean;
  paymentMethod: SalesPaymentMethod;
  /** "Kiêm phiếu xuất kho". */
  isIssueStock: boolean;
  /** "Lập kèm hóa đơn". */
  withInvoice: boolean;
  /** "Đã lập hóa đơn" (khi không lập kèm). */
  isInvoiced: boolean;

  /** Số chứng từ ghi nợ (chưa thu tiền). */
  voucherNo: string;
  /** Số phiếu thu (thu tiền ngay). */
  cashNo: string;
  postingDate: ISODate;
  voucherDate: ISODate;
  /** Số, ngày của phiếu xuất kèm theo. */
  issueNo: string;
  issuePostingDate: ISODate;
  issueDate: ISODate;

  customerId: ID;
  customerCode: string;
  customerName: string;
  taxCode: string;
  contactName: string;
  address: string;
  salesPersonId: ID | null;
  /** Đơn vị giao đại lý (loại 3) hoặc đơn vị ủy thác (loại 4). */
  partnerId: ID | null;
  partnerName: string;
  description: string;
  /** Tham chiếu: số các chứng từ liên quan. */
  referenceNote: string;
  attached: string;

  payer: string;
  payReason: string;
  receiver: string;
  issueReason: string;

  /* Hóa đơn */
  bankAccount: string;
  buyerName: string;
  paymentText: string;
  invoiceForm: string;
  invoiceSeries: string;
  invoiceNo: string;
  invoiceDate: ISODate | null;

  paymentTerm: string | null;
  creditDays: number | null;
  dueDate: ISODate | null;
  currencyCode: string;
  exchangeRate: number;

  /* Tab Khác */
  printList: boolean;
  listNo: string;
  listDate: ISODate | null;
  commonItemName: string;
  deliveryPlace: string;
  otherTerms: string;
  /* Thêm cho xuất khẩu (loại 2, 4) */
  contractNo: string;
  contractDate: ISODate | null;
  receivingPlace: string;
  billOfLadingNo: string;
  containerNo: string;
  carrier: string;

  lines: SalesVoucherLine[];
}

export type SalesVoucherInput = Omit<SalesVoucher, 'id'>;

export interface SalesVoucherListParams {
  from: ISODate;
  to: ISODate;
}

/** Số hiện trên danh sách: phiếu thu nếu thu tiền ngay, ngược lại số chứng từ ghi nợ. */
export const salesNumberOf = (v: Pick<SalesVoucher, 'isPaid' | 'voucherNo' | 'cashNo'>) =>
  v.isPaid ? v.cashNo : v.voucherNo;

export function createEmptySalesLine(): SalesVoucherLine {
  return {
    id: '',
    itemId: '',
    itemCode: '',
    itemName: '',
    warehouseCode: '',
    isPromotion: false,
    unit: '',
    specCode: '',
    quantity: 1,
    unitPrice: 0,
    unitPriceAfterTax: 0,
    exportTaxBase: 0,
    exportTaxRate: 0,
    exportTaxAmount: 0,
    exportTaxAccount: '',
    loanNo: '',
    amount: 0,
    discountRate: 0,
    discountAmount: 0,
    vatRate: 0,
    vatAmount: 0,
    debitAccount: '131',
    revenueAccount: '',
    discountAccount: '',
    vatDescription: '',
    vatAccount: '33311',
    vatOffsetDocNo: '',
    lotId: null,
    receiptNo: '',
    waiting: false,
    costAccount: '632',
    inventoryAccount: '',
    unitCost: 0,
    costAmount: 0,
    lotNo: '',
    expiryDate: null,
    costOffsetDocNo: '',
    department: '',
    project: '',
    salesOrder: '',
    salesOrderLineId: null,
    salesContract: '',
    costObject: '',
    statCode: '',
    statOffsetDocNo: '',
  };
}

export function computeSalesLine(line: SalesVoucherLine): SalesVoucherLine {
  const quantity = Number(line.quantity) || 0;
  const unitPrice = line.isPromotion ? 0 : Number(line.unitPrice) || 0;
  const discountRate = Number(line.discountRate) || 0;
  const vatRate = Number(line.vatRate) || 0;
  const amount = Math.round(quantity * unitPrice);
  const discountAmount = Math.round((amount * discountRate) / 100);
  const vatAmount = Math.round(((amount - discountAmount) * vatRate) / 100);
  const exportTaxRate = Number(line.exportTaxRate) || 0;
  const exportTaxBase = amount - discountAmount;
  return {
    ...line,
    quantity,
    unitPrice,
    discountRate,
    vatRate,
    amount,
    discountAmount,
    vatAmount,
    unitPriceAfterTax: Math.round(unitPrice * (1 + vatRate / 100)),
    exportTaxRate,
    exportTaxBase,
    exportTaxAmount: Math.round((exportTaxBase * exportTaxRate) / 100),
    costAmount: Math.round(quantity * (Number(line.unitCost) || 0)),
  };
}

export function computeSalesTotals(lines: SalesVoucherLine[]) {
  const sum = (of: (line: SalesVoucherLine) => number) => lines.reduce((total, line) => total + of(line), 0);
  const goodsAmount = sum((l) => l.amount);
  const discountAmount = sum((l) => l.discountAmount);
  const vatAmount = sum((l) => l.vatAmount);
  return {
    goodsAmount,
    discountAmount,
    vatAmount,
    payableAmount: goodsAmount - discountAmount + vatAmount,
    costAmount: sum((l) => l.costAmount),
  };
}

/** Một lô còn tồn, cho hộp thoại "Chọn chứng từ nhập" (tương ứng `v_stock_layer`). */
export interface AvailableLot {
  /** Mã lô trong sổ kho. */
  id: ID;
  receiptNo: string;
  receiptDate: ISODate;
  warehouseCode: string;
  unit: string;
  receivedQuantity: number;
  remaining: number;
  unitCost: number;
  costBeforeTax: number | null;
  /** Đơn giá chưa thuế, chưa phí theo đơn vị chính: đơn giá mặc định khi trả lại hàng mua. */
  price: number;
  costTax: number | null;
  costShipping: number | null;
  value: number;
  lotNo: string;
  expiryDate: ISODate | null;
}

export interface LotPick {
  lot: AvailableLot;
  quantity: number;
}

/**
 * Chia số cần xuất vào các phiếu nhập đã chọn theo đúng thứ tự truyền vào: mỗi phiếu lấy hết số còn rồi mới
 * sang phiếu sau. Phiếu không cần tới thì bỏ qua; `shortfall` là số còn thiếu.
 */
export function allocateLots(needed: number, lots: AvailableLot[]): { picks: LotPick[]; shortfall: number } {
  const round = (value: number) => Math.round(value * 10000) / 10000;
  const picks: LotPick[] = [];
  let left = needed;
  for (const lot of lots) {
    const quantity = Math.min(lot.remaining, left);
    if (quantity <= 0) continue;
    picks.push({ lot, quantity });
    left = round(left - quantity);
  }
  return { picks, shortfall: left };
}

/** Chứng từ chọn được ở ô "Tham chiếu". */
/** Loại chứng từ liên kết; quyết định mở bằng form nào ('invoice' chỉ để hiện số, chưa có màn xem). */
export type DocLinkKind =
  | 'quotation'
  | 'salesOrder'
  | 'salesVoucher'
  | 'salesReturn'
  | 'stockSales'
  | 'purchaseOrder'
  | 'purchaseVoucher'
  | 'purchaseReturn'
  | 'cashVoucher'
  | 'stockReceipt'
  | 'stockIssue'
  | 'invoice';

/** Chứng từ liên quan tính từ liên kết thật (đơn ↔ báo giá ↔ chứng từ bán ↔ phiếu xuất, phiếu thu, hóa đơn, trả lại...). */
export interface DocLink {
  kind: DocLinkKind;
  /** Mã để mở form theo `kind`; `stockSales` dùng mã chứng từ bán. */
  id: ID;
  /** Tên loại chứng từ hiện cho người dùng, ví dụ "Phiếu xuất kho". */
  typeName: string;
  no: string;
  date: ISODate | null;
  /** Phiếu thu, chi: loại phiếu để mở đúng form. */
  cash?: { kind: 'receipt' | 'payment'; method: 'cash' | 'bank' };
}

export interface ReferenceDoc {
  id: ID;
  typeName: string;
  postingDate: ISODate;
  voucherDate: ISODate;
  voucherNo: string;
  invoiceNo: string;
  objectName: string;
  description: string;
}

/** "Tham chiếu" lưu dạng chuỗi số chứng từ, cách nhau dấu phẩy. */
export const splitReferences = (note: string) =>
  note
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

/**
 * Đã xuất đủ hàng: có phiếu xuất kèm và không còn dòng "Chờ hàng về". Còn lại là "Chưa xuất"
 * (người dùng chốt 04/12/2026). Suy ra từ chứng từ, không lưu thành trường riêng.
 */
export const isSalesIssued = (v: Pick<SalesVoucher, 'isIssueStock' | 'lines'>) =>
  v.isIssueStock && !v.lines.some((l) => l.waiting);

/** Một dòng đang "Chờ hàng về" (tương ứng `v_issue_pending_allocation`). */
export interface WaitingLine {
  /** Mã dòng chứng từ bán. */
  id: ID;
  voucherId: ID;
  voucherNo: string;
  issueNo: string;
  /** Ngày chứng từ bán: không đổi khi phân bổ, dùng để xếp đơn cũ trước. */
  orderDate: ISODate;
  customerName: string;
  salesPersonId: ID | null;
  itemId: ID;
  itemCode: string;
  itemName: string;
  unit: string;
  warehouseCode: string;
  quantity: number;
}

/** Phiếu nhập còn tồn của mặt hàng đang có dòng chờ. */
export type WaitingLot = AvailableLot & { itemId: ID };

export interface WaitingData {
  /** Đơn cũ trước. */
  lines: WaitingLine[];
  lots: WaitingLot[];
}

export interface LotAllocation {
  voucherId: ID;
  lineId: ID;
  lotId: ID;
  quantity: number;
}

const SPLIT_MONEY = ['amount', 'discountAmount', 'vatAmount', 'exportTaxBase', 'exportTaxAmount'] as const;

/**
 * Tách một dòng bán thành nhiều phần (mỗi phần đã đặt sẵn số lượng, phiếu nhập). Phần cuối nhận chênh
 * lệch làm tròn để tổng tiền hàng, chiết khấu, thuế không đổi.
 */
export function splitSalesLine(line: SalesVoucherLine, parts: SalesVoucherLine[]): SalesVoucherLine[] {
  const result = parts.map(computeSalesLine);
  const last = result.at(-1);
  if (!last) return result;
  for (const key of SPLIT_MONEY) {
    last[key] = line[key] - result.slice(0, -1).reduce((sum, part) => sum + part[key], 0);
  }
  return result;
}

/** Gộp lại hai phần của cùng một dòng đã bị tách. */
export function mergeSalesLines(first: SalesVoucherLine, second: SalesVoucherLine): SalesVoucherLine {
  const merged = { ...first, quantity: first.quantity + second.quantity };
  for (const key of SPLIT_MONEY) merged[key] = first[key] + second[key];
  return merged;
}

/** Một dòng đã được phân bổ từ phiếu nhập sau khi chờ hàng. */
export interface AllocatedLine {
  voucherId: ID;
  voucherNo: string;
  issueNo: string;
  customerName: string;
  itemCode: string;
  unit: string;
  quantity: number;
}
