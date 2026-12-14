import { useCallback } from 'react';
import type { ColDef } from 'ag-grid-community';
import type { PartnerGroup } from '@foodland/shared';
import { TreeCatalogPage } from '@/shared/catalog';
import { PartnerGroupFormModal } from '../components/PartnerGroupFormModal';
import { useDeletePartnerGroup, usePartnerGroups, useSetPartnerGroupActive } from '../hooks/usePartnerGroups';

const extraColumns: ColDef[] = [{ field: 'description', headerName: 'Diễn giải', flex: 1, minWidth: 220 }];
const NO_GROUPS: PartnerGroup[] = [];

/** Danh mục Nhóm khách hàng, nhà cung cấp. */
export function PartnerGroupsPage() {
  const list = usePartnerGroups();
  const { mutateAsync: remove } = useDeletePartnerGroup();
  const { mutateAsync: setActive } = useSetPartnerGroupActive();
  const onSetActive = useCallback((id: string, isActive: boolean) => setActive({ id, isActive }), [setActive]);

  return (
    <TreeCatalogPage<PartnerGroup>
      title="Nhóm khách hàng, nhà cung cấp"
      codeHeader="Mã nhóm KH, NCC"
      nameHeader="Tên nhóm KH, NCC"
      extraColumns={extraColumns}
      exportName="nhom-khach-hang-nha-cung-cap"
      groups={list.data ?? NO_GROUPS}
      loading={list.isFetching}
      onReload={() => void list.refetch()}
      onRemove={remove}
      onSetActive={onSetActive}
      renderForm={(state, close) => <PartnerGroupFormModal {...state} onClose={close} />}
    />
  );
}
