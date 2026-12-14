import { useCallback } from 'react';
import type { ItemCategory } from '@foodland/shared';
import { TreeCatalogPage } from '@/shared/catalog';
import { ItemCategoryFormModal } from '../components/ItemCategoryFormModal';
import { useDeleteItemCategory, useItemCategories, useSetItemCategoryActive } from '../hooks/useItemCategories';

const NO_CATEGORIES: ItemCategory[] = [];

/** Danh mục Nhóm vật tư, hàng hóa, dịch vụ. */
export function ItemCategoriesPage() {
  const list = useItemCategories();
  const { mutateAsync: remove } = useDeleteItemCategory();
  const { mutateAsync: setActive } = useSetItemCategoryActive();
  const onSetActive = useCallback((id: string, isActive: boolean) => setActive({ id, isActive }), [setActive]);

  return (
    <TreeCatalogPage<ItemCategory>
      title="Nhóm vật tư, hàng hóa, dịch vụ"
      codeHeader="Mã nhóm vật tư, hàng hóa, dịch vụ"
      nameHeader="Tên nhóm vật tư, hàng hóa, dịch vụ"
      exportName="nhom-vat-tu-hang-hoa"
      groups={list.data ?? NO_CATEGORIES}
      loading={list.isFetching}
      onReload={() => void list.refetch()}
      onRemove={remove}
      onSetActive={onSetActive}
      renderForm={(state, close) => <ItemCategoryFormModal {...state} onClose={close} />}
    />
  );
}
