import {
  computeReceiptLine,
  computeReturnTotals,
  computeSalesReturnTotals,
  computeSalesTotals,
  isSaleIssue,
  landedValue,
  splitReferences,
  STOCK_ISSUE_NAME,
  STOCK_RECEIPT_NAME,
  uid,
  type PurchaseVoucherListParams,
  type ReturnableIssue,
  type StockReceipt,
  type StockReceiptInput,
  type StockVoucherRow,
} from '@foodland/shared';
import { clone, delay } from './delay';
import { inventoryDb } from './inventoryDb';
import { itemsDb } from './itemsDb';
import { nextNumber } from './numbering';
import { purchaseReturnStore } from './purchaseReturnStore';
import { purchaseStore } from './purchaseStore';
import { receiptStore } from './receiptStore';
import { salesReturnReceiptNos, salesReturnStore } from './salesReturnStore';
import { salesStore } from './salesStore';
import { stockIssueStore } from './stockIssueStore';

/** Mô phỏng backend của Nhập/xuất kho. */
function find(id: string): StockReceipt {
  const found = receiptStore.receipts.find((r) => r.id === id);
  if (!found) throw new Error('Không tìm thấy phiếu nhập kho.');
  return found;
}

const usedNumbers = () => [
  ...purchaseStore.vouchers.map((v) => v.voucherNo),
  ...receiptStore.receipts.map((r) => r.receiptNo),
  ...salesReturnReceiptNos(),
];

function assertValid(input: StockReceiptInput, current?: StockReceipt) {
  const number = input.receiptNo.toLowerCase();
  const own = current?.receiptNo.toLowerCase();
  if (number !== own && usedNumbers().some((n) => n.toLowerCase() === number)) {
    throw new Error(`Số chứng từ "${input.receiptNo}" đã tồn tại.`);
  }
  if (input.lines.some((l) => !l.warehouseCode)) throw new Error('Mọi dòng hàng phải chọn kho.');
  // SQL v9: ngày hạch toán không trước ngày chứng từ.
  if (input.postingDate < input.voucherDate) throw new Error('Ngày hạch toán không được trước ngày chứng từ.');
}

function assertNotUsed(id: string) {
  if (inventoryDb.isReceiptUsed(id)) {
    throw new Error('Hàng nhập theo phiếu này đã được xuất, không sửa hoặc xóa được.');
  }
}

function receive(receipt: StockReceipt) {
  inventoryDb.setReceipt(
    receipt.id,
    receipt.lines.map((line) => ({
      itemId: line.itemId,
      receiptNo: receipt.receiptNo,
      description: STOCK_RECEIPT_NAME[receipt.type],
      receiptDate: receipt.postingDate,
      warehouseCode: line.warehouseCode,
      lotNo: line.lotNo,
      expiryDate: line.expiryDate,
      quantity: line.quantity,
      unitCost: line.unitPrice,
    })),
  );
}

function save(id: string, input: StockReceiptInput): StockReceipt {
  const receipt: StockReceipt = { ...input, id, lines: input.lines.map(computeReceiptLine) };
  receiptStore.receipts = [receipt, ...receiptStore.receipts.filter((r) => r.id !== id)];
  receive(receipt);
  return clone(receipt);
}

function receiptRow(r: StockReceipt): StockVoucherRow {
  return {
    id: r.id,
    source: 'receipt',
    postingDate: r.postingDate,
    voucherDate: r.voucherDate,
    voucherNo: r.receiptNo,
    description: r.description,
    totalAmount: r.lines.reduce((sum, l) => sum + l.amount, 0),
    person: r.deliverer,
    objectName: r.type === 'production' ? '' : r.objectName,
    typeName: STOCK_RECEIPT_NAME[r.type],
    lines: r.lines,
  };
}

/** Phiếu xuất khác lập ở Kho; tổng tiền là giá vốn. */
function issueRows(): StockVoucherRow[] {
  return stockIssueStore.docs.map((d) => ({
    id: d.id,
    source: 'issue',
    postingDate: d.postingDate,
    voucherDate: d.voucherDate,
    voucherNo: d.issueNo,
    description: d.reason,
    totalAmount: d.lines.reduce((sum, l) => sum + l.amount, 0),
    person: d.receiver,
    objectName: d.objectName,
    typeName: STOCK_ISSUE_NAME,
    lines: d.lines,
  }));
}

function purchaseRows(): StockVoucherRow[] {
  return purchaseStore.vouchers
    .filter((v) => v.type === 'stock')
    .map((v) => ({
      id: v.id,
      source: 'purchase',
      postingDate: v.postingDate,
      voucherDate: v.voucherDate,
      voucherNo: v.voucherNo,
      description: v.description,
      totalAmount: v.lines.reduce((sum, l) => sum + landedValue(l), 0),
      person: v.deliverer,
      objectName: v.supplierName,
      typeName: 'Nhập kho mua hàng',
      lines: v.lines.map((l) => ({
        ...l,
        unitPrice: l.quantity ? Math.round(landedValue(l) / l.quantity) : 0,
        amount: landedValue(l),
      })),
    }));
}

