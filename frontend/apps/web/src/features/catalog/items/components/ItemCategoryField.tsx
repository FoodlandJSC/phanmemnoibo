import { buildGroupTree } from '@foodland/shared';
import { ItemCategoryFormModal, useItemCategories } from '@/features/catalog/item-categories';
import { TreePickerField } from '@/shared/ui';

interface ItemCategoryFieldProps {
  value?: string[];
  onChange?: (codes: string[]) => void;
}

/** Ô "Nhóm VTHH". */
export function ItemCategoryField(props: ItemCategoryFieldProps) {
  const categories = useItemCategories();
  return (
    <TreePickerField
      {...props}
      tree={buildGroupTree(categories.data ?? [])}
      label="Nhóm VTHH"
      title="Chọn nhóm vật tư, hàng hóa, dịch vụ"
      codeTitle="Mã nhóm vật tư, hàng hóa, dịch vụ"
      nameTitle="Tên nhóm vật tư, hàng hóa, dịch vụ"
      renderQuickAdd={({ close, pick }) => (
        <ItemCategoryFormModal mode="create" onClose={close} onSaved={(category) => pick(category.code)} />
      )}
    />
  );
}
