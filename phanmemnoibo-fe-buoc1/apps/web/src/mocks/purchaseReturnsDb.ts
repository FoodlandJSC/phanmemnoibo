import {
  computeReturnLine,
  returnNumberOf,
  uid,
  type PurchaseReturn,
  type PurchaseReturnInput,
  type PurchaseReturnLine,
  type PurchaseVoucherListParams,
  type ReturnSource,
} from '@foodland/shared';
import { cashNumbersOf } from './cashStore';
import { clone, delay } from './delay';
import { inventoryDb } from './inventoryDb';
import { itemsDb } from './itemsDb';
import { nextNumber } from './numbering';
import { purchaseReturnStore } from './purchaseReturnStore';
import { purchaseStore } from './purchaseStore';
import { salesStore } from './salesStore';

/**
 * Mô phỏng backend của Trả lại hàng mua. "Trả lại hàng trong kho" xuất đúng lô đã chọn; hàng đã bán thì
 * không trả được và không có "Chờ hàng về". Chứng từ mua gốc không bắt buộc (người dùng chốt 05/12/2026).
 */
function find(id: string): PurchaseReturn {
  const found = purchaseReturnStore.returns.find((r) => r.id === id);
  if (!found) throw new Error('Không tìm thấy chứng từ trả lại hàng mua.');
  return found;
}

const others = (exceptId?: string) => purchaseReturnStore.returns.filter((r) => r.id !== exceptId);

/** Số đã trả của một dòng chứng từ mua trên các chứng từ trả lại khác. */
const returnedOf = (lineId: string, exceptId?: string) =>
  others(exceptId)
    .flatMap((r) => r.lines)
    .filter((l) => l.purchaseVoucherLineId === lineId)
    .reduce((sum, l) => sum + l.quantity, 0);

/** Phiếu xuất đã có trong sổ kho và trên chứng từ bán, chứng từ trả lại khác. */
const usedIssueNos = (exceptId?: string) => [
  ...inventoryDb
    .issues()
    .filter((x) => !(exceptId && x.id.startsWith(`iss-sv-${exceptId}-`)))
    .map((x) => x.docNo),
  ...salesStore.vouchers.map((v) => v.issueNo),
  ...others(exceptId).map((r) => r.issueNo),
];
const usedCashNos = (exceptId?: string) => [
  ...salesStore.vouchers.map((v) => v.cashNo),
  ...others(exceptId).map((r) => r.cashNo),
  ...cashNumbersOf('PT'),
];

async function assertValid(input: PurchaseReturnInput, exceptId?: string) {
  const unique = (value: string, used: string[], label: string) => {
    if (!value) throw new Error(`Nhập ${label}.`);
    if (used.some((n) => n.toLowerCase() === value.toLowerCase())) throw new Error(`${label} "${value}" đã tồn tại.`);
  };
  if (input.isStockOut) unique(input.issueNo, usedIssueNos(exceptId), 'Số phiếu xuất');
  else if (input.settlement === 'offsetDebt') unique(input.debitNo, others(exceptId).map((r) => r.debitNo), 'Số chứng từ');
  if (input.settlement === 'cash') unique(input.cashNo, usedCashNos(exceptId), 'Số phiếu thu');
  if (input.postingDate < input.voucherDate) throw new Error('Ngày hạch toán không được trước ngày chứng từ.');

  const items = await itemsDb.list();
  const services = new Set(items.filter((i) => i.type === 'service').map((i) => i.id));
  const lots = new Map(inventoryDb.lots().map((l) => [l.id, l]));
  const purchased = new Map(purchaseStore.vouchers.flatMap((v) => v.lines).map((l) => [l.id, l.quantity]));
  const takenFromLot = new Map<string, number>();
  const takenFromLine = new Map<string, number>();

  const assertLot = (line: PurchaseReturnLine, postingDate: string) => {
    if (!line.warehouseCode) throw new Error(`${line.itemCode}: chọn kho xuất.`);
    const lot = line.lotId ? lots.get(line.lotId) : undefined;
    if (!lot) throw new Error(`${line.itemCode}: chọn phiếu nhập để xuất trả.`);
    if (lot.itemId !== line.itemId || lot.warehouseCode !== line.warehouseCode) {
      throw new Error(`${line.itemCode}: phiếu nhập đã chọn không có mặt hàng này ở kho này, hãy chọn lại.`);
    }
    if (lot.receiptDate > postingDate) {
      throw new Error(`${line.itemCode}: phiếu nhập ${lot.receiptNo} có ngày sau ngày xuất.`);
    }
    const total = (takenFromLot.get(lot.id) ?? 0) + line.quantity;
    takenFromLot.set(lot.id, total);
    const available = inventoryDb.remainingOf(lot, exceptId);
    if (total > available) {
      throw new Error(`${line.itemCode}: phiếu nhập ${lot.receiptNo} chỉ còn ${available}, hàng đã bán thì không trả được.`);
    }
  };

  for (const line of input.lines) {
    if (!(line.quantity > 0)) throw new Error(`${line.itemCode}: số lượng phải lớn hơn 0.`);
    if (line.unitPrice < 0) throw new Error(`${line.itemCode}: đơn giá không được âm.`);
    // Kiểm tra lô trước: hàng đã bán thì báo theo số lô còn, không theo số đã mua.
    if (input.isStockOut && !services.has(line.itemId)) assertLot(line, input.postingDate);
    if (line.purchaseVoucherLineId) {
      const total = (takenFromLine.get(line.purchaseVoucherLineId) ?? 0) + line.quantity;
      takenFromLine.set(line.purchaseVoucherLineId, total);
      const left = (purchased.get(line.purchaseVoucherLineId) ?? 0) - returnedOf(line.purchaseVoucherLineId, exceptId);
      if (total > left) throw new Error(`${line.itemCode}: chứng từ ${line.purchaseVoucherNo} chỉ còn trả được ${left}.`);
    }
  }
}

