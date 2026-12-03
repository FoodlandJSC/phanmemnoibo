import { buildGroupTree } from '@foodland/shared';
import { PartnerGroupFormModal, usePartnerGroups } from '@/features/catalog/partner-groups';
import { TreePickerField } from '@/shared/ui';

interface GroupFieldProps {
  value?: string[];
  onChange?: (codes: string[]) => void;
}

/** Ô "Nhóm KH, NCC" của đối tượng. */
export function GroupField(props: GroupFieldProps) {
  const groups = usePartnerGroups();
  return (
    <TreePickerField
      {...props}
      tree={buildGroupTree(groups.data ?? [])}
      label="Nhóm KH, NCC"
      title="Chọn nhóm khách hàng, nhà cung cấp"
      codeTitle="Mã nhóm KH, NCC"
      nameTitle="Tên nhóm KH, NCC"
      renderQuickAdd={({ close, pick }) => (
        <PartnerGroupFormModal mode="create" onClose={close} onSaved={(group) => pick(group.code)} />
      )}
    />
  );
}
