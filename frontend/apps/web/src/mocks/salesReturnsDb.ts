import {
  computeSalesReturnLine,
  isSaleIssue,
  salesNumberOf,
  salesReturnNumberOf,
  uid,
  type SalesReturn,
  type SalesReturnInput,
  type SalesReturnListParams,
  type SalesReturnSource,
  type SoldIssue,
  SALES_TYPE_OF_RETURN,
} from '@foodland/shared';
import { cashNumbersOf } from './cashStore';
import { clone, delay } from './delay';
import { inventoryDb } from './inventoryDb';
import { itemsDb } from './itemsDb';
import { nextNumber } from './numbering';
import { purchaseStore } from './purchaseStore';
import { receiptStore } from './receiptStore';
import { salesReturnStore } from './salesReturnStore';
import { salesStore } from './salesStore';

/**
 * Mô phỏng backend của Hàng bán bị trả lại. "Kiêm phiếu nhập kho" nhập hàng thành lô mới theo số phiếu nhập,
 * giá vốn lấy theo lần xuất bán (người dùng chốt 04/12/2026). Bắt buộc có chứng từ bán gốc (người dùng chốt 07/12/2026).
 */
function find(id: string): SalesReturn {
  const found = salesReturnStore.returns.find((r) => r.id === id);
  if (!found) throw new Error('Không tìm thấy chứng từ hàng bán bị trả lại.');
  return found;
}

const others = (exceptId?: string) => salesReturnStore.returns.filter((r) => r.id !== exceptId);

/** Số đã nhận lại của một dòng chứng từ bán trên các chứng từ trả lại khác. */
const returnedOf = (lineId: string, exceptId?: string) =>
  others(exceptId)
    .flatMap((r) => r.lines)
    .filter((l) => l.salesVoucherLineId === lineId)
    .reduce((sum, l) => sum + l.quantity, 0);

/** Số phiếu nhập NK dùng chung với chứng từ mua và phiếu lập ở Kho. */
const usedReceiptNos = (exceptId?: string) => [
  ...purchaseStore.vouchers.map((v) => v.voucherNo),
  ...receiptStore.receipts.map((r) => r.receiptNo),
  ...others(exceptId).map((r) => r.receiptNo),
];
/** Số phiếu chi PC dùng chung với chứng từ mua. */
const usedCashNos = (exceptId?: string) => [
  ...purchaseStore.vouchers.map((v) => v.cashNo),
  ...others(exceptId).map((r) => r.cashNo),
  ...cashNumbersOf('PC'),
];

async function assertValid(input: SalesReturnInput, exceptId?: string) {
  const unique = (value: string, used: string[], label: string) => {
    if (!value) throw new Error(`Nhập ${label}.`);
    if (used.some((n) => n.toLowerCase() === value.toLowerCase())) throw new Error(`${label} "${value}" đã tồn tại.`);
  };
  if (input.settlement === 'offsetDebt') unique(input.debitNo, others(exceptId).map((r) => r.debitNo), 'Số chứng từ');
  else unique(input.cashNo, usedCashNos(exceptId), 'Số phiếu chi');
  if (input.isStockIn) unique(input.receiptNo, usedReceiptNos(exceptId), 'Số phiếu nhập');
  if (input.postingDate < input.voucherDate) throw new Error('Ngày hạch toán không được trước ngày chứng từ.');

  const services = new Set((await itemsDb.list()).filter((i) => i.type === 'service').map((i) => i.id));
  const sold = new Map(salesStore.vouchers.flatMap((v) => v.lines).map((l) => [l.id, l.quantity]));
  const taken = new Map<string, number>();
  for (const line of input.lines) {
    if (!(line.quantity > 0)) throw new Error(`${line.itemCode}: số lượng phải lớn hơn 0.`);
    if (line.unitPrice < 0) throw new Error(`${line.itemCode}: đơn giá không được âm.`);
    // Người dùng chốt 07/12/2026: hàng bán bị trả lại bắt buộc có chứng từ bán gốc.
    if (!line.salesVoucherLineId) {
      throw new Error(`${line.itemCode}: bắt buộc chọn từ chứng từ bán gốc (ô "Nhập số HĐ/số CT bán hàng").`);
    }
    if (input.isStockIn && !services.has(line.itemId) && !line.warehouseCode) {
      throw new Error(`${line.itemCode}: chọn kho nhập lại.`);
    }
    if (line.salesVoucherLineId) {
      const total = (taken.get(line.salesVoucherLineId) ?? 0) + line.quantity;
      taken.set(line.salesVoucherLineId, total);
      const left = (sold.get(line.salesVoucherLineId) ?? 0) - returnedOf(line.salesVoucherLineId, exceptId);
      if (total > left) throw new Error(`${line.itemCode}: chứng từ ${line.salesVoucherNo} chỉ còn nhận lại được ${left}.`);
    }
  }
}

async function receive(record: SalesReturn) {
  const services = new Set((await itemsDb.list()).filter((i) => i.type === 'service').map((i) => i.id));
  inventoryDb.setReceipt(
    record.id,
    !record.isStockIn
      ? []
      : record.lines
          .filter((l) => !services.has(l.itemId))
          .map((line) => ({
            itemId: line.itemId,
            receiptNo: record.receiptNo,
            description: 'Nhập kho hàng bán bị trả lại',
            receiptDate: record.postingDate,
            warehouseCode: line.warehouseCode,
            lotNo: line.lotNo,
            expiryDate: line.expiryDate,
            quantity: line.quantity,
            unitCost: line.unitCost,
          })),
  );
}

