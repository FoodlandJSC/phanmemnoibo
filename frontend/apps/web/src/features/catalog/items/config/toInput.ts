import type { ItemInput, ItemRow } from '@foodland/shared';

/** Bỏ id và các số liệu tính ra, chỉ giữ phần nhập được. */
export function toInput(row: ItemRow): ItemInput {
  const input: Partial<ItemRow> = { ...row };
  delete input.id;
  delete input.hasImage;
  delete input.stockQuantity;
  delete input.stockValue;
  delete input.lastPurchasePrice;
  delete input.lastPurchase;
  return input as ItemInput;
}
