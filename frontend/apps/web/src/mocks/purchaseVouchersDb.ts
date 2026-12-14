import {
  allocateShipping,
  isPurchaseCostVoucher,
  landedValue,
  purchaseCostTotal,
  uid,
  type PurchaseCostVoucher,
  type PurchaseCostVoucherParams,
  type PurchaseVoucher,
  type PurchaseVoucherInput,
  type PurchaseVoucherListParams,
} from '@foodland/shared';
import { clone, delay } from './delay';
import { inventoryDb } from './inventoryDb';
import { nextNumber } from './numbering';
import { cashNumbersOf } from './cashStore';
import { purchaseReturnStore } from './purchaseReturnStore';
import { purchaseStore } from './purchaseStore';
import { receiptStore } from './receiptStore';
import { salesReturnReceiptNos, salesReturnStore } from './salesReturnStore';
import { deliveryStore } from './deliveryStore';
import { sessionUser } from './userStore';

/**
 * Mô phỏng backend: chứng từ loại 1 sinh lô nhập kho; số nhận của đơn mua tính từ các dòng ở đây.
 * Chứng từ mẫu không sinh lô vì tồn mẫu đã dựng sẵn riêng.
 */
function find(id: string): PurchaseVoucher {
  const found = purchaseStore.vouchers.find((v) => v.id === id);
  if (!found) throw new Error('Không tìm thấy chứng từ mua hàng.');
  return found;
}

function assertValid(input: PurchaseVoucherInput, exceptId?: string) {
  // Số phiếu nhập dùng chung với phiếu lập ở Kho.
  const number = input.voucherNo.toLowerCase();
  const duplicated =
    purchaseStore.vouchers.some((v) => v.id !== exceptId && v.voucherNo.toLowerCase() === number) ||
    receiptStore.receipts.some((r) => r.receiptNo.toLowerCase() === number) ||
    salesReturnReceiptNos().some((n) => n.toLowerCase() === number);
  if (duplicated) throw new Error(`Số chứng từ "${input.voucherNo}" đã tồn tại.`);
  if (input.type === 'stock' && input.lines.some((l) => !l.warehouseCode)) {
    throw new Error('Mua hàng nhập kho thì mọi dòng phải chọn kho.');
  }
}

/** Tổng đã phân bổ của một chứng từ chi phí vào các chứng từ mua khác `exceptId`. */
function allocatedOf(costVoucherId: string, exceptId?: string) {
  return purchaseStore.vouchers
    .filter((v) => v.id !== exceptId)
    .flatMap((v) => v.costLinks ?? [])
    .filter((l) => l.costVoucherId === costVoucherId)
    .reduce((sum, l) => sum + l.amount, 0);
}

function assertCostLinks(input: PurchaseVoucherInput, exceptId?: string) {
  const links = input.costLinks ?? [];
  if (links.length && input.type !== 'stock') throw new Error('Chỉ phân bổ chi phí mua hàng cho chứng từ mua hàng nhập kho.');
  for (const link of links) {
    const cost = purchaseStore.vouchers.find((v) => v.id === link.costVoucherId);
    if (!cost || !isPurchaseCostVoucher(cost)) throw new Error('Không tìm thấy chứng từ chi phí mua hàng.');
    if (!(link.amount > 0)) throw new Error(`Nhập số phân bổ của chứng từ chi phí ${cost.voucherNo}.`);
    const left = purchaseCostTotal(cost) - allocatedOf(cost.id, exceptId);
    if (link.amount > left) throw new Error(`Chứng từ chi phí ${cost.voucherNo} chỉ còn ${left.toLocaleString('vi-VN')} chưa phân bổ.`);
  }
  if (new Set(links.map((l) => l.costVoucherId)).size !== links.length) throw new Error('Một chứng từ chi phí chỉ chọn một lần.');
}

/** Chứng từ chi phí đã phân bổ vào chứng từ mua thì không sửa, xóa (sẽ làm lệch giá vốn đã chia). */
function assertCostNotAllocated(id: string) {
  const user = purchaseStore.vouchers.find((v) => (v.costLinks ?? []).some((l) => l.costVoucherId === id));
  if (user) throw new Error(`Chứng từ chi phí này đã phân bổ vào chứng từ ${user.voucherNo}. Gỡ ở tab "Chi phí" của chứng từ đó trước.`);
}

const withCosts = (input: PurchaseVoucherInput) =>
  allocateShipping(
    input.lines,
    input.shippingFee,
    (input.costLinks ?? []).reduce((sum, l) => sum + l.amount, 0),
    input.costBasis ?? 'value',
  );

