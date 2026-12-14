import {
  computeTransferLine,
  uid,
  type PurchaseVoucherListParams,
  type StockTransfer,
  type StockTransferInput,
  type StockTransferRow,
} from '@foodland/shared';
import { clone, delay } from './delay';
import { inventoryDb } from './inventoryDb';
import { nextNumber } from './numbering';
import { stockIssueStore } from './stockIssueStore';

/**
 * Mô phỏng backend của Chuyển kho nội bộ. Hàng chuyển đi bớt ở lô nguồn (dòng xuất loại 'transfer') và thành
 * lô mới ở kho nhận, giữ phiếu nhập gốc, số lô, hạn dùng, giá vốn. Tổng tồn không đổi.
 */
function find(id: string): StockTransfer {
  const found = stockIssueStore.transfers.find((t) => t.id === id);
  if (!found) throw new Error('Không tìm thấy phiếu chuyển kho.');
  return found;
}

const usedNumbers = (exceptId?: string) => stockIssueStore.transfers.filter((t) => t.id !== exceptId).map((t) => t.transferNo);

function assertValid(input: StockTransferInput, exceptId?: string) {
  const number = input.transferNo.trim().toLowerCase();
  if (!number) throw new Error('Nhập số chứng từ.');
  if (usedNumbers(exceptId).some((n) => n.toLowerCase() === number)) throw new Error(`Số chứng từ "${input.transferNo}" đã tồn tại.`);
  if (input.postingDate < input.voucherDate) throw new Error('Ngày hạch toán không được trước ngày chứng từ.');
  if (input.lines.length === 0) throw new Error('Phiếu cần có ít nhất một dòng hàng.');

  const lots = new Map(inventoryDb.lots().map((l) => [l.id, l]));
  const taken = new Map<string, number>();
  for (const line of input.lines) {
    const name = line.itemCode;
    if (!(line.quantity > 0)) throw new Error(`${name}: số lượng phải lớn hơn 0.`);
    const lot = line.lotId ? lots.get(line.lotId) : undefined;
    if (!lot) throw new Error(`${name}: chọn phiếu nhập để chuyển.`);
    if (lot.itemId !== line.itemId || lot.warehouseCode !== line.fromWarehouse) {
      throw new Error(`${name}: phiếu nhập đã chọn không có mặt hàng này ở kho xuất, hãy chọn lại.`);
    }
    if (!line.toWarehouse) throw new Error(`${name}: chọn kho nhập.`);
    if (line.toWarehouse === line.fromWarehouse) throw new Error(`${name}: kho nhập phải khác kho xuất.`);
    if (lot.receiptDate > input.postingDate) throw new Error(`${name}: phiếu nhập ${lot.receiptNo} có ngày sau ngày chuyển.`);
    const total = (taken.get(lot.id) ?? 0) + line.quantity;
    taken.set(lot.id, total);
    const available = inventoryDb.remainingOf(lot, exceptId);
    if (total > available) throw new Error(`${name}: phiếu nhập ${lot.receiptNo} chỉ còn ${available}.`);
  }
}

/** Hàng đã chuyển đến mà đã bị xuất hoặc chuyển tiếp thì phiếu không sửa, xóa được. */
function assertNotUsed(id: string) {
  if (inventoryDb.isReceiptUsed(id)) throw new Error('Hàng chuyển đến theo phiếu này đã được xuất, không sửa hoặc xóa được.');
}

function move(transfer: StockTransfer) {
  inventoryDb.setIssues(
    transfer.id,
    transfer.lines.map((line) => ({
      itemId: line.itemId,
      docNo: transfer.transferNo,
      date: transfer.postingDate,
      warehouseCode: line.fromWarehouse,
      lotId: line.lotId,
      customerId: '',
      quantity: line.quantity,
      salePrice: line.unitPrice,
      salesOrderLineId: null,
      kind: 'transfer' as const,
    })),
  );
  inventoryDb.setReceipt(
    transfer.id,
    transfer.lines.map((line) => ({
      itemId: line.itemId,
      receiptNo: line.receiptNo,
      description: `Chuyển kho ${transfer.transferNo}`,
      transferNo: transfer.transferNo,
      receiptDate: transfer.postingDate,
      warehouseCode: line.toWarehouse,
      lotNo: line.lotNo,
      expiryDate: line.expiryDate,
      quantity: line.quantity,
      unitCost: line.unitPrice,
    })),
  );
}

function save(id: string, input: StockTransferInput): StockTransfer {
  const transfer: StockTransfer = { ...input, id, lines: input.lines.map(computeTransferLine) };
  stockIssueStore.transfers = [transfer, ...stockIssueStore.transfers.filter((t) => t.id !== id)];
  move(transfer);
  return clone(transfer);
}

const unique = (values: string[]) => [...new Set(values)].join(', ');

function row(t: StockTransfer): StockTransferRow {
  return {
    id: t.id,
    postingDate: t.postingDate,
    voucherDate: t.voucherDate,
    transferNo: t.transferNo,
    description: t.description,
    totalAmount: t.lines.reduce((sum, l) => sum + l.amount, 0),
    transporterName: t.transporterName,
    fromWarehouses: unique(t.lines.map((l) => l.fromWarehouse)),
    toWarehouses: unique(t.lines.map((l) => l.toWarehouse)),
    lines: t.lines,
  };
}

export const stockTransfersDb = {
  async list(params: PurchaseVoucherListParams): Promise<StockTransferRow[]> {
    await delay();
    return clone(
      stockIssueStore.transfers
        .filter((t) => t.postingDate >= params.from && t.postingDate <= params.to)
        .map(row)
        .sort((a, b) => b.postingDate.localeCompare(a.postingDate) || b.transferNo.localeCompare(a.transferNo)),
    );
  },

  async get(id: string): Promise<StockTransfer> {
    await delay(60);
    return clone(find(id));
  },

  async create(input: StockTransferInput): Promise<StockTransfer> {
    await delay();
    assertValid(input);
    return save(`tr-${uid()}`, input);
  },

  async update(id: string, input: StockTransferInput): Promise<StockTransfer> {
    await delay();
    find(id);
    assertValid(input, id);
    assertNotUsed(id);
    return save(id, input);
  },

  async remove(id: string): Promise<void> {
    await delay();
    find(id);
    assertNotUsed(id);
    inventoryDb.setIssues(id, []);
    inventoryDb.setReceipt(id, []);
    stockIssueStore.transfers = stockIssueStore.transfers.filter((t) => t.id !== id);
  },

  /** [TỪ ẢNH] Số chuyển kho: CK + 6 số. */
  async nextNo(): Promise<string> {
    await delay(60);
    return nextNumber('CK', 6, 0, usedNumbers());
  },
};
