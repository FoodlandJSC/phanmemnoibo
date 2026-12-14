import { useCallback } from 'react';
import type { ColDef } from 'ag-grid-community';
import type { Department } from '@foodland/shared';
import { TreeCatalogPage } from '@/shared/catalog';
import { DepartmentFormModal } from '../components/DepartmentFormModal';
import { useDeleteDepartment, useDepartments, useSetDepartmentActive } from '../hooks/useDepartments';

/** [GIẢ ĐỊNH] Chưa có ảnh màn danh sách của MISA. */
const extraColumns: ColDef[] = [{ field: 'level', headerName: 'Cấp tổ chức', flex: 1, minWidth: 200 }];
const NO_DEPARTMENTS: Department[] = [];

/** Danh mục Cơ cấu tổ chức: cây nhiều cấp, người dùng tự thêm đơn vị. */
export function DepartmentsPage() {
  const list = useDepartments();
  const { mutateAsync: remove } = useDeleteDepartment();
  const { mutateAsync: setActive } = useSetDepartmentActive();
  const onSetActive = useCallback((id: string, isActive: boolean) => setActive({ id, isActive }), [setActive]);

  return (
    <TreeCatalogPage<Department>
      title="Cơ cấu tổ chức"
      noun="đơn vị"
      codeHeader="Mã đơn vị"
      nameHeader="Tên đơn vị"
      extraColumns={extraColumns}
      exportName="co-cau-to-chuc"
      groups={list.data ?? NO_DEPARTMENTS}
      loading={list.isFetching}
      onReload={() => void list.refetch()}
      onRemove={remove}
      onSetActive={onSetActive}
      renderForm={(state, close) => <DepartmentFormModal {...state} onClose={close} />}
    />
  );
}
