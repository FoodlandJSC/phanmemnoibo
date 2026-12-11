import { useCallback } from 'react';
import type { ColDef } from 'ag-grid-community';
import type { ExpenseItem } from '@foodland/shared';
import { TreeCatalogPage } from '@/shared/catalog';
import { ExpenseItemFormModal } from '../components/ExpenseItemFormModal';
import { useDeleteExpenseItem, useExpenseItems, useSetExpenseItemActive } from '../hooks/useExpenseItems';

const NO_ITEMS: ExpenseItem[] = [];
const extraColumns: ColDef[] = [{ field: 'description', headerName: 'Diễn giải', flex: 1, minWidth: 260 }];

/** Danh mục Khoản mục chi phí, cây nhiều cấp. */
export function ExpenseItemsPage() {
  const list = useExpenseItems();
  const { mutateAsync: remove } = useDeleteExpenseItem();
  const { mutateAsync: setActive } = useSetExpenseItemActive();
  const onSetActive = useCallback((id: string, isActive: boolean) => setActive({ id, isActive }), [setActive]);

  return (
    <TreeCatalogPage<ExpenseItem>
      title="Khoản mục chi phí"
      noun="khoản mục"
      codeHeader="Mã khoản mục chi phí"
      nameHeader="Tên khoản mục chi phí"
      extraColumns={extraColumns}
      exportName="khoan-muc-chi-phi"
      groups={list.data ?? NO_ITEMS}
      loading={list.isFetching}
      onReload={() => void list.refetch()}
      onRemove={remove}
      onSetActive={onSetActive}
      renderForm={(state, close) => <ExpenseItemFormModal {...state} onClose={close} />}
    />
  );
}
