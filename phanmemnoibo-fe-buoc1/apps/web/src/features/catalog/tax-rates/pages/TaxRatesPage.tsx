import { useCallback } from 'react';
import type { ColDef } from 'ag-grid-community';
import type { TaxKind, TaxRate } from '@foodland/shared';
import { CatalogFormModal, TreeCatalogPage, type GroupFormState } from '@/shared/catalog';
import { fmtNumber } from '@/shared/lib/format';
import { Form, Input, InputNumber, LookupSelect, type LookupColumn } from '@/shared/ui';
import { resourceTaxHooks, specialTaxHooks } from '../hooks/taxRateHooks';

const NONE: TaxRate[] = [];
const number = { type: 'rightAligned', valueFormatter: (p: { value?: unknown }) => fmtNumber(p.value as number | null) } as const;
const unitColumn: ColDef = { field: 'unit', headerName: 'Đơn vị tính', width: 130 };
const rateColumn: ColDef = { field: 'rate', headerName: 'Thuế suất (%)', width: 140, ...number };
const specialColumns: ColDef[] = [unitColumn, rateColumn];
const resourceColumns: ColDef[] = [
  unitColumn,
  rateColumn,
  { field: 'provincePrice', headerName: 'Giá tính thuế TN của tỉnh', width: 210, ...number },
  { field: 'ministryPrice', headerName: 'Giá tính thuế TN của BTC', width: 210, ...number },
];
const parentColumns: LookupColumn<TaxRate>[] = [
  { title: 'Mã', width: 120, render: (x) => x.code },
  { title: 'Tên', width: 340, render: (x) => x.name },
];

type Values = { code: string; name: string; parentId: string | null; unit: string; rate: number; provincePrice: number; ministryPrice: number };

const TEXT = {
  special: { title: 'Biểu thuế tiêu thụ đặc biệt', nameHeader: 'Tên nhóm HHDV chịu thuế TTĐB', exportName: 'bieu-thue-tieu-thu-dac-biet', hooks: specialTaxHooks },
  resource: { title: 'Biểu thuế tài nguyên', nameHeader: 'Tên tài nguyên', exportName: 'bieu-thue-tai-nguyen', hooks: resourceTaxHooks },
};

function TaxRateForm({ kind, mode, source, parentId, all, onClose }: GroupFormState<TaxRate> & { kind: TaxKind; all: TaxRate[]; onClose: () => void }) {
  const save = TEXT[kind].hooks.useSave();
  return (
    <CatalogFormModal<Values>
      noun={`dòng ${TEXT[kind].title.toLowerCase()}`}
      mode={mode}
      width={600}
      labelWidth={170}
      onClose={onClose}
      initialValues={(current) => ({
        code: current === 'edit' ? (source?.code ?? '') : '',
        name: current === 'create' ? '' : (source?.name ?? ''),
        parentId: (source ? source.parentId : parentId) ?? null,
        unit: source?.unit ?? '',
        rate: source?.rate ?? 0,
        provincePrice: source?.provincePrice ?? 0,
        ministryPrice: source?.ministryPrice ?? 0,
      })}
      onSave={(values, current) =>
        save.mutateAsync({
          id: current === 'edit' ? source?.id : undefined,
          input: {
            code: values.code.trim(),
            name: values.name.trim(),
            parentId: values.parentId ?? null,
            unit: values.unit?.trim() ?? '',
            rate: Number(values.rate) || 0,
            provincePrice: Number(values.provincePrice) || 0,
            ministryPrice: Number(values.ministryPrice) || 0,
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
      <Form.Item name="parentId" label="Thuộc">
        <LookupSelect rows={all.filter((x) => mode !== 'edit' || x.id !== source?.id)} columns={parentColumns} getValue={(x) => x.id} getLabel={(x) => x.name} />
      </Form.Item>
      <Form.Item name="unit" label="Đơn vị tính">
        <Input />
      </Form.Item>
      <Form.Item name="rate" label="Thuế suất (%)">
        <InputNumber min={0} />
      </Form.Item>
      {kind === 'resource' && (
        <>
          <Form.Item name="provincePrice" label="Giá tính thuế của tỉnh">
            <InputNumber min={0} style={{ width: 200 }} />
          </Form.Item>
          <Form.Item name="ministryPrice" label="Giá tính thuế của BTC">
            <InputNumber min={0} style={{ width: 200 }} />
          </Form.Item>
        </>
      )}
    </CatalogFormModal>
  );
}

/** Biểu thuế TTĐB và tài nguyên. MISA chỉ cho Sửa; thêm Thêm, Xóa để người dùng tự nhập phần còn thiếu `[GIẢ ĐỊNH]`. */
function TaxRatesPage({ kind }: { kind: TaxKind }) {
  const { title, nameHeader, exportName, hooks } = TEXT[kind];
  const list = hooks.useList();
  const { mutateAsync: remove } = hooks.useRemove();
  const { mutateAsync: setActive } = hooks.useSetActive();
  const onSetActive = useCallback((id: string, isActive: boolean) => setActive({ id, isActive }), [setActive]);
  const all = list.data ?? NONE;

  return (
    <TreeCatalogPage<TaxRate>
      title={title}
      noun="dòng biểu thuế"
      codeHeader="Mã"
      nameHeader={nameHeader}
      extraColumns={kind === 'special' ? specialColumns : resourceColumns}
      exportName={exportName}
      groups={all}
      loading={list.isFetching}
      onReload={() => void list.refetch()}
      onRemove={remove}
      onSetActive={onSetActive}
      renderForm={(state, close) => <TaxRateForm {...state} kind={kind} all={all} onClose={close} />}
    />
  );
}

export const SpecialTaxPage = () => <TaxRatesPage key="special" kind="special" />;
export const ResourceTaxPage = () => <TaxRatesPage key="resource" kind="resource" />;
