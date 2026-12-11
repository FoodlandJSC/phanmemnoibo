import { buildGroupTree } from '@foodland/shared';
import { TreePickerField } from '@/shared/ui';
import { usePartnerGroups } from '../hooks/usePartnerGroups';
import { PartnerGroupFormModal } from './PartnerGroupFormModal';

interface PartnerGroupFieldProps {
  value?: string[];
  onChange?: (codes: string[]) => void;
}

/** Ô "Nhóm KH, NCC" trên form đối tượng, nhân viên. */
export function PartnerGroupField(props: PartnerGroupFieldProps) {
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