/** Phiếu xuất kèm theo chứng từ bán; tổng tiền là giá vốn. */
function salesRows(): StockVoucherRow[] {
  return salesStore.vouchers
    .filter((v) => v.isIssueStock)
    .map((v) => ({
      id: v.id,
      source: 'sales',
      postingDate: v.issuePostingDate,
      voucherDate: v.issueDate,
      voucherNo: v.issueNo,
      description: v.issueReason,
      totalAmount: computeSalesTotals(v.lines).costAmount,
      person: v.receiver,
      objectName: v.customerName,
      typeName: 'Xuất kho bán hàng',
      lines: v.lines.map((l) => ({ ...l, unitPrice: l.unitCost, amount: l.costAmount })),
    }));
}

/** Phiếu xuất trả lại hàng mua; tổng tiền là giá vốn. */
function returnRows(): StockVoucherRow[] {
  return purchaseReturnStore.returns
    .filter((r) => r.isStockOut)
    .map((r) => ({
      id: r.id,
      source: 'purchaseReturn',
      postingDate: r.postingDate,
      voucherDate: r.voucherDate,
      voucherNo: r.issueNo,
      description: r.issueReason,
      totalAmount: computeReturnTotals(r.lines).costAmount,
      person: r.receiver,
      objectName: r.supplierName,
      typeName: 'Xuất kho trả lại hàng mua',
      lines: r.lines.map((l) => ({ ...l, unitPrice: l.unitCost, amount: Math.round(l.quantity * l.unitCost) })),
    }));
}

/** Phiếu nhập kèm theo chứng từ hàng bán bị trả lại; tổng tiền là giá vốn nhập lại. */
function salesReturnRows(): StockVoucherRow[] {
  return salesReturnStore.returns
    .filter((r) => r.isStockIn)
    .map((r) => ({
      id: r.id,
      source: 'salesReturn',
      postingDate: r.postingDate,
      voucherDate: r.voucherDate,
      voucherNo: r.receiptNo,
      description: r.description,
      totalAmount: computeSalesReturnTotals(r.lines).costAmount,
      person: r.deliverer,
      objectName: r.customerName,
      typeName: 'Nhập kho từ hàng bán bị trả lại',
      lines: r.lines.map((l) => ({ ...l, unitPrice: l.unitCost, amount: l.costAmount })),
    }));
}

export const stockVouchersDb = {
  async list(params: PurchaseVoucherListParams): Promise<StockVoucherRow[]> {
    await delay();
    return clone(
      [...receiptStore.receipts.map(receiptRow), ...issueRows(), ...purchaseRows(), ...salesRows(), ...returnRows(), ...salesReturnRows()]
        .filter((v) => v.postingDate >= params.from && v.postingDate <= params.to)
        .sort((a, b) => b.postingDate.localeCompare(a.postingDate) || b.voucherNo.localeCompare(a.voucherNo)),
    );
  },

  async get(id: string): Promise<StockReceipt> {
    await delay(60);
    return clone(find(id));
  },

  async create(input: StockReceiptInput): Promise<StockReceipt> {
    await delay();
    assertValid(input);
    return save(`sr-${uid()}`, input);
  },

  async update(id: string, input: StockReceiptInput): Promise<StockReceipt> {
    await delay();
    assertValid(input, find(id));
    assertNotUsed(id);
    return save(id, input);
  },

  async remove(id: string): Promise<void> {
    await delay();
    find(id);
    assertNotUsed(id);
    inventoryDb.setReceipt(id, []);
    receiptStore.receipts = receiptStore.receipts.filter((r) => r.id !== id);
  },

  async nextNo(): Promise<string> {
    await delay(60);
    return nextNumber('NK', 6, 21000, usedNumbers());
  },

  async findByReference(referenceNote: string): Promise<StockReceipt | null> {
    await delay(60);
    return clone(receiptStore.receipts.find((r) => splitReferences(r.referenceNote).includes(referenceNote)) ?? null);
  },

  async returnableIssues(): Promise<ReturnableIssue[]> {
    await delay(60);
    const codes = new Map((await itemsDb.list()).map((i) => [i.id, i.code]));
    const lots = new Map(inventoryDb.lots().map((l) => [l.id, l]));
    return inventoryDb.issues().flatMap((issue) => {
      if (!isSaleIssue(issue)) return [];
      const lot = issue.lotId ? lots.get(issue.lotId) : undefined;
      if (!lot) return [];
      return {
        docNo: issue.docNo,
        itemCode: codes.get(issue.itemId) ?? '',
        customerId: issue.customerId,
        warehouseCode: issue.warehouseCode,
        unitCost: lot.unitCost,
        expiryDate: lot.expiryDate,
      };
    });
  },
};
