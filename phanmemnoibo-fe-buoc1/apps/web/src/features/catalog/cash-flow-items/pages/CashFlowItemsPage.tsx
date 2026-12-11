import { useCallback, useMemo } from 'react';
import type { ColDef, ICellRendererParams } from 'ag-grid-community';
import { CASH_FLOW_KIND_LABEL, type CashFlowItem, type CashFlowKind } from '@foodland/shared';
import { CatalogFormModal, TreeCatalogPage, type GroupFormState } from '@/shared/catalog';
import { Checkbox, Form, Input, LookupSelect, Select, useAppApi, type LookupColumn } from '@/shared/ui';
import { cashFlowItemHooks } from '../hooks/cashFlowItemHooks';

const NONE: CashFlowItem[] = [];
const kindColumn: ColDef = { field: 'kind', headerName: 'Loại', width: 130, valueFormatter: (p) => CASH_FLOW_KIND_LABEL[p.value as CashFlowKind] ?? '' };

type RecurringCellProps = ICellRendererParams<CashFlowItem> & { onToggle: (id: string) => void };

/** Ô "Phát sinh định kỳ" tích được ngay trên danh sách. */
function RecurringCell({ data, node, onToggle }: RecurringCellProps) {
  if (!data || node.rowPinned) return null;
  return <Checkbox aria-label="Phát sinh định kỳ" checked={data.recurring} onChange={() => onToggle(data.id)} />;
}
const parentColumns: LookupColumn<CashFlowItem>[] = [
  { title: 'Mã mục thu/chi', width: 150, render: (x) => x.code },
  { title: 'Tên mục thu/chi', width: 280, render: (x) => x.name },
];

type Values = { kind: CashFlowKind; code: string; name: string; parentId: string | null; description: string; recurring: boolean };

/** Ô "Thuộc" chỉ liệt kê mục cùng loại (thu hoặc chi) đang chọn. */
function ParentSelect({ all, exceptId, value, onChange }: { all: CashFlowItem[]; exceptId?: string; value?: string | null; onChange?: (value: string | null) => void }) {
  const form = Form.useFormInstance<Values>();
  const kind = Form.useWatch('kind', form);
  return <LookupSelect rows={all.filter((x) => x.kind === kind && x.id !== exceptId)} columns={parentColumns} getValue={(x) => x.id} getLabel={(x) => x.name} value={value} onChange={onChange} />;
}

function CashFlowItemForm({ mode, source, parentId, all, onClose }: GroupFormState<CashFlowItem> & { all: CashFlowItem[]; onClose: () => void }) {
  const save = cashFlowItemHooks.useSave();
  return (
    <CatalogFormModal<Values>
      noun="Mục thu/chi"
      mode={mode}
      labelWidth={90}
      onClose={onClose}
      initialValues={(current) => ({
        kind: source?.kind ?? all.find((x) => x.id === parentId)?.kind ?? 'receipt',
        code: current === 'edit' ? (source?.code ?? '') : '',
        name: current === 'create' ? '' : (source?.name ?? ''),
        parentId: (source ? source.parentId : parentId) ?? null,
        description: current === 'create' ? '' : (source?.description ?? ''),
        recurring: current === 'create' ? false : (source?.recurring ?? false),
      })}
      onSave={(values, current) =>
        save.mutateAsync({
          id: current === 'edit' ? source?.id : undefined,
          input: {
            kind: values.kind,
            code: values.code.trim(),
            name: values.name.trim(),
            parentId: values.parentId ?? null,
            description: values.description?.trim() ?? '',
            recurring: values.recurring,
            isActive: current === 'edit' ? (source?.isActive ?? true) : true,
          },
        })
      }
    >
      <Form.Item name="kind" label="Loại (*)">
        <Select options={(Object.keys(CASH_FLOW_KIND_LABEL) as CashFlowKind[]).map((k) => ({ value: k, label: CASH_FLOW_KIND_LABEL[k] }))} />
      </Form.Item>
      <Form.Item name="code" label="Mã (*)" rules={[{ required: true, whitespace: true, message: 'Nhập mã' }]}>
        <Input autoFocus />
      </Form.Item>
      <Form.Item name="name" label="Tên (*)" rules={[{ required: true, whitespace: true, message: 'Nhập tên' }]}>
        <Input />
      </Form.Item>
      <Form.Item name="parentId" label="Thuộc">
        <ParentSelect all={all} exceptId={mode === 'edit' ? source?.id : undefined} />
      </Form.Item>
      <Form.Item name="description" label="Diễn giải">
        <Input.TextArea rows={3} />
      </Form.Item>
      <Form.Item name="recurring" valuePropName="checked" label=" ">
        <Checkbox>Là khoản phát sinh định kỳ hàng tháng</Checkbox>
      </Form.Item>
    </CatalogFormModal>
  );
}

/** Danh mục Mục thu/chi; ô "Mục thu/chi" trên dòng phiếu thu, chi lấy từ đây. */
export function CashFlowItemsPage() {
  const list = cashFlowItemHooks.useList();
  const { mutateAsync: remove } = cashFlowItemHooks.useRemove();
  const { mutateAsync: setActive } = cashFlowItemHooks.useSetActive();
  const onSetActive = useCallback((id: string, isActive: boolean) => setActive({ id, isActive }), [setActive]);
  const all = list.data ?? NONE;
  const { message } = useAppApi();
  const { mutateAsync: save } = cashFlowItemHooks.useSave();

  const toggleRecurring = useCallback(
    async (id: string) => {
      const found = all.find((x) => x.id === id);
      if (!found) return;
      const { id: itemId, ...input } = found;
      try {
        await save({ id: itemId, input: { ...input, recurring: !input.recurring } });
      } catch (error) {
        message.error(error instanceof Error ? error.message : 'Không lưu được.');
      }
    },
    [all, save, message],
  );
  const extraColumns = useMemo<ColDef[]>(
    () => [
      kindColumn,
      {
        colId: 'recurring',
        headerName: 'Phát sinh định kỳ',
        width: 170,
        // Giá trị chữ dùng cho lọc, sắp xếp và xuất file.
        valueGetter: (p) => (p.node?.rowPinned || !p.data ? '' : (p.data as CashFlowItem).recurring ? 'Có' : 'Không'),
        cellRenderer: RecurringCell,
        cellRendererParams: { onToggle: (id: string) => void toggleRecurring(id) },
        cellStyle: { textAlign: 'center' },
        headerClass: 'header-center',
      },
    ],
    [toggleRecurring],
  );

  return (
    <TreeCatalogPage<CashFlowItem>
      title="Mục thu/ chi"
      noun="mục thu/chi"
      codeHeader="Mã mục thu/chi"
      nameHeader="Tên mục thu/chi"
      extraColumns={extraColumns}
      exportName="muc-thu-chi"
      groups={all}
      loading={list.isFetching}
      onReload={() => void list.refetch()}
      onRemove={remove}
      onSetActive={onSetActive}
      renderForm={(state, close) => <CashFlowItemForm {...state} all={all} onClose={close} />}
    />
  );
}
