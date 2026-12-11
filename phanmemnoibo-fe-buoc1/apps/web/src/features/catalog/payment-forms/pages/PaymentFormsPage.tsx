import type { ColDef } from 'ag-grid-community';
import type { PaymentForm } from '@foodland/shared';
import { CatalogFormModal, FlatCatalogPage } from '@/shared/catalog';
import { Form, Input } from '@/shared/ui';
import { paymentFormHooks } from '../hooks/paymentFormHooks';

const NONE: PaymentForm[] = [];
const columns: ColDef<PaymentForm>[] = [
  { field: 'name', headerName: 'Tên', width: 280 },
  { field: 'description', headerName: 'Mô tả', flex: 1, minWidth: 360 },
];
const nameOf = (row: PaymentForm) => row.name;

type Values = { name: string; description: string };

/** Danh mục Hình thức thanh toán (trang MISA ghi "Phương thức thanh toán", hộp thêm ghi "Hình thức thanh toán"). */
export function PaymentFormsPage() {
  const list = paymentFormHooks.useList();
  const save = paymentFormHooks.useSave();
  const { mutateAsync: remove } = paymentFormHooks.useRemove();

  return (
    <FlatCatalogPage<PaymentForm>
      title="Phương thức thanh toán"
      noun="hình thức thanh toán"
      exportName="phuong-thuc-thanh-toan"
      rows={list.data ?? NONE}
      loading={list.isFetching}
      columns={columns}
      nameOf={nameOf}
      onReload={() => void list.refetch()}
      onRemove={remove}
      renderForm={({ mode, source }, close) => (
        <CatalogFormModal<Values>
          noun="Hình thức thanh toán"
          mode={mode}
          labelWidth={70}
          onClose={close}
          initialValues={(current) => ({ name: current === 'edit' ? (source?.name ?? '') : '', description: current === 'create' ? '' : (source?.description ?? '') })}
          onSave={(values, current) =>
            save.mutateAsync({ id: current === 'edit' ? source?.id : undefined, input: { name: values.name.trim(), description: values.description?.trim() ?? '' } })
          }
        >
          <Form.Item name="name" label="Tên (*)" rules={[{ required: true, whitespace: true, message: 'Nhập tên' }]}>
            <Input autoFocus />
          </Form.Item>
          <Form.Item name="description" label="Mô tả">
            <Input.TextArea rows={5} />
          </Form.Item>
        </CatalogFormModal>
      )}
    />
  );
}
