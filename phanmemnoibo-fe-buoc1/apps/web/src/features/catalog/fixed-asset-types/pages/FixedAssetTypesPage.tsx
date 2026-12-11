import { useCallback } from 'react';
import type { ColDef } from 'ag-grid-community';
import type { FixedAssetType } from '@foodland/shared';
import { TreeCatalogPage } from '@/shared/catalog';
import { FixedAssetTypeFormModal } from '../components/FixedAssetTypeFormModal';
import { fixedAssetTypeHooks } from '../hooks/fixedAssetTypeHooks';

const NONE: FixedAssetType[] = [];
const extraColumns: ColDef[] = [
  { field: 'assetAccount', headerName: 'TK nguyên giá', width: 160 },
  { field: 'depreciationAccount', headerName: 'TK khấu hao', width: 160 },
];

/** Danh mục Loại tài sản cố định, cây hai cấp trở lên. */
export function FixedAssetTypesPage() {
  const list = fixedAssetTypeHooks.useList();
  const { mutateAsync: remove } = fixedAssetTypeHooks.useRemove();
  const { mutateAsync: setActive } = fixedAssetTypeHooks.useSetActive();
  const onSetActive = useCallback((id: string, isActive: boolean) => setActive({ id, isActive }), [setActive]);

  return (
    <TreeCatalogPage<FixedAssetType>
      title="Loại tài sản cố định"
      noun="loại tài sản cố định"
      codeHeader="Mã loại TSCĐ"
      nameHeader="Tên loại TSCĐ"
      extraColumns={extraColumns}
      exportName="loai-tai-san-co-dinh"
      groups={list.data ?? NONE}
      loading={list.isFetching}
      onReload={() => void list.refetch()}
      onRemove={remove}
      onSetActive={onSetActive}
      renderForm={(state, close) => <FixedAssetTypeFormModal {...state} onClose={close} />}
    />
  );
}
