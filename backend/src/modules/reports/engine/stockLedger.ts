/**
 * Sổ kho cho các báo cáo Kho: mỗi dòng nhập (một lô) và mỗi phần phân bổ của dòng xuất, gắn với chứng từ sinh ra nó.
 * Giá trị theo giá nhập của đúng lô (đích danh), cùng cách tính với trang Tồn kho; dòng "Chờ hàng về" chưa có lô.
 */
import { type ID, type ISODate, type ReportRow } from '@foodland/shared';
import { data, type StockRecord } from './source';

export type MovementType = 'opening' | 'purchase' | 'sale' | 'transferIn' | 'transferOut' | 'otherIn' | 'otherOut';

export interface Movement {
  id: string;
  type: MovementType;
  /** Ngày hạch toán (ngày nhập, xuất kho). */
  date: ISODate;
  voucherDate: ISODate;
  docNo: string;
  /** Chứng từ gốc để mở lại; dữ liệu mẫu không có chứng từ thì bỏ trống. */
  doc?: ReportRow['doc'];
  description: string;
  /** Tài khoản đối ứng. */
  account: string;
  itemId: ID;
  warehouseCode: string;
  inQuantity: number;
  outQuantity: number;
  inValue: number;
  outValue: number;
  /** Giá nhập một đơn vị của lô. */
  price: number;
  /** null = đã xuất nhưng chưa có hàng. */
  lotId: ID | null;
  lotNo: string;
  expiryDate: ISODate | null;
}

export async function stockMovements(): Promise<Movement[]> {
  const d = data();
  const byId = <T extends { id: ID }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
  const purchases = byId(d.purchaseVouchers);
  const purchaseReturns = byId(d.purchaseReturns);
  const salesReturns = byId(d.salesReturns);
  const sales = byId(d.salesVouchers);
  const receipts = byId(d.receipts);
  const issueDocs = byId(d.issueDocs);
  const transfers = byId(d.transfers);

  type Source = Pick<Movement, 'type' | 'voucherDate' | 'docNo' | 'doc' | 'description' | 'account'>;

  const inbound = (s: StockRecord): Source => {
    const base = { voucherDate: s.voucherDate, docNo: s.docNo };
    if (s.docKind === 0) return { ...base, type: 'opening', doc: { kind: 'opening', id: s.lineId }, description: 'Tồn đầu kỳ', account: '' };
    const purchase = s.purchaseVoucherId ? purchases.get(s.purchaseVoucherId) : undefined;
    if (s.docKind === 1) return { ...base, type: 'purchase', doc: purchase && { kind: 'purchaseVoucher', id: purchase.id }, description: purchase?.description || 'Nhập mua hàng', account: s.creditAccount };
    if (s.docKind === 4) return { ...base, type: 'transferIn', doc: s.transferIssueId ? { kind: 'stockTransfer', id: s.transferIssueId } : undefined, description: transfers.get(s.transferIssueId ?? '')?.description || 'Chuyển kho nội bộ', account: s.creditAccount };
    if (s.salesReturnId) return { ...base, type: 'otherIn', doc: { kind: 'salesReturn', id: s.salesReturnId }, description: salesReturns.get(s.salesReturnId)?.description || 'Nhập kho hàng bán bị trả lại', account: s.creditAccount || '632' };
    return { ...base, type: 'otherIn', doc: { kind: 'stockReceipt', id: s.refId }, description: receipts.get(s.refId)?.description ?? '', account: s.creditAccount };
  };

  const outbound = (s: StockRecord): Source => {
    const base = { voucherDate: s.voucherDate, docNo: s.docNo, account: s.debitAccount };
    if (s.docKind === 1) {
      const sale = s.salesVoucherId ? sales.get(s.salesVoucherId) : undefined;
      return { ...base, type: 'sale', doc: sale && { kind: 'stockSales', id: sale.id }, description: `${sale?.issueReason || 'Xuất kho bán hàng'} ${sale?.customerName ?? ''}`.trim(), account: s.debitAccount || '632' };
    }
    if (s.docKind === 3) return { ...base, type: 'transferOut', doc: { kind: 'stockTransfer', id: s.refId }, description: transfers.get(s.refId)?.description || 'Chuyển kho nội bộ' };
    if (s.purchaseReturnId) return { ...base, type: 'otherOut', doc: { kind: 'purchaseReturn', id: s.purchaseReturnId }, description: `Xuất kho trả lại hàng mua ${purchaseReturns.get(s.purchaseReturnId)?.supplierName ?? ''}`.trim() };
    return { ...base, type: 'otherOut', doc: { kind: 'stockIssue', id: s.refId }, description: issueDocs.get(s.refId)?.reason ?? '' };
  };

  return d.stockRecords
    .map((s, index): Movement => ({
      id: `${s.refType}-${s.lineId}-${index}`,
      ...(s.refType === 'STOCK_RECEIPT' ? inbound(s) : outbound(s)),
      date: s.date,
      itemId: s.itemId,
      warehouseCode: s.warehouseCode,
      inQuantity: s.inQuantity,
      outQuantity: s.outQuantity,
      inValue: s.inValue,
      outValue: s.outValue,
      price: s.price,
      lotId: s.lotId,
      lotNo: s.lotNo,
      expiryDate: s.expiryDate,
    }))
    // Cùng ngày thì nhập trước xuất.
    .sort((a, b) => a.date.localeCompare(b.date) || b.inQuantity - a.inQuantity || a.docNo.localeCompare(b.docNo));
}