function assertNotUsed(id: string) {
  const lineIds = new Set(purchaseStore.vouchers.find((v) => v.id === id)?.lines.map((l) => l.id));
  const returned = purchaseReturnStore.returns.some((r) =>
    r.lines.some((l) => l.purchaseVoucherLineId && lineIds.has(l.purchaseVoucherLineId)),
  );
  if (returned) throw new Error('Chứng từ này đã có hàng trả lại, không sửa hoặc xóa được.');
  // [GIẢ ĐỊNH] Lô đã xuất thì không sửa, xóa chứng từ nhập.
  if (inventoryDb.isReceiptUsed(id)) {
    throw new Error('Hàng nhập theo chứng từ này đã được xuất, không sửa hoặc xóa được.');
  }
}

function receive(voucher: PurchaseVoucher) {
  inventoryDb.setReceipt(
    voucher.id,
    voucher.type !== 'stock'
      ? []
      : voucher.lines.map((line) => ({
          itemId: line.itemId,
          receiptNo: voucher.voucherNo,
          receiptDate: voucher.postingDate,
          warehouseCode: line.warehouseCode,
          lotNo: line.lotNo,
          expiryDate: line.expiryDate,
          quantity: line.quantity,
          unitCost: line.quantity ? Math.round((landedValue(line) / line.quantity) * 10000) / 10000 : 0,
        })),
  );
}

export const purchaseVouchersDb = {
  async list(params: PurchaseVoucherListParams): Promise<PurchaseVoucher[]> {
    await delay();
    return clone(
      purchaseStore.vouchers
        .filter((v) => v.postingDate >= params.from && v.postingDate <= params.to)
        .sort((a, b) => b.postingDate.localeCompare(a.postingDate) || b.voucherNo.localeCompare(a.voucherNo)),
    );
  },

  async get(id: string): Promise<PurchaseVoucher> {
    await delay(60);
    return clone(find(id));
  },

  async create(input: PurchaseVoucherInput): Promise<PurchaseVoucher> {
    await delay();
    assertValid(input);
    assertCostLinks(input);
    const voucher: PurchaseVoucher = { ...input, id: `pv-${uid()}`, lines: withCosts(input) };
    purchaseStore.vouchers = [voucher, ...purchaseStore.vouchers];
    receive(voucher);
    deliveryStore.receivers.set(voucher.id, sessionUser()?.profile.userCode ?? '');
    return clone(voucher);
  },

  async update(id: string, input: PurchaseVoucherInput): Promise<PurchaseVoucher> {
    await delay();
    find(id);
    assertValid(input, id);
    assertNotUsed(id);
    assertCostLinks(input, id);
    assertCostNotAllocated(id);
    const voucher: PurchaseVoucher = { ...input, id, lines: withCosts(input) };
    purchaseStore.vouchers = purchaseStore.vouchers.map((v) => (v.id === id ? voucher : v));
    receive(voucher);
    return clone(voucher);
  },

  async remove(id: string): Promise<void> {
    await delay();
    find(id);
    assertNotUsed(id);
    assertCostNotAllocated(id);
    inventoryDb.setReceipt(id, []);
    purchaseStore.vouchers = purchaseStore.vouchers.filter((v) => v.id !== id);
  },

  /** Chứng từ chi phí mua hàng (mua không qua kho, dòng TK 1562) cho hộp "Chọn chứng từ chi phí" và tab Chi phí. */
  async costVouchers(params: PurchaseCostVoucherParams): Promise<PurchaseCostVoucher[]> {
    await delay(60);
    const ids = params.ids ? new Set(params.ids) : null;
    return purchaseStore.vouchers
      .filter(isPurchaseCostVoucher)
      .filter((v) => (!ids || ids.has(v.id)) && (!params.supplierId || v.supplierId === params.supplierId))
      .filter((v) => ids || ((!params.from || v.postingDate >= params.from) && (!params.to || v.postingDate <= params.to)))
      .sort((a, b) => b.postingDate.localeCompare(a.postingDate) || b.voucherNo.localeCompare(a.voucherNo))
      .map((v) => ({
        id: v.id,
        postingDate: v.postingDate,
        voucherDate: v.voucherDate,
        voucherNo: v.voucherNo,
        invoiceNo: v.invoiceNo,
        invoiceDate: v.invoiceDate,
        description: v.description,
        supplierId: v.supplierId,
        supplierName: v.supplierName,
        total: purchaseCostTotal(v),
        allocated: allocatedOf(v.id, params.exceptVoucherId),
      }));
  },

  /** [GIẢ ĐỊNH] Số tự sinh: NK + 6 chữ số, phiếu chi PC + 5 chữ số; sửa tay được. */
  async nextNumbers(): Promise<{ voucherNo: string; cashNo: string }> {
    await delay(60);
    return {
      voucherNo: nextNumber('NK', 6, 21000, [
        ...purchaseStore.vouchers.map((v) => v.voucherNo),
        ...receiptStore.receipts.map((r) => r.receiptNo),
        ...salesReturnReceiptNos(),
      ]),
      cashNo: nextNumber('PC', 5, 3896, [
        ...purchaseStore.vouchers.map((v) => v.cashNo),
        ...salesReturnStore.returns.map((r) => r.cashNo),
        ...cashNumbersOf('PC'),
      ]),
    };
  },
};
