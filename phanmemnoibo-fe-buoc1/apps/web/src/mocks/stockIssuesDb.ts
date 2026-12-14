import {
  computeIssueLine,
  uid,
  type StockIssueDoc,
  type StockIssueDocInput,
} from '@foodland/shared';
import { clone, delay } from './delay';
import { inventoryDb } from './inventoryDb';
import { nextNumber } from './numbering';
import { purchaseReturnStore } from './purchaseReturnStore';
import { salesStore } from './salesStore';
import { stockIssueStore } from './stockIssueStore';

/** Mô phỏng backend của phiếu xuất kho khác lập ở Kho. */
function find(id: string): StockIssueDoc {
  const found = stockIssueStore.docs.find((d) => d.id === id);
  if (!found) throw new Error('Không tìm thấy phiếu xuất kho.');
  return found;
}

/** Số phiếu xuất đã có trong sổ kho (gồm bán hàng, trả hàng mua, xuất khác) và trên chứng từ. */
export const usedIssueNos = (exceptId?: string) => [
  ...inventoryDb
    .issues()
    .filter((x) => !(exceptId && x.id.startsWith(`iss-sv-${exceptId}-`)))
    .map((x) => x.docNo),
  ...salesStore.vouchers.map((v) => v.issueNo),
  ...purchaseReturnStore.returns.map((r) => r.issueNo),
];

function assertValid(input: StockIssueDocInput, exceptId?: string) {
  const number = input.issueNo.trim().toLowerCase();
  if (!number) throw new Error('Nhập số chứng từ.');
  if (usedIssueNos(exceptId).some((n) => n.toLowerCase() === number)) {
    throw new Error(`Số chứng từ "${input.issueNo}" đã tồn tại.`);
  }
  // SQL v9: ngày hạch toán không trước ngày chứng từ.
  if (input.postingDate < input.voucherDate) throw new Error('Ngày hạch toán không được trước ngày chứng từ.');
  if (input.lines.length === 0) throw new Error('Phiếu cần có ít nhất một dòng hàng.');

  const lots = new Map(inventoryDb.lots().map((l) => [l.id, l]));
  const taken = new Map<string, number>();
  for (const line of input.lines) {
    const name = line.itemCode;
    if (!(line.quantity > 0)) throw new Error(`${name}: số lượng phải lớn hơn 0.`);
    const lot = line.lotId ? lots.get(line.lotId) : undefined;
    if (!lot) throw new Error(`${name}: chọn phiếu nhập để xuất.`);
    if (lot.itemId !== line.itemId || lot.warehouseCode !== line.warehouseCode) {
      throw new Error(`${name}: phiếu nhập đã chọn không có mặt hàng này ở kho này, hãy chọn lại.`);
    }
    if (lot.receiptDate > input.postingDate) throw new Error(`${name}: phiếu nhập ${lot.receiptNo} có ngày sau ngày xuất.`);
    const total = (taken.get(lot.id) ?? 0) + line.quantity;
    taken.set(lot.id, total);
    const available = inventoryDb.remainingOf(lot, exceptId);
    if (total > available) throw new Error(`${name}: phiếu nhập ${lot.receiptNo} chỉ còn ${available}.`);
  }
}

function issue(doc: StockIssueDoc) {
  inventoryDb.setIssues(
    doc.id,
    doc.lines.map((line) => ({
      itemId: line.itemId,
      docNo: doc.issueNo,
      date: doc.postingDate,
      warehouseCode: line.warehouseCode,
      lotId: line.lotId,
      customerId: doc.objectId ?? '',
      quantity: line.quantity,
      salePrice: line.unitPrice,
      salesOrderLineId: null,
      kind: 'other' as const,
    })),
  );
}

function save(id: string, input: StockIssueDocInput): StockIssueDoc {
  const doc: StockIssueDoc = { ...input, id, lines: input.lines.map(computeIssueLine) };
  stockIssueStore.docs = [doc, ...stockIssueStore.docs.filter((d) => d.id !== id)];
  issue(doc);
  return clone(doc);
}

export const stockIssuesDb = {
  async get(id: string): Promise<StockIssueDoc> {
    await delay(60);
    return clone(find(id));
  },

  async create(input: StockIssueDocInput): Promise<StockIssueDoc> {
    await delay();
    assertValid(input);
    return save(`si-${uid()}`, input);
  },

  async update(id: string, input: StockIssueDocInput): Promise<StockIssueDoc> {
    await delay();
    find(id);
    assertValid(input, id);
    return save(id, input);
  },

  async remove(id: string): Promise<void> {
    await delay();
    find(id);
    inventoryDb.setIssues(id, []);
    stockIssueStore.docs = stockIssueStore.docs.filter((d) => d.id !== id);
  },

  /** [GIẢ ĐỊNH] Số tự sinh: XK + 6 số, chung dãy với phiếu xuất bán hàng. */
  async nextNo(): Promise<string> {
    await delay(60);
    return nextNumber('XK', 6, 65500, usedIssueNos());
  },
};
