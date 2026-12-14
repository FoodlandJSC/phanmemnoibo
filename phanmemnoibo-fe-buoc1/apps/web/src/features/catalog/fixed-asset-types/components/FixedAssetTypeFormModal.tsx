import { useMemo, useRef } from 'react';
import { buildGroupTree, flattenGroupTree, type Account, type FixedAssetType, type TreeNode } from '@foodland/shared';
import { AccountSelect } from '@/features/catalog/accounts';
import { CatalogFormModal, type CatalogFormMode, type GroupFormState } from '@/shared/catalog';
import { Form, Input, LookupSelect, type LookupColumn } from '@/shared/ui';
import { fixedAssetTypeHooks } from '../hooks/fixedAssetTypeHooks';

const parentColumns: LookupColumn<TreeNode<FixedAssetType>>[] = [
  { title: 'Mã loại TSCĐ', width: 130, render: (x) => `${' '.repeat(x.depth)}${x.code}` },
  { title: 'Tên loại TSCĐ', width: 340, render: (x) => x.name },
];

/** [GIẢ ĐỊNH] TK nguyên giá chọn trong nhóm 211, 212, 213; TK khấu hao trong nhóm 214. */
const isAssetAccount = (a: Account) => /^21[123]\d/.test(a.code);
const isDepreciationAccount = (a: Account) => /^214\d/.test(a.code);

type Values = Pick<FixedAssetType, 'code' | 'name' | 'parentId' | 'assetAccount' | 'depreciationAccount'>;
type Props = GroupFormState<FixedAssetType> & { onClose: () => void };

/** "Thêm Loại tài sản cố định" theo ảnh MISA: Mã (*), Tên (*), Thuộc loại, Tài khoản ngầm định. */
export function FixedAssetTypeFormModal({ mode, source, parentId, onClose }: Props) {
  const list = fixedAssetTypeHooks.useList();
  const save = fixedAssetTypeHooks.useSave();
  // "Cất & Thêm" giữ lại loại cha vừa chọn.
  const lastParent = useRef<string | null>();

  /** Bỏ chính loại đang sửa và các loại con của nó. */
  const parents = useMemo(() => {
    const all = list.data ?? [];
    const rest = mode === 'edit' && source ? all.filter((x) => x.id !== source.id) : all;
    return flattenGroupTree(buildGroupTree(rest));
  }, [list.data, mode, source]);

  const initialValues = (current: CatalogFormMode): Values => {
    const from = lastParent.current === undefined ? source : undefined;
    return {
      code: current === 'edit' ? (from?.code ?? '') : '',
      name: from?.name ?? '',
      parentId: lastParent.current !== undefined ? lastParent.current : from ? from.parentId : (parentId ?? null),
      assetAccount: from?.assetAccount ?? '',
      depreciationAccount: from?.depreciationAccount ?? '',
    };
  };

  return (
    <CatalogFormModal<Values>
      noun="Loại tài sản cố định"
      mode={mode}
      initialValues={initialValues}
      onClose={onClose}
      width={560}
      labelWidth={100}
      onSave={async (values, current) => {
        await save.mutateAsync({
          id: current === 'edit' ? source?.id : undefined,
          input: {
            code: values.code.trim(),
            name: values.name.trim(),
            parentId: values.parentId ?? null,
            assetAccount: values.assetAccount ?? '',
            depreciationAccount: values.depreciationAccount ?? '',
            description: source?.description ?? '',
            isActive: current === 'edit' && source ? source.isActive : true,
          },
        });
        lastParent.current = values.parentId ?? null;
      }}
    >
      <Form.Item name="code" label="Mã (*)" rules={[{ required: true, whitespace: true, message: 'Nhập mã' }]}>
        <Input autoFocus />
      </Form.Item>
      <Form.Item name="name" label="Tên (*)" rules={[{ required: true, whitespace: true, message: 'Nhập tên' }]}>
        <Input />
      </Form.Item>
      <Form.Item name="parentId" label="Thuộc loại">
        <LookupSelect rows={parents} columns={parentColumns} getValue={(x) => x.id} getLabel={(x) => x.name} />
      </Form.Item>
      <fieldset className="po-box asset-accounts">
        <legend>Tài khoản ngầm định</legend>
        <div>
          <Form.Item name="assetAccount" label="TK nguyên giá">
            <AccountSelect filter={isAssetAccount} />
          </Form.Item>
          <Form.Item name="depreciationAccount" label="TK khấu hao">
            <AccountSelect filter={isDepreciationAccount} />
          </Form.Item>
        </div>
      </fieldset>
    </CatalogFormModal>
  );
}
