/**
 * Sổ kho cho các báo cáo Kho: mỗi dòng nhập (một lô) và mỗi dòng xuất, gắn với chứng từ sinh ra nó. Giá trị theo giá
 * nhập của đúng lô (đích danh), cùng cách tính với trang Tồn kho; dòng "Chờ hàng về" chưa có lô nên giá trị 0.
 */
import { isSaleIssue, type ID, type ISODate, type ReportRow, type StockIssue, type StockLot } from '@foodland/shared';
import { accountObjectsDb } from './accountObjectsDb';
import { inventoryDb } from './inventoryDb';
import { purchaseReturnStore } from './purchaseReturnStore';
import { purchaseStore } from './purchaseStore';
import { receiptStore } from './receiptStore';
import { salesReturnStore } from './salesReturnStore';
import { salesStore } from './salesStore';
import { stockIssueStore } from './stockIssueStore';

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

/** `lot-{chứng từ}-{dòng}`, `iss-sv-{chứng từ}-{dòng}`. */
const docIdOf = (id: string, prefix: string) => (id.startsWith(prefix) ? id.slice(prefix.length, id.lastIndexOf('-')) : '');
const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));

export async function stockMovements(): Promise<Movement[]> {
  const partners = new Map((await accountObjectsDb.list()).map((o) => [o.id, o.name]));
  const purchases = byId(purchaseStore.vouchers);
  const receipts = byId(receiptStore.receipts);
  const salesReturns = byId(salesReturnStore.returns);
  const purchaseReturns = byId(purchaseReturnStore.returns);
  const transfers = byId(stockIssueStore.transfers);
  const issueDocs = byId(stockIssueStore.docs);
  const sales = byId(salesStore.vouchers);
  const lots = byId(inventoryDb.lots());

  type Source = Pick<Movement, 'type' | 'voucherDate' | 'docNo' | 'doc' | 'description' | 'account'>;

  function inbound(lot: StockLot): Source {
    const base = { voucherDate: lot.receiptDate, docNo: lot.receiptNo, account: '' };
    if (lot.opening) return { ...base, type: 'opening', doc: { kind: 'opening', id: lot.id }, description: 'Tồn đầu kỳ' };
    const id = docIdOf(lot.id, 'lot-');
    const purchase = purchases.get(id);
    if (purchase) {
      return { type: 'purchase', voucherDate: purchase.voucherDate, docNo: purchase.voucherNo, doc: { kind: 'purchaseVoucher', id }, description: purchase.description, account: purchase.lines[0]?.creditAccount ?? '' };
    }
    const transfer = transfers.get(id);
    if (transfer) {
      return { type: 'transferIn', voucherDate: transfer.voucherDate, docNo: transfer.transferNo, doc: { kind: 'stockTransfer', id }, description: transfer.description || 'Chuyển kho nội bộ', account: transfer.lines[0]?.creditAccount ?? '' };
    }
    const receipt = receipts.get(id);
    if (receipt) {
      return { type: 'otherIn', voucherDate: receipt.voucherDate, docNo: receipt.receiptNo, doc: { kind: 'stockReceipt', id }, description: receipt.description, account: receipt.lines[0]?.creditAccount ?? '' };
    }
    const returned = salesReturns.get(id);
    if (returned) {
      return { type: 'otherIn', voucherDate: returned.voucherDate, docNo: returned.receiptNo, doc: { kind: 'salesReturn', id }, description: returned.description, account: '632' };
    }
    // Lô mẫu không có chứng từ: coi là hàng mua.
    return { ...base, type: 'purchase', description: lot.description ?? 'Nhập mua hàng', account: '331' };
  }

  function outbound(issue: StockIssue): Source {
    const base = { voucherDate: issue.date, docNo: issue.docNo };
    const partner = partners.get(issue.customerId) ?? '';
    const id = docIdOf(issue.id, 'iss-sv-');
    const sale = sales.get(id);
    if (sale) {
      return { type: 'sale', voucherDate: sale.issueDate, docNo: issue.docNo, doc: { kind: 'stockSales', id }, description: `${sale.issueReason || 'Xuất kho bán hàng'} ${sale.customerName}`, account: '632' };
    }
    const transfer = transfers.get(id);
    if (transfer) {
      return { ...base, type: 'transferOut', voucherDate: transfer.voucherDate, doc: { kind: 'stockTransfer', id }, description: transfer.description || 'Chuyển kho nội bộ', account: transfer.lines[0]?.debitAccount ?? '' };
    }
    const issueDoc = issueDocs.get(id);
    if (issueDoc) {
      return { ...base, type: 'otherOut', voucherDate: issueDoc.voucherDate, doc: { kind: 'stockIssue', id }, description: issueDoc.reason, account: issueDoc.lines[0]?.debitAccount ?? '' };
    }
    const returned = purchaseReturns.get(id);
    if (returned) {
      return { ...base, type: 'otherOut', voucherDate: returned.voucherDate, doc: { kind: 'purchaseReturn', id }, description: `Xuất kho trả lại hàng mua ${returned.supplierName}`, account: '331' };
    }
    return isSaleIssue(issue)
      ? { ...base, type: 'sale', description: `Xuất kho bán hàng ${partner}`, account: '632' }
      : { ...base, type: 'otherOut', description: `Xuất kho ${partner}`.trim(), account: '' };
  }

  const received = inventoryDb.lots().map((lot): Movement => ({
    id: lot.id,
    ...inbound(lot),
    date: lot.receiptDate,
    itemId: lot.itemId,
    warehouseCode: lot.warehouseCode,
    inQuantity: lot.quantity,
    outQuantity: 0,
    inValue: lot.opening ? lot.opening.value : lot.quantity * lot.unitCost,
    outValue: 0,
    price: lot.unitCost,
    lotId: lot.id,
    lotNo: lot.lotNo ?? '',
    expiryDate: lot.expiryDate,
  }));
  const issued = inventoryDb.issues().map((issue): Movement => {
    const lot = issue.lotId ? lots.get(issue.lotId) : undefined;
    return {
      id: issue.id,
      ...outbound(issue),
      date: issue.date,
      itemId: issue.itemId,
      warehouseCode: issue.warehouseCode,
      inQuantity: 0,
      outQuantity: issue.quantity,
      inValue: 0,
      outValue: lot ? issue.quantity * lot.unitCost : 0,
      price: lot?.unitCost ?? 0,
      lotId: issue.lotId,
      lotNo: lot?.lotNo ?? '',
      expiryDate: lot?.expiryDate ?? null,
    };
  });
  // Cùng ngày thì nhập trước xuất.
  return [...received, ...issued].sort((a, b) => a.date.localeCompare(b.date) || b.inQuantity - a.inQuantity || a.docNo.localeCompare(b.docNo));
}
