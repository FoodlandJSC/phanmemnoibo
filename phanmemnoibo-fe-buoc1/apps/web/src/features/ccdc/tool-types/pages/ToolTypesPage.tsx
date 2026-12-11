import { useCallback } from 'react';
import type { ColDef } from 'ag-grid-community';
import type { ToolType } from '@foodland/shared';
import { TreeCatalogPage } from '@/shared/catalog';
import { ToolTypeFormModal } from '../components/ToolTypeFormModal';
import { useDeleteToolType, useSetToolTypeActive, useToolTypes } from '../hooks/useToolTypes';

const NO_TYPES: ToolType[] = [];
const extraColumns: ColDef[] = [{ field: 'description', headerName: 'Diễn giải', flex: 1, minWidth: 260 }];

/** Công cụ dụng cụ → Loại công cụ dụng cụ (chuyển từ Danh mục vào module theo yêu cầu 08/12/2026). */
export function ToolTypesPage() {
  const list = useToolTypes();
  const { mutateAsync: remove } = useDeleteToolType();
  const { mutateAsync: setActive } = useSetToolTypeActive();
  const onSetActive = useCallback((id: string, isActive: boolean) => setActive({ id, isActive }), [setActive]);

  return (
    <TreeCatalogPage<ToolType>
      title="Loại công cụ dụng cụ"
      noun="loại công cụ dụng cụ"
      codeHeader="Mã loại CCDC"
      nameHeader="Tên loại CCDC"
      extraColumns={extraColumns}
      exportName="loai-cong-cu-dung-cu"
      groups={list.data ?? NO_TYPES}
      loading={list.isFetching}
      onReload={() => void list.refetch()}
      onRemove={remove}
      onSetActive={onSetActive}
      renderForm={(state, close) => <ToolTypeFormModal {...state} onClose={close} />}
    />
  );
}
