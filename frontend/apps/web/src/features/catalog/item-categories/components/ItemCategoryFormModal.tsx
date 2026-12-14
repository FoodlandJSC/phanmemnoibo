import type { ColDef } from 'ag-grid-community';
import { ITEM_TYPE_LABELS, type ItemCategory, type ItemRow } from '@foodland/shared';
import { GroupFormModal, type GroupFormMode } from '@/shared/catalog';
import { useCategoryMembers, useItemCategories, useSaveItemCategory } from '../hooks/useItemCategories';

const memberColumns: ColDef<ItemRow>[] = [
  { field: 'code', headerName: 'Mã', width: 150 },
  { field: 'name', headerName: 'Tên', flex: 1, minWidth: 200 },
  { colId: 'type', headerName: 'Tính chất', width: 140, valueGetter: (p) => (p.data?.type ? ITEM_TYPE_LABELS[p.data.type] : '') },
  { field: 'unit', headerName: 'ĐVT', width: 100 },
];

const belongsTo = (item: ItemRow, code: string) => item.categoryCodes.includes(code);
const NO_ITEMS: ItemRow[] = [];

interface ItemCategoryFormModalProps {
  mode: GroupFormMode;
  source?: ItemCategory;
  parentId?: string | null;
  onClose: () => void;
  onSaved?: (category: ItemCategory) => void;
}

export function ItemCategoryFormModal(props: ItemCategoryFormModalProps) {
  const categories = useItemCategories();
  const items = useCategoryMembers();
  const save = useSaveItemCategory();

  return (
    <GroupFormModal<ItemCategory, ItemRow>
      {...props}
      noun="Nhóm vật tư, hàng hóa, dịch vụ"
      groups={categories.data ?? []}
      members={{
        title: 'Danh sách vật tư, hàng hóa, dịch vụ',
        pickerTitle: 'Chọn vật tư, hàng hóa, dịch vụ',
        all: items.data ?? NO_ITEMS,
        loading: items.isLoading,
        columns: memberColumns,
        belongsTo,
      }}
      saving={save.isPending}
      onSave={(id, { description: _description, ...input }) => save.mutateAsync({ id, input })}
    />
  );
}
