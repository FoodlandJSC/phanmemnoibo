import { useMemo, useState } from 'react';
import { CloseCircleOutlined, FileAddOutlined, SaveOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import { buildGroupTree, flattenGroupTree } from '@foodland/shared';
import { Button, Col, Form, Input, Modal, Row, Select, useAppApi, SaveButton } from '@/shared/ui';
import { MemberGrid } from './MemberGrid';
import type { GroupFormMode, GroupRecord, GroupSaveValues } from './types';

type FormValues = { code: string; name: string; description?: string; parentId?: string | null };

export interface GroupFormModalProps<G extends GroupRecord, M extends { id: string }> {
  /** Ví dụ "Nhóm khách hàng, nhà cung cấp". */
  noun: string;
  mode: GroupFormMode;
  /** Nhóm đang sửa hoặc được nhân bản. */
  source?: G;
  /** Giá trị sẵn của ô "Thuộc" khi thêm mới. */
  parentId?: string | null;
  groups: G[];
  withDescription?: boolean;
  members: {
    title: string;
    pickerTitle: string;
    all: M[];
    loading: boolean;
    columns: ColDef<M>[];
    /** Đối tượng có đang thuộc nhóm mã `code` không. */
    belongsTo: (member: M, code: string) => boolean;
  };
  saving: boolean;
  onSave: (id: string | undefined, values: GroupSaveValues) => Promise<G>;
  onClose: () => void;
  onSaved?: (group: G) => void;
}

const titleOf = (noun: string, mode: GroupFormMode) => {
  if (mode === 'edit') return `Sửa ${noun}`;
  return mode === 'copy' ? `Thêm ${noun} (nhân bản)` : `Thêm ${noun}`;
};

export function GroupFormModal<G extends GroupRecord, M extends { id: string }>(props: GroupFormModalProps<G, M>) {
  // "Cất & Thêm" dựng lại form trống bằng cách đổi key; giữ nguyên ô "Thuộc" vừa chọn.
  const [round, setRound] = useState(0);
  const [lastParentId, setLastParentId] = useState<string | null>(null);
  const first = round === 0;
  const mode = first ? props.mode : 'create';

  return (
    <Modal
      open
      title={titleOf(props.noun, mode)}
      width={860}
      footer={null}
      maskClosable={false}
      onCancel={props.onClose}
      style={{ top: 24 }}
    >
      <GroupForm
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

function GroupForm<G extends GroupRecord, M extends { id: string }>({
  mode,
  source,
  parentId,
  groups,
  withDescription,
  members,
  saving,
  onSave,
  onClose,
  onSaved,
  onSaveAndNew,
}: GroupFormModalProps<G, M> & { onSaveAndNew: (parentId: string | null) => void }) {
  const { message } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  // null = chưa sửa danh sách thành viên.
  const [editedMembers, setEditedMembers] = useState<string[] | null>(null);

  const memberIds = useMemo(() => {
    if (editedMembers) return editedMembers;
    if (mode !== 'edit' || !source) return [];
    return members.all.filter((m) => members.belongsTo(m, source.code)).map((m) => m.id);
  }, [editedMembers, mode, source, members]);

  /** Ô "Thuộc": bỏ chính nhóm đang sửa (nhóm con cháu của nó cũng tự rời cây). */
  const parentOptions = useMemo(() => {
    const rest = mode === 'edit' ? groups.filter((g) => g.id !== source?.id) : groups;
    return flattenGroupTree(buildGroupTree(rest)).map((g) => ({ value: g.id, label: g.name, depth: g.depth }));
  }, [groups, mode, source]);

  const submit = async (andNew: boolean) => {
    let values: FormValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    const input: GroupSaveValues = {
      code: values.code.trim(),
      name: values.name.trim(),
      description: values.description?.trim() ?? '',
      parentId: values.parentId ?? null,
      isActive: mode === 'edit' && source ? source.isActive : true,
      memberIds,
    };
    try {
      const saved = await onSave(mode === 'edit' ? source?.id : undefined, input);
      message.success('Đã lưu nhóm.');
      onSaved?.(saved);
      if (andNew) onSaveAndNew(input.parentId);
      else onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được nhóm.');
    }
  };

  return (
    <Form<FormValues>
      form={form}
      size="small"
      labelAlign="left"
      colon={false}
      labelCol={{ flex: '70px' }}
      wrapperCol={{ flex: 1 }}
      className="doc-form"
      initialValues={{
        code: mode === 'edit' ? source?.code : '',
        name: source?.name ?? '',
        description: source?.description ?? '',
        parentId: (source ? source.parentId : parentId) ?? undefined,
      }}
    >
      <Row gutter={16}>
        <Col span={7}>
          <Form.Item name="code" label="Mã" rules={[{ required: true, whitespace: true, message: 'Nhập mã' }]}>
            <Input />
          </Form.Item>
        </Col>
        <Col span={10}>
          <Form.Item name="name" label="Tên" rules={[{ required: true, whitespace: true, message: 'Nhập tên' }]}>
            <Input />
          </Form.Item>
        </Col>
        <Col span={7}>
          <Form.Item name="parentId" label="Thuộc">
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              popupMatchSelectWidth={300}
              options={parentOptions}
              optionRender={(option) => <span style={{ paddingLeft: option.data.depth * 14 }}>{option.label}</span>}
            />
          </Form.Item>
        </Col>
        {withDescription && (
          <Col span={24}>
            <Form.Item name="description" label="Diễn giải">
              <Input.TextArea rows={2} />
            </Form.Item>
          </Col>
        )}
      </Row>

      <div className="form-section">{members.title}</div>
      <MemberGrid<M>
        all={members.all}
        loading={members.loading}
        columns={members.columns}
        pickerTitle={members.pickerTitle}
        memberIds={memberIds}
        onChange={setEditedMembers}
      />

      <div className="form-footer">
        <SaveButton
          type="primary"
          icon={<SaveOutlined />}
          loading={saving}
          disabled={members.loading}
          onClick={() => void submit(false)}
        >
          Cất
        </SaveButton>
        {mode !== 'edit' && (
          <SaveButton icon={<FileAddOutlined />} loading={saving} disabled={members.loading} onClick={() => void submit(true)}>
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