function assertNotUsed(id: string) {
  if (inventoryDb.isReceiptUsed(id)) {
    throw new Error('Hàng nhập lại theo chứng từ này đã được xuất, không sửa hoặc xóa được.');
  }
}

async function save(id: string, input: SalesReturnInput): Promise<SalesReturn> {
  const record: SalesReturn = {
    ...input,
    id,
    lines: input.lines.map((line) => computeSalesReturnLine(input.isStockIn ? line : { ...line, unitCost: 0 }, input.type)),
  };
  salesReturnStore.returns = [record, ...others(id)];
  await receive(record);
  return clone(record);
}

export const salesReturnsDb = {
  /** Dòng chứng từ bán đã có trả lại thì chứng từ bán không sửa, xóa được. */
  hasReturnOf(voucherId: string): boolean {
    const lineIds = new Set(salesStore.vouchers.find((v) => v.id === voucherId)?.lines.map((l) => l.id));
    return salesReturnStore.returns.some((r) => r.lines.some((l) => l.salesVoucherLineId && lineIds.has(l.salesVoucherLineId)));
  },

  async list(params: SalesReturnListParams): Promise<SalesReturn[]> {
    await delay();
    return clone(
      salesReturnStore.returns
        .filter((r) => r.postingDate >= params.from && r.postingDate <= params.to)
        .sort((a, b) => b.postingDate.localeCompare(a.postingDate) || salesReturnNumberOf(b).localeCompare(salesReturnNumberOf(a))),
    );
  },

  async get(id: string): Promise<SalesReturn> {
    await delay(60);
    return clone(find(id));
  },

  async create(input: SalesReturnInput): Promise<SalesReturn> {
    await delay();
    await assertValid(input);
    return save(`srt-${uid()}`, input);
  },

  async update(id: string, input: SalesReturnInput): Promise<SalesReturn> {
    await delay();
    find(id);
    await assertValid(input, id);
    assertNotUsed(id);
    return save(id, input);
  },

  async remove(id: string): Promise<void> {
    await delay();
    find(id);
    assertNotUsed(id);
    inventoryDb.setReceipt(id, []);
    salesReturnStore.returns = others(id);
  },

  /** [GIẢ ĐỊNH] Số tự sinh: giảm công nợ BTL + 4 chữ số, phiếu chi PC + 5, phiếu nhập NK + 6. */
  async nextNumbers(): Promise<{ debitNo: string; cashNo: string; receiptNo: string }> {
    await delay(60);
    return {
      debitNo: nextNumber('BTL', 4, 0, salesReturnStore.returns.map((r) => r.debitNo)),
      cashNo: nextNumber('PC', 5, 3896, usedCashNos()),
      receiptNo: nextNumber('NK', 6, 21000, usedReceiptNos()),
    };
  },

  /** Dòng chứng từ bán còn nhận lại được (chưa tính dòng đang "Chờ hàng về", vì chưa giao). */
  async sources(returnType: SalesReturn['type'], exceptId?: string): Promise<SalesReturnSource[]> {
    await delay(60);
    return clone(
      salesStore.vouchers
        .filter((v) => v.type === SALES_TYPE_OF_RETURN[returnType])
        .flatMap((v) =>
          v.lines
            .filter((l) => !l.waiting && l.itemCode)
            .map((l) => ({
              id: l.id,
              voucherId: v.id,
              voucherNo: salesNumberOf(v),
              postingDate: v.postingDate,
              voucherDate: v.voucherDate,
              invoiceNo: v.invoiceNo,
              customerId: v.customerId,
              customerName: v.customerName,
              partnerId: v.partnerId,
              partnerName: v.partnerName,
              itemId: l.itemId,
              itemCode: l.itemCode,
              itemName: l.itemName,
              unit: l.unit,
              warehouseCode: l.warehouseCode,
              quantity: l.quantity,
              available: l.quantity - returnedOf(l.id, exceptId),
              unitPrice: l.isPromotion ? 0 : l.unitPrice,
              discountRate: l.discountRate,
              vatRate: l.vatRate,
              salesOrderNo: l.salesOrder,
              issueNo: v.isIssueStock ? v.issueNo : '',
              unitCost: l.unitCost,
              lotNo: l.lotNo,
              expiryDate: l.expiryDate,
            })),
        )
        .filter((s) => s.available > 0)
        .sort((a, b) => b.voucherDate.localeCompare(a.voucherDate) || b.voucherNo.localeCompare(a.voucherNo)),
    );
  },

  /** Các lần xuất bán có lô, để chọn "Số phiếu xuất". */
  async soldIssues(): Promise<SoldIssue[]> {
    await delay(60);
    const codes = new Map((await itemsDb.list()).map((i) => [i.id, i.code]));
    const lots = new Map(inventoryDb.lots().map((l) => [l.id, l]));
    return inventoryDb.issues().flatMap((issue) => {
      const lot = issue.lotId ? lots.get(issue.lotId) : undefined;
      if (!lot || !isSaleIssue(issue)) return [];
      return {
        docNo: issue.docNo,
        itemId: issue.itemId,
        itemCode: codes.get(issue.itemId) ?? '',
        customerId: issue.customerId,
        warehouseCode: issue.warehouseCode,
        unitCost: lot.unitCost,
        lotNo: lot.lotNo ?? '',
        expiryDate: lot.expiryDate,
      };
    });
  },
};
