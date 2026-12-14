import {
  computeReceiptLine,
  createEmptyReceiptLine,
  RECEIPT_CREDIT_ACCOUNT,
  uid,
  type Item,
  type StockReceiptInput,
  type StockReceiptLine,
  type StockReceiptType,
} from '@foodland/shared';

/** Dữ liệu điền sẵn khi thêm phiếu từ nơi khác (nhân bản, bảng kiểm kê). */
export type ReceiptDraft = Partial<Omit<StockReceiptInput, 'lines'>> & {
  lines?: (Partial<StockReceiptLine> & Pick<StockReceiptLine, 'itemCode' | 'quantity'>)[];
};

/** [GIẢ ĐỊNH] Đơn giá nhập điền sẵn = giá mua của hàng đã gồm thuế. */
export const costOf = (item: Item) => Math.round(item.purchasePrice * (1 + (item.vatRate ?? 0) / 100));

/** Phần tự điền khi chọn mã hàng. */
export function fillFromItem(line: StockReceiptLine, item: Item): StockReceiptLine {
  return {
    ...line,
    itemId: item.id,
    itemCode: item.code,
    itemName: item.name,
    unit: item.unit,
    warehouseCode: item.warehouseCode ?? line.warehouseCode,
    debitAccount: item.inventoryAccount,
    unitPrice: costOf(item),
    issueNo: '',
  };
}

export function draftLines(type: StockReceiptType, draft: ReceiptDraft, items: Item[]): StockReceiptLine[] {
  return (draft.lines ?? []).map((partial) => {
    const base = { ...createEmptyReceiptLine(), creditAccount: RECEIPT_CREDIT_ACCOUNT[type] };
    const item = items.find((i) => i.code === partial.itemCode);
    return computeReceiptLine({ ...(item ? fillFromItem(base, item) : base), ...partial, id: uid() });
  });
}
