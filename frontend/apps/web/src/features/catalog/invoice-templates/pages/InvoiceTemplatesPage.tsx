import type { ColDef } from 'ag-grid-community';
import type { InvoiceTemplate } from '@foodland/shared';
import { CatalogFormModal, FlatCatalogPage } from '@/shared/catalog';
import { Form, Input } from '@/shared/ui';
import { invoiceTemplateHooks } from '../hooks/invoiceTemplateHooks';

const NONE: InvoiceTemplate[] = [];
const columns: ColDef<InvoiceTemplate>[] = [
  { field: 'code', headerName: 'Mẫu số hóa đơn', width: 260 },
  { field: 'name', headerName: 'Tên mẫu số', flex: 1, minWidth: 360 },
];
const nameOf = (row: InvoiceTemplate) => row.code;

type Values = { code: string; name: string };

/** Danh mục Mẫu số hóa đơn. */
export function InvoiceTemplatesPage() {
  const list = invoiceTemplateHooks.useList();
  const save = invoiceTemplateHooks.useSave();
  const { mutateAsync: remove } = invoiceTemplateHooks.useRemove();
  const { mutateAsync: setActive } = invoiceTemplateHooks.useSetActive();

  return (
    <FlatCatalogPage<InvoiceTemplate>
      title="Mẫu số hóa đơn"
      noun="mẫu số hóa đơn"
      exportName="mau-so-hoa-don"
      rows={list.data ?? NONE}
      loading={list.isFetching}
      columns={columns}
      nameOf={nameOf}
      onReload={() => void list.refetch()}
      onRemove={remove}
      onSetActive={(id, isActive) => setActive({ id, isActive })}
      renderForm={({ mode, source }, close) => (
        <CatalogFormModal<Values>
          noun="Mẫu số hóa đơn"
          mode={mode}
          onClose={close}
          initialValues={(current) => ({ code: current === 'edit' ? (source?.code ?? '') : '', name: current === 'create' ? '' : (source?.name ?? '') })}
          onSave={(values, current) =>
            save.mutateAsync({
              id: current === 'edit' ? source?.id : undefined,
              input: { code: values.code.trim(), name: values.name.trim(), isActive: current === 'edit' ? (source?.isActive ?? true) : true },
            })
          }
        >
          <Form.Item name="code" label="Mẫu số HĐ (*)" rules={[{ required: true, whitespace: true, message: 'Nhập mẫu số' }]}>
            <Input autoFocus />
          </Form.Item>
          <Form.Item name="name" label="Tên mẫu số HĐ (*)" rules={[{ required: true, whitespace: true, message: 'Nhập tên mẫu số' }]}>
            <Input />
          </Form.Item>
        </CatalogFormModal>
      )}
    />
  );
}
