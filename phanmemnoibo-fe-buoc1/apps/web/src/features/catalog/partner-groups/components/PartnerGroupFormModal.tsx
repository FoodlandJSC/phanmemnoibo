import type { ColDef } from 'ag-grid-community';
import type { Partner, PartnerGroup } from '@foodland/shared';
import { GroupFormModal, type GroupFormMode } from '@/shared/catalog';
import { usePartnerGroups, usePartners, useSavePartnerGroup } from '../hooks/usePartnerGroups';

const memberColumns: ColDef<Partner>[] = [
  { field: 'code', headerName: 'Mã KH/NCC', width: 110 },
  { field: 'name', headerName: 'Tên KH/NCC', flex: 1, minWidth: 180 },
  { field: 'address', headerName: 'Địa chỉ', width: 160 },
  { field: 'taxCode', headerName: 'Mã số thuế', width: 120 },
  { field: 'phone', headerName: 'Điện thoại', width: 120 },
];

const belongsTo = (partner: Partner, code: string) => partner.groupCodes.includes(code);
const NO_PARTNERS: Partner[] = [];

interface PartnerGroupFormModalProps {
  mode: GroupFormMode;
  source?: PartnerGroup;
  parentId?: string | null;
  onClose: () => void;
  onSaved?: (group: PartnerGroup) => void;
}

export function PartnerGroupFormModal(props: PartnerGroupFormModalProps) {
  const groups = usePartnerGroups();
  const partners = usePartners();
  const save = useSavePartnerGroup();

  return (
    <GroupFormModal<PartnerGroup, Partner>
      {...props}
      noun="Nhóm khách hàng, nhà cung cấp"
      groups={groups.data ?? []}
      withDescription
      members={{
        title: 'Chọn khách hàng, nhà cung cấp vào nhóm',
        pickerTitle: 'Chọn khách hàng, nhà cung cấp',
        all: partners.data ?? NO_PARTNERS,
        loading: partners.isLoading,
        columns: memberColumns,
        belongsTo,
      }}
      saving={save.isPending}
      onSave={(id, input) => save.mutateAsync({ id, input })}
    />
  );
}
