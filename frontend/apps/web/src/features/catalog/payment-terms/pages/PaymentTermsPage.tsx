import type { ColDef } from 'ag-grid-community';
import type { PaymentTerm } from '@foodland/shared';
import { CatalogFormModal, FlatCatalogPage } from '@/shared/catalog';
import { fmtNumber } from '@/shared/lib/format';
import { Form, Input, InputNumber } from '@/shared/ui';
import { paymentTermHooks } from '../hooks/paymentTermHooks';

const NONE: PaymentTerm[] = [];
const number = { type: 'rightAligned', filter: 'agNumberColumnFilter', valueFormatter: (p: { value?: unknown }) => fmtNumber(p.value as number | null) } as const;
const columns: ColDef<PaymentTerm>[] = [
  { field: 'code', headerName: 'Mã điều khoản', width: 160 },
  { field: 'name', headerName: 'Tên điều khoản', flex: 1, minWidth: 300 },
  { field: 'creditDays', headerName: 'Số ngày được nợ', width: 160, ...number },
  { field: 'discountDays', headerName: 'Thời hạn hưởng CK (ngày)', width: 220, ...number },
  { field: 'discountRate', headerName: 'Tỷ lệ CK (%)', width: 140, ...number },
];
const nameOf = (row: PaymentTerm) => row.name;

type Values = { code: string; name: string; creditDays: number; discountDays: number; discountRate: number };

/** Danh mục Điều khoản thanh toán; các ô chọn trên chứng từ lấy từ đây. */
export function PaymentTermsPage() {
  const list = paymentTermHooks.useList();
  const save = paymentTermHooks.useSave();
  const { mutateAsync: remove } = paymentTermHooks.useRemove();
  const { mutateAsync: setActive } = paymentTermHooks.useSetActive();

  return (
    <FlatCatalogPage<PaymentTerm>
      title="Điều khoản thanh toán"
      noun="điều khoản thanh toán"
      exportName="dieu-khoan-thanh-toan"
      rows={list.data ?? NONE}
      loading={list.isFetching}
      columns={columns}
      nameOf={nameOf}
      onReload={() => void list.refetch()}
      onRemove={remove}
      onSetActive={(id, isActive) => setActive({ id, isActive })}
      renderForm={({ mode, source }, close) => (
        <CatalogFormModal<Values>
          noun="Điều khoản thanh toán"
          mode={mode}
          labelWidth={190}
          onClose={close}
          initialValues={(current) => ({
            code: current === 'edit' ? (source?.code ?? '') : '',
            name: current === 'create' ? '' : (source?.name ?? ''),
            creditDays: current === 'create' ? 0 : (source?.creditDays ?? 0),
            discountDays: current === 'create' ? 0 : (source?.discountDays ?? 0),
            discountRate: current === 'create' ? 0 : (source?.discountRate ?? 0),
          })}
          onSave={(values, current) =>
            save.mutateAsync({
              id: current === 'edit' ? source?.id : undefined,
              input: {
                code: values.code.trim(),
                name: values.name.trim(),
                creditDays: Number(values.creditDays) || 0,
                discountDays: Number(values.discountDays) || 0,
                discountRate: Number(values.discountRate) || 0,
                isActive: current === 'edit' ? (source?.isActive ?? true) : true,
              },
            })
          }
        >
          <Form.Item name="code" label="Mã (*)" rules={[{ required: true, whitespace: true, message: 'Nhập mã' }]}>
            <Input autoFocus />
          </Form.Item>
          <Form.Item name="name" label="Tên (*)" rules={[{ required: true, whitespace: true, message: 'Nhập tên' }]}>
            <Input />
          </Form.Item>
          <Form.Item label="Số ngày được nợ">
            <Form.Item name="creditDays" noStyle>
              <InputNumber min={0} precision={0} />
            </Form.Item>
            <span className="unit-after">ngày</span>
          </Form.Item>
          <Form.Item label="Thời hạn hưởng chiết khấu">
            <Form.Item name="discountDays" noStyle>
              <InputNumber min={0} precision={0} />
            </Form.Item>
            <span className="unit-after">ngày</span>
          </Form.Item>
          <Form.Item label="Tỷ lệ chiết khấu">
            <Form.Item name="discountRate" noStyle>
              <InputNumber min={0} max={100} />
            </Form.Item>
            <span className="unit-after">%</span>
          </Form.Item>
        </CatalogFormModal>
      )}
    />
  );
}
