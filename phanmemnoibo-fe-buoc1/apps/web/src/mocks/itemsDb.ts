import { uid, type Item, type ItemInput, type ItemRow } from '@foodland/shared';
import { EXTRA_ITEMS_SEED, ITEMS_SEED } from './catalogSeed';
import { clone, delay } from './delay';
import { purchaseOrdersDb } from './purchaseOrdersDb';

/** Dữ liệu giả trong bộ nhớ, mô phỏng backend. Tải lại trang là về dữ liệu mẫu. */
let items: Item[] = clone([...ITEMS_SEED, ...EXTRA_ITEMS_SEED]);

/** Chưa có phân hệ Kho, Mua hàng: số tồn và giá mua gần nhất của hàng mẫu là số bịa. */
const SAMPLE_STOCK = new Map(
  ITEMS_SEED.map((item, i) => [item.id, { quantity: (i * 7) % 60, lastPrice: item.purchasePrice }]),
);

function toRow(item: Item): ItemRow {
  const sample = SAMPLE_STOCK.get(item.id);
  const stockQuantity = sample?.quantity ?? 0;
  return {
    ...item,
    stockQuantity,
    stockValue: stockQuantity * (sample?.lastPrice ?? 0),
    lastPurchasePrice: sample?.lastPrice ?? 0,
  };
}

function assertValid(input: ItemInput, exceptId?: string) {
  if (items.some((i) => i.id !== exceptId && i.code.toLowerCase() === input.code.toLowerCase())) {
    throw new Error(`Mã "${input.code}" đã tồn tại.`);
  }
  const units = input.unitConversions.map((c) => c.unit);
  if (new Set(units).size !== units.length) throw new Error('Đơn vị chuyển đổi bị trùng.');
  if (units.includes(input.unit)) throw new Error('Đơn vị chuyển đổi phải khác đơn vị tính chính.');
  if (input.unitConversions.some((c) => !c.rate || c.rate <= 0)) {
    throw new Error('Tỷ lệ chuyển đổi phải lớn hơn 0.');
  }
}

export const itemsDb = {
  async list(): Promise<ItemRow[]> {
    await delay(80);
    return clone(items.map(toRow));
  },

  usesUnit(unit: string): boolean {
    return items.some((i) => i.unit === unit || i.unitConversions.some((c) => c.unit === unit));
  },

  hasCategoryMember(categoryCode: string): boolean {
    return items.some((i) => i.categoryCodes.includes(categoryCode));
  },

  /** Đặt lại thành viên của một nhóm; `oldCode` khác `newCode` khi nhóm được đổi mã. */
  setCategoryMembers(oldCode: string, newCode: string, memberIds: string[]): void {
    items = items.map((i) => {
      const rest = i.categoryCodes.filter((c) => c !== oldCode && c !== newCode);
      return { ...i, categoryCodes: memberIds.includes(i.id) ? [...rest, newCode] : rest };
    });
  },

  async create(input: ItemInput): Promise<Item> {
    await delay();
    assertValid(input);
    const created: Item = { ...input, id: `it-${uid()}` };
    items = [...items, created];
    return clone(created);
  },

  async update(id: string, input: ItemInput): Promise<Item> {
    await delay();
    const current = items.find((i) => i.id === id);
    if (!current) throw new Error('Không tìm thấy vật tư hàng hóa.');
    assertValid(input, id);
    const updated: Item = { ...input, id };
    items = items.map((i) => (i.id === id ? updated : i));
    // Backend thật tham chiếu theo item_id; ở đây đơn mua giữ mã nên phải đổi theo.
    if (current.code !== updated.code) purchaseOrdersDb.renameItem(current.code, updated.code);
    return clone(updated);
  },

  async remove(id: string): Promise<void> {
    await delay();
    const current = items.find((i) => i.id === id);
    if (!current) throw new Error('Không tìm thấy vật tư hàng hóa.');
    if (purchaseOrdersDb.hasItem(current.code)) {
      throw new Error('Vật tư đã phát sinh chứng từ, không thể xóa. Hãy tích "Ngừng theo dõi".');
    }
    items = items.filter((i) => i.id !== id);
  },

  /** [GIẢ ĐỊNH] Mã tự sinh: VT + số tiếp theo; người dùng sửa tay được. */
  async nextCode(): Promise<string> {
    await delay(60);
    let max = 0;
    for (const item of items) {
      const match = /^VT(\d+)$/.exec(item.code);
      if (match) max = Math.max(max, Number(match[1]));
    }
    return `VT${String(max + 1).padStart(5, '0')}`;
  },
};
