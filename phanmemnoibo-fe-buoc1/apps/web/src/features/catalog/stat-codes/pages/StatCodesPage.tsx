import { useCallback } from 'react';
import type { ColDef } from 'ag-grid-community';
import type { StatCode } from '@foodland/shared';
import { CatalogFormModal, TreeCatalogPage, type GroupFormState } from '@/shared/catalog';
import { Form, Input, LookupSelect, type LookupColumn } from '@/shared/ui';
import { statCodeHooks } from '../hooks/statCodeHooks';

const NONE: StatCode[] = [];
const extraColumns: ColDef[] = [{ field: 'description', headerName: 'Diễn giải', flex: 1, minWidth: 260 }];
const parentColumns: LookupColumn<StatCode>[] = [
  { title: 'Mã thống kê', width: 160, render: (x) => x.code },
  { title: 'Tên thống kê', width: 260, render: (x) => x.name },
];

type Values = { code: string; name: string; parentId: string | null; description: string };

function StatCodeForm({ mode, source, parentId, all, onClose }: GroupFormState<StatCode> & { all: StatCode[]; onClose: () => void }) {
  const save = statCodeHooks.useSave();
  return (
    <CatalogFormModal<Values>
      noun="Mã thống kê"
      mode={mode}
      labelWidth={90}
      onClose={onClose}
      initialValues={(current) => ({
        code: current === 'edit' ? (source?.code ?? '') : '',
        name: current === 'create' ? '' : (source?.name ?? ''),
        parentId: (source ? source.parentId : parentId) ?? null,
        description: current === 'create' ? '' : (source?.description ?? ''),
      })}
      onSave={(values, current) =>
        save.mutateAsync({
          id: current === 'edit' ? source?.id : undefined,
          input: {
            code: values.code.trim(),
            name: values.name.trim(),
            parentId: values.parentId ?? null,
            description: values.description?.trim() ?? '',
            isActive: current === 'edit' ? (source?.isActive ?? true) : true,
          },
        })
      }
    >
      <Form.Item name="code" label="Mã (*)" rules={[{ required: true, whitespace: true, message: '<Mã> không được bỏ trống.' }]}>
        <Input autoFocus />
      </Form.Item>
      <Form.Item name="name" label="Tên (*)" rules={[{ required: true, whitespace: true, message: 'Nhập tên' }]}>
        <Input />
      </Form.Item>
      <Form.Item name="parentId" label="Thuộc">
        <LookupSelect rows={all.filter((x) => mode !== 'edit' || x.id !== source?.id)} columns={parentColumns} getValue={(x) => x.id} getLabel={(x) => x.name} />
      </Form.Item>
      <Form.Item name="description" label="Diễn giải">
        <Input.TextArea rows={3} />
      </Form.Item>
    </CatalogFormModal>
  );
}

/** Danh mục Mã thống kê. */
export function StatCodesPage() {
  const list = statCodeHooks.useList();
  const { mutateAsync: remove } = statCodeHooks.useRemove();
  const { mutateAsync: setActive } = statCodeHooks.useSetActive();
  const onSetActive = useCallback((id: string, isActive: boolean) => setActive({ id, isActive }), [setActive]);
  const all = list.data ?? NONE;

  return (
    <TreeCatalogPage<StatCode>
      title="Mã thống kê"
      noun="mã thống kê"
      codeHeader="Mã thống kê"
      nameHeader="Tên thống kê"
      extraColumns={extraColumns}
      exportName="ma-thong-ke"
      groups={all}
      loading={list.isFetching}
      onReload={() => void list.refetch()}
      onRemove={remove}
      onSetActive={onSetActive}
      renderForm={(state, close) => <StatCodeForm {...state} all={all} onClose={close} />}
    />
  );
}
