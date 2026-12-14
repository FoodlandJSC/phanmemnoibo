import { useMemo, useState } from 'react';
import { CloseCircleOutlined, FileAddOutlined, SaveOutlined } from '@ant-design/icons';
import { buildGroupTree, flattenGroupTree, type ToolType } from '@foodland/shared';
import type { GroupFormState } from '@/shared/catalog';
import { Button, Form, Input, LookupSelect, Modal, useAppApi, type LookupColumn, SaveButton } from '@/shared/ui';
import { useSaveToolType, useToolTypes } from '../hooks/useToolTypes';

const parentColumns: LookupColumn<ToolType>[] = [
  { title: 'Mã loại CCDC', width: 140, render: (t) => t.code },
  { title: 'Tên loại CCDC', width: 260, render: (t) => t.name },
];

type FormValues = { code: string; name: string; parentId: string | null; description: string };

type Props = GroupFormState<ToolType> & { onClose: () => void; onSaved?: (type: ToolType) => void };

/** "Thêm Loại công cụ dụng cụ" theo ảnh MISA: Mã (*), Tên (*), Thuộc, Diễn giải. */
export function ToolTypeFormModal(props: Props) {
  // "Cất & Thêm" dựng lại form trống bằng cách đổi key; giữ ô "Thuộc" vừa chọn.
  const [round, setRound] = useState(0);
  const [lastParentId, setLastParentId] = useState<string | null>(null);
  const first = round === 0;
  const mode = first ? props.mode : 'create';
  return (
    <Modal open title={mode === 'edit' ? 'Sửa Loại công cụ dụng cụ' : 'Thêm Loại công cụ dụng cụ'} width={520} footer={null} maskClosable={false} onCancel={props.onClose}>
      <ToolTypeForm
        {...props}
        key={round}
        mode={mode}
        source={first ? props.source : undefined}
        parentId={first ? props.parentId : lastParentId}
        onSaveAndNew={(parentId) => {
          setLastParentId(parentId);
          setRound((n) => n + 1);
        }}
      />
    </Modal>
  );
}

function ToolTypeForm({ mode, source, parentId, onClose, onSaved, onSaveAndNew }: Props & { onSaveAndNew: (parentId: string | null) => void }) {
  const { message } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const types = useToolTypes();
  const save = useSaveToolType();

  // "Thuộc": bỏ chính loại đang sửa và các loại con cháu.
  const parents = useMemo(() => {
    const all = types.data ?? [];
    if (mode !== 'edit' || !source) return all;
    const blocked = new Set([source.id, ...flattenGroupTree(buildGroupTree(all, source.id)).map((t) => t.id)]);
    return all.filter((t) => !blocked.has(t.id));
  }, [types.data, mode, source]);

  const submit = async (andNew: boolean) => {
    let values: FormValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    try {
      const saved = await save.mutateAsync({
        id: mode === 'edit' ? source?.id : undefined,
        input: {
          code: values.code.trim(),
          name: values.name.trim(),
          parentId: values.parentId ?? null,
          description: values.description?.trim() ?? '',
          isActive: mode === 'edit' && source ? source.isActive : true,
        },
      });
      message.success('Đã lưu loại công cụ dụng cụ.');
      onSaved?.(saved);
      if (andNew) onSaveAndNew(values.parentId ?? null);
      else onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được.');
    }
  };

  return (
    <Form<FormValues>
      form={form}
      size="small"
      labelAlign="left"
      colon={false}
      labelCol={{ flex: '90px' }}
      wrapperCol={{ flex: 1 }}
      className="doc-form"
      initialValues={{
        code: mode === 'edit' ? source?.code : '',
        name: source?.name ?? '',
        parentId: (source ? source.parentId : parentId) ?? null,
        description: source?.description ?? '',
      }}
    >
      <Form.Item name="code" label="Mã (*)" rules={[{ required: true, whitespace: true, message: 'Nhập mã' }]}>
        <Input autoFocus />
      </Form.Item>
      <Form.Item name="name" label="Tên (*)" rules={[{ required: true, whitespace: true, message: 'Nhập tên' }]}>
        <Input />
      </Form.Item>
      <Form.Item name="parentId" label="Thuộc">
        <LookupSelect rows={parents} columns={parentColumns} getValue={(t) => t.id} getLabel={(t) => t.name} />
      </Form.Item>
      <Form.Item name="description" label="Diễn giải">
        <Input.TextArea rows={3} />
      </Form.Item>
      <div className="form-footer">
        <SaveButton type="primary" icon={<SaveOutlined />} loading={save.isPending} onClick={() => void submit(false)}>
          Cất
        </SaveButton>
        {mode !== 'edit' && (
          <SaveButton icon={<FileAddOutlined />} loading={save.isPending} onClick={() => void submit(true)}>
            Cất & Thêm
          </SaveButton>
        )}
        <Button icon={<CloseCircleOutlined />} onClick={onClose}>
          Hủy bỏ
        </Button>
      </div>
    </Form>
  );
}
