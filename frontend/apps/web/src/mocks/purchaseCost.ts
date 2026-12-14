import { landedValue, type PurchaseCost, type PurchaseVoucher, type PurchaseVoucherLine, type StockDetail, type StockLot } from '@foodland/shared';
import { purchaseStore } from './purchaseStore';

/** Giá mua của một đơn vị trên dòng chứng từ: gốc (sau chiết khấu) + thuế + phí vận chuyển. */
function costOfLine(line: PurchaseVoucherLine): PurchaseCost {
  const per = (value: number) => Math.round(value / line.quantity);
  const costBeforeTax = per(line.amount - line.discountAmount);
  const costTax = per(line.vatAmount);
  // Phí vận chuyển của chứng từ và chi phí mua hàng từ tab Chi phí cùng hiện ở cột "Phí vận chuyển" `[GIẢ ĐỊNH]`.
  const costShipping = per((line.shippingAmount || 0) + (line.costAmount || 0));
  return { costBeforeTax, costTax, costShipping, cost: costBeforeTax + costTax + costShipping };
}

const stockVouchers = (): PurchaseVoucher[] => purchaseStore.vouchers.filter((v) => v.type === 'stock');

/** Các lần mua nhập kho của một mặt hàng theo ĐVT chính, mới nhất trước. [GIẢ ĐỊNH] Bỏ qua dòng nhập bằng đơn vị khác. */
export function purchasesOf(itemId: string, unit: string, warehouseCodes: string[]): StockDetail['purchases'] {
  const here = (code: string) => warehouseCodes.length === 0 || warehouseCodes.includes(code);
  return stockVouchers()
    .flatMap((v) =>
      v.lines
        .filter((l) => l.itemId === itemId && l.unit === unit && l.quantity > 0 && here(l.warehouseCode))
        .map((l) => ({
          id: `${v.id}|${l.id}`,
          date: v.voucherDate,
          docNo: v.voucherNo,
          supplierName: v.supplierName,
          quantity: l.quantity,
          ...costOfLine(l),
          // Thành tiền lấy đúng số trên chứng từ (gồm thuế, phí) để không lệch do làm tròn đơn giá.
          amount: landedValue(l),
        })),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.docNo.localeCompare(a.docNo));
}

/**
 * Tách đơn giá nhập của một lô. Backend thật đi từ lô về dòng chứng từ mua.
 * Lô tồn đầu kỳ, hàng bán trả lại... không có chứng từ mua nên chỉ biết đơn giá nhập (trả về null).
 */
export function lotCost(lot: StockLot): Omit<PurchaseCost, 'cost'> | null {
  if (lot.costBeforeTax !== undefined) {
    return { costBeforeTax: lot.costBeforeTax, costTax: lot.costTax ?? 0, costShipping: lot.costShipping ?? 0 };
  }
  const found = stockVouchers()
    .find((v) => v.voucherNo === lot.receiptNo)
    ?.lines.filter((l) => l.itemId === lot.itemId && l.quantity > 0)
    // Một chứng từ có thể có hai dòng cùng mặt hàng: lấy dòng đúng đơn giá của lô.
    .find((l) => Math.abs(landedValue(l) / l.quantity - lot.unitCost) < 1);
  if (!found) return null;
  const { costBeforeTax, costTax, costShipping } = costOfLine(found);
  return { costBeforeTax, costTax, costShipping };
}

export const NO_COST = { costBeforeTax: null, costTax: null, costShipping: null };