async function issue(record: PurchaseReturn) {
  const services = new Set((await itemsDb.list()).filter((i) => i.type === 'service').map((i) => i.id));
  inventoryDb.setIssues(
    record.id,
    !record.isStockOut
      ? []
      : record.lines
          .filter((l) => !services.has(l.itemId))
          .map((line) => ({
            itemId: line.itemId,
            docNo: record.issueNo,
            date: record.postingDate,
            warehouseCode: line.warehouseCode,
            lotId: line.lotId,
            customerId: record.supplierId,
            quantity: line.quantity,
            salePrice: line.unitPrice,
            salesOrderLineId: null,
            isPurchaseReturn: true,
          })),
  );
}

async function save(id: string, input: PurchaseReturnInput): Promise<PurchaseReturn> {
  const record: PurchaseReturn = {
    ...input,
    id,
    lines: input.lines.map((line) =>
      computeReturnLine(input.isStockOut ? line : { ...line, lotId: null, receiptNo: '', unitCost: 0 }),
    ),
  };
  purchaseReturnStore.returns = [record, ...others(id)];
  await issue(record);
  return clone(record);
}

export const purchaseReturnsDb = {
  async list(params: PurchaseVoucherListParams): Promise<PurchaseReturn[]> {
    await delay();
    return clone(
      purchaseReturnStore.returns
        .filter((r) => r.postingDate >= params.from && r.postingDate <= params.to)
        .sort((a, b) => b.postingDate.localeCompare(a.postingDate) || returnNumberOf(b).localeCompare(returnNumberOf(a))),
    );
  },

  async get(id: string): Promise<PurchaseReturn> {
    await delay(60);
    return clone(find(id));
  },

  async create(input: PurchaseReturnInput): Promise<PurchaseReturn> {
    await delay();
    await assertValid(input);
    return save(`pr-${uid()}`, input);
  },

  async update(id: string, input: PurchaseReturnInput): Promise<PurchaseReturn> {
    await delay();
    find(id);
    await assertValid(input, id);
    return save(id, input);
  },

  async remove(id: string): Promise<void> {
    await delay();
    find(id);
    inventoryDb.setIssues(id, []);
    purchaseReturnStore.returns = others(id);
  },

  /** [GIẢ ĐỊNH] Phiếu xuất XK + 6 số, phiếu thu PT + 5, giảm công nợ MTL + 5, hóa đơn 7 số. */
  async nextNumbers(): Promise<{ issueNo: string; cashNo: string; debitNo: string; invoiceNo: string }> {
    await delay(60);
    const returns = purchaseReturnStore.returns;
    return {
      issueNo: nextNumber('XK', 6, 65500, usedIssueNos()),
      cashNo: nextNumber('PT', 5, 3500, usedCashNos()),
      debitNo: nextNumber('MTL', 5, 0, returns.map((r) => r.debitNo)),
      invoiceNo: nextNumber('', 7, 100, returns.map((r) => r.invoiceNo)),
    };
  },

  /** Dòng chứng từ mua còn trả được. Trả trong kho thì tối đa bằng số lô đó còn tồn. */
  async sources(isStockOut: boolean, exceptId?: string): Promise<ReturnSource[]> {
    await delay(60);
    const lots = new Map(inventoryDb.lots().map((l) => [l.id, l]));
    return clone(
      purchaseStore.vouchers
        .flatMap((v) =>
          v.lines.map((line, index) => {
            const lot = v.type === 'stock' ? lots.get(`lot-${v.id}-${index}`) : undefined;
            const notReturned = line.quantity - returnedOf(line.id, exceptId);
            const available = !isStockOut
              ? notReturned
              : lot
                ? Math.min(notReturned, inventoryDb.remainingOf(lot, exceptId))
                : 0;
            return {
              id: line.id,
              voucherId: v.id,
              voucherNo: v.voucherNo,
              postingDate: v.postingDate,
              voucherDate: v.voucherDate,
              invoiceNo: v.invoiceNo,
              invoiceDate: v.invoiceNo ? v.invoiceDate : null,
              currencyCode: v.currencyCode,
              exchangeRate: v.exchangeRate,
              supplierId: v.supplierId,
              supplierName: v.supplierName,
              itemId: line.itemId,
              itemCode: line.itemCode,
              itemName: line.itemName,
              unit: line.unit,
              warehouseCode: line.warehouseCode,
              quantity: line.quantity,
              available,
              unitPrice: line.quantity ? Math.round(((line.amount - line.discountAmount) / line.quantity) * 10000) / 10000 : 0,
              vatRate: line.vatRate,
              purchaseOrderNo: line.purchaseOrderNo,
              lotId: lot?.id ?? null,
              unitCost: lot?.unitCost ?? 0,
              lotNo: line.lotNo,
              expiryDate: line.expiryDate,
            };
          }),
        )
        .filter((source) => source.available > 0)
        .sort((a, b) => b.voucherDate.localeCompare(a.voucherDate) || b.voucherNo.localeCompare(a.voucherNo)),
    );
  },
};
