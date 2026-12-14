import type { Warehouse } from '@foodland/shared';
import { assertUniqueCode, createCatalogDb } from './catalogFactory';
import { ITEMS_SEED, WAREHOUSES_SEED } from './catalogSeed';
import { inventoryDb } from './inventoryDb';
import { purchaseStore } from './purchaseStore';

/** Kho đã có lô hàng, phiếu xuất, đơn hoặc chứng từ mua, hay là kho ngầm định của vật tư. */
const isUsed = (code: string) =>
  inventoryDb.lots().some((l) => l.warehouseCode === code) ||
  inventoryDb.issues().some((x) => x.warehouseCode === code) ||
  purchaseStore.vouchers.some((v) => v.lines.some((l) => l.warehouseCode === code)) ||
  purchaseStore.orders.some((o) => o.lines.some((l) => l.warehouseCode === code)) ||
  ITEMS_SEED.some((i) => i.warehouseCode === code);

const base = createCatalogDb<Warehouse>('wh', [...WAREHOUSES_SEED], {
  check: (input, others) => {
    assertUniqueCode(input.code, others, 'Mã kho');
    if (!input.name.trim()) throw new Error('Nhập tên kho.');
  },
  blocked: (record) => (isUsed(record.code) ? 'Kho đã phát sinh chứng từ hoặc đang là kho ngầm định, không thể xóa. Hãy tích "Ngừng theo dõi".' : null),
});

export const warehousesDb = {
  ...base,
  /** Chứng từ lưu thẳng mã kho nên không đổi mã của kho đã dùng `[GIẢ ĐỊNH]`. */
  async update(id: string, input: Omit<Warehouse, 'id'>): Promise<Warehouse> {
    const current = base.all().find((w) => w.id === id);
    if (current && current.code !== input.code && isUsed(current.code)) throw new Error('Kho đã phát sinh chứng từ, không đổi mã được.');
    return base.update(id, input);
  },
};
