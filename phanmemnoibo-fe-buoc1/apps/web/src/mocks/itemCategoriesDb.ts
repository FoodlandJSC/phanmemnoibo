import { uid, type ItemCategory, type ItemCategoryInput } from '@foodland/shared';
import { ITEM_CATEGORIES_SEED } from './catalogSeed';
import { clone, delay } from './delay';
import { itemsDb } from './itemsDb';

let categories: ItemCategory[] = clone(ITEM_CATEGORIES_SEED);

function find(id: string): ItemCategory {
  const found = categories.find((c) => c.id === id);
  if (!found) throw new Error('Không tìm thấy nhóm.');
  return found;
}

function assertValid(input: ItemCategoryInput, exceptId?: string) {
  if (categories.some((c) => c.id !== exceptId && c.code.toLowerCase() === input.code.toLowerCase())) {
    throw new Error(`Mã "${input.code}" đã tồn tại.`);
  }
  let parentId = input.parentId;
  while (parentId) {
    if (parentId === exceptId) throw new Error('Không thể đặt nhóm vào chính nó hoặc nhóm con của nó.');
    parentId = find(parentId).parentId;
  }
}

export const itemCategoriesDb = {
  async list(): Promise<ItemCategory[]> {
    await delay(60);
    return clone(categories);
  },

  async create({ memberIds, ...input }: ItemCategoryInput): Promise<ItemCategory> {
    await delay();
    assertValid({ ...input, memberIds });
    const created: ItemCategory = { ...input, id: `ic-${uid()}` };
    categories = [...categories, created];
    itemsDb.setCategoryMembers(created.code, created.code, memberIds);
    return clone(created);
  },

  async update(id: string, { memberIds, ...input }: ItemCategoryInput): Promise<ItemCategory> {
    await delay();
    const current = find(id);
    assertValid({ ...input, memberIds }, id);
    const updated: ItemCategory = { ...input, id };
    categories = categories.map((c) => (c.id === id ? updated : c));
    itemsDb.setCategoryMembers(current.code, updated.code, memberIds);
    return clone(updated);
  },

  async setActive(id: string, isActive: boolean): Promise<void> {
    await delay();
    find(id);
    categories = categories.map((c) => (c.id === id ? { ...c, isActive } : c));
  },

  /** [GIẢ ĐỊNH] Không xóa nhóm còn nhóm con hoặc còn vật tư. */
  async remove(id: string): Promise<void> {
    await delay();
    const current = find(id);
    if (categories.some((c) => c.parentId === id)) {
      throw new Error('Nhóm đang có nhóm con, không thể xóa. Hãy xóa nhóm con trước.');
    }
    if (itemsDb.hasCategoryMember(current.code)) {
      throw new Error('Nhóm đang có vật tư hàng hóa, không thể xóa. Hãy tích "Ngừng theo dõi".');
    }
    categories = categories.filter((c) => c.id !== id);
  },
};
