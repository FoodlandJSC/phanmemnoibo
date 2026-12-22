/** Báo giá (`quotation` + `quotation_line`), trường theo ảnh MISA. */
import type { ID, ISODate, Authored } from './common';
import { uid } from './id';
import { computeLine, createEmptyPurchaseOrderLine } from './purchasing';

export interface QuotationLine {
  id: ID;
  itemId: ID;
  itemCode: string;
  itemName: string;
  /** Hàng khuyến mại: không tính tiền. */
  isPromotion: boolean;
  unit: string;
  quantity: number;
  /** Giá chưa thuế. */
  unitPrice: number;
  amount: number;
  discountRate: number;
  discountAmount: number;
  vatRate: number;
  vatAmount: number;
}

export interface Quotation extends Authored {
  id: ID;
  quoteNo: string;
  quoteDate: ISODate;
  /** Hiệu lực đến, được phép bỏ trống. */
  validUntil: ISODate | null;
  customerId: ID;
  customerCode: string;
  customerName: string;
  address: string;
  taxCode: string;
  contactName: string;
  note: string;
  salesPersonId: ID | null;
  referenceNote: string;
  currencyCode: string;
  exchangeRate: number;
  lines: QuotationLine[];
}

export type QuotationInput = Omit<Quotation, 'id'>;
export interface QuotationListParams {
  from: ISODate;
  to: ISODate;
}

export function createEmptyQuotationLine(): QuotationLine {
  return {
    id: uid(),
    itemId: '',
    itemCode: '',
    itemName: '',
    isPromotion: false,
    unit: '',
    quantity: 1,
    unitPrice: 0,
    amount: 0,
    discountRate: 0,
    discountAmount: 0,
    vatRate: 0,
    vatAmount: 0,
  };
}

/** Cùng công thức làm tròn với đơn mua và chứng từ bán. */
export function computeQuotationLine(line: QuotationLine): QuotationLine {
  const base = computeLine({
    ...createEmptyPurchaseOrderLine(),
    quantity: line.quantity,
    unitPrice: line.isPromotion ? 0 : line.unitPrice,
    discountRate: line.discountRate,
    vatRate: line.vatRate,
  });
  return {
    ...line,
    quantity: base.quantity,
    unitPrice: base.unitPrice,
    discountRate: base.discountRate,
    vatRate: base.vatRate,
    amount: base.amount,
    discountAmount: base.discountAmount,
    vatAmount: base.vatAmount,
  };
}

export function computeQuotationTotals(lines: QuotationLine[]) {
  const sum = (of: (l: QuotationLine) => number) => lines.reduce((total, l) => total + of(l), 0);
  const goodsAmount = sum((l) => l.amount);
  const discountAmount = sum((l) => l.discountAmount);
  const vatAmount = sum((l) => l.vatAmount);
  return {
    quantity: sum((l) => l.quantity),
    goodsAmount,
    discountAmount,
    vatAmount,
    payableAmount: goodsAmount - discountAmount + vatAmount,
  };
}

/** Giá bán chưa thuế: giá đã bán, đã báo gần nhất cho khách; chưa có thì giá bán 1. */
export function salePriceOf(
  item: { id: ID; salePrice1: number; priceIncludesTax: boolean; vatRate: number | null },
  customerPrices: Record<ID, number> | undefined,
): number {
  const known = customerPrices?.[item.id];
  if (known !== undefined) return known;
  return item.priceIncludesTax ? Math.round(item.salePrice1 / (1 + (item.vatRate ?? 0) / 100)) : item.salePrice1;
}
