import type { ItemCategory, ItemCategoryInput, ItemRow } from '@foodland/shared';
import { itemsApi } from '@/features/catalog/items';
import { catalogApi, type CatalogApi } from '@/shared/api/catalog';

interface ItemCategoriesApi extends CatalogApi<ItemCategory, ItemCategoryInput> {
  /** Vật tư để chọn vào nhóm. */
  listMembers: () => Promise<ItemRow[]>;
}

export const itemCategoriesApi: ItemCategoriesApi = { ...catalogApi<ItemCategory, ItemCategoryInput>('item-categories'), listMembers: () => itemsApi.list() };
