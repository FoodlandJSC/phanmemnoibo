import type { ItemCategory, ItemCategoryInput, ItemRow } from '@foodland/shared';
import { itemCategoriesDb } from '@/mocks/itemCategoriesDb';
import { itemsDb } from '@/mocks/itemsDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const itemCategoriesApi = {
  list: (): Promise<ItemCategory[]> => itemCategoriesDb.list(),
  /** Vật tư để chọn vào nhóm. */
  listMembers: (): Promise<ItemRow[]> => itemsDb.list(),
  create: (input: ItemCategoryInput): Promise<ItemCategory> => itemCategoriesDb.create(input),
  update: (id: string, input: ItemCategoryInput): Promise<ItemCategory> => itemCategoriesDb.update(id, input),
  setActive: (id: string, isActive: boolean): Promise<void> => itemCategoriesDb.setActive(id, isActive),
  remove: (id: string): Promise<void> => itemCategoriesDb.remove(id),
};
