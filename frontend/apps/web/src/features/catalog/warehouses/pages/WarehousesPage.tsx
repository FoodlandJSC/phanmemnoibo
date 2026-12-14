import type { ColDef } from 'ag-grid-community';
import type { Warehouse } from '@foodland/shared';
import { AccountSelect } from '@/features/catalog/accounts';
import { CatalogFormModal, FlatCatalogPage } from '@/shared/catalog';
import { Form, Input } from '@/shared/ui';
import { warehouseHooks } from '../hooks/useWarehouses';

const NONE: Warehouse[] = [];
const columns: ColDef<Warehouse>[] = [
  { field: 'code', headerName: 'Mã kho', width: 170 },
  { field: 'name', headerName: 'Tên kho', width: 300 },
  { field: 'address', headerName: 'Địa chỉ', flex: 1, minWidth: 320 },
];
const nameOf = (row: Warehouse) => row.name;

type Values = { code: string; name: string; inventoryAccount: string | null; address: string };

/** Kho → Danh sách kho (chuyển từ Danh mục vào module Kho theo yêu cầu 08/12/2026). */
export function WarehousesPage() {
  const list = warehouseHooks.useList();
  const save = warehouseHooks.useSave();
  const { mutateAsync: remove } = warehouseHooks.useRemove();
  const { mutateAsync: setActive } = warehouseHooks.useSetActive();

  return (
    <FlatCatalogPage<Warehouse>
      title="Kho"
      noun="kho"
      exportName="danh-sach-kho"
      rows={list.data ?? NONE}
      loading={list.isFetching}
      columns={columns}
      nameOf={nameOf}
      onReload={() => void list.refetch()}
      onRemove={remove}
      onSetActive={(id, isActive) => setActive({ id, isActive })}
      renderForm={({ mode, source }, close) => (
        <CatalogFormModal<Values>
          noun="Kho"
          mode={mode}
          labelWidth={90}
          onClose={close}
          initialValues={(current) => ({
            code: current === 'edit' ? (source?.code ?? '') : '',
            name: current === 'create' ? '' : (source?.name ?? ''),
            inventoryAccount: current === 'create' ? null : source?.inventoryAccount || null,
            address: current === 'create' ? '' : (source?.address ?? ''),
          })}
          onSave={(values, current) =>
            save.mutateAsync({
              id: current === 'edit' ? source?.id : undefined,
              input: {
                code: values.code.trim(),
                name: values.name.trim(),
                inventoryAccount: values.inventoryAccount ?? '',
                address: values.address?.trim() ?? '',
                isActive: current === 'edit' ? (source?.isActive ?? true) : true,
              },
            })
          }
        >
          <Form.Item name="code" label="Mã (*)" rules={[{ required: true, whitespace: true, message: 'Nhập mã kho' }]}>
            <Input autoFocus />
          </Form.Item>
          <Form.Item name="name" label="Tên (*)" rules={[{ required: true, whitespace: true, message: 'Nhập tên kho' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="inventoryAccount" label="TK kho">
            <AccountSelect />
          </Form.Item>
          <Form.Item name="address" label="Địa chỉ">
            <Input.TextArea rows={3} />
          </Form.Item>
        </CatalogFormModal>
      )}
    />
  );
}
