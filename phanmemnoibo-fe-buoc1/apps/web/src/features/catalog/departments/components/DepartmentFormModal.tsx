import { useState } from 'react';
import { CloseCircleOutlined, FileAddOutlined, SaveOutlined } from '@ant-design/icons';
import { buildGroupTree, flattenGroupTree, type Department, type DepartmentInput } from '@foodland/shared';
import { AutoComplete, Button, Form, Input, Modal, Select, useAppApi, SaveButton } from '@/shared/ui';
import { useDepartments, useSaveDepartment } from '../hooks/useDepartments';

/** Chỉ là gợi ý; người dùng tự gõ thêm cấp khác được. */
const LEVEL_SUGGESTIONS = ['Chi nhánh', 'Phòng ban', 'Nhóm/Tổ/Đội'];
/** [GIẢ ĐỊNH] Gợi ý vài tài khoản, vẫn gõ tự do được. */
const SALARY_ACCOUNTS = ['622', '627', '6411', '6421'].map((value) => ({ value }));

type FormValues = Pick<DepartmentInput, 'code' | 'name' | 'parentId' | 'level' | 'salaryExpenseAccount'>;

export type DepartmentFormMode = 'create' | 'edit' | 'copy';

interface DepartmentFormModalProps {
  mode?: DepartmentFormMode;
  /** Đơn vị đang sửa hoặc được nhân bản. */
  source?: Department;
  /** Giá trị sẵn của ô "Thuộc đơn vị" khi thêm mới. */
  parentId?: string | null;
  onClose: () => void;
  onSaved?: (department: Department) => void;
}

const titleOf = (mode: DepartmentFormMode) => {
  if (mode === 'edit') return 'Sửa Cơ cấu tổ chức';
  return mode === 'copy' ? 'Thêm Cơ cấu tổ chức (nhân bản)' : 'Thêm Cơ cấu tổ chức';
};

/** "Thêm Cơ cấu tổ chức", theo ảnh MISA. */
export function DepartmentFormModal(props: DepartmentFormModalProps) {
  // "Cất & Thêm" dựng lại form trống bằng cách đổi key; giữ nguyên đơn vị cha vừa chọn.
  const [round, setRound] = useState(0);
  const [lastParentId, setLastParentId] = useState<string | null>(null);
  const first = round === 0;
  const mode = first ? (props.mode ?? 'create') : 'create';

  return (
    <Modal open title={titleOf(mode)} width={620} footer={null} maskClosable={false} onCancel={props.onClose}>
      <DepartmentForm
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

function DepartmentForm({
  mode = 'create',
  source,
  parentId,
  onClose,
  onSaved,
  onSaveAndNew,
}: DepartmentFormModalProps & { onSaveAndNew: (parentId: string | null) => void }) {
  const { message } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const departments = useDepartments();
  const save = useSaveDepartment();
  const all = departments.data ?? [];
  const root = all.find((d) => !d.parentId);
  const isRoot = mode === 'edit' && source !== undefined && !source.parentId;
  // Bỏ chính đơn vị đang sửa; đơn vị con cháu của nó cũng tự rời cây.
  const parents = flattenGroupTree(buildGroupTree(mode === 'edit' ? all.filter((d) => d.id !== source?.id) : all));
  const levels = [...new Set([...LEVEL_SUGGESTIONS, ...all.map((d) => d.level)])].filter(Boolean);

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
          parentId: isRoot ? null : values.parentId,
          level: values.level.trim(),
          salaryExpenseAccount: values.salaryExpenseAccount ?? '',
          isActive: mode === 'edit' && source ? source.isActive : true,
        },
      });
      message.success('Đã lưu đơn vị.');
      onSaved?.(saved);
      if (andNew) onSaveAndNew(values.parentId ?? null);
      else onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được đơn vị.');
    }
  };

  return (
    <Form<FormValues>
      form={form}
      size="small"
      labelAlign="left"
      colon={false}
      labelCol={{ flex: '130px' }}
      wrapperCol={{ flex: 1 }}
      className="doc-form"
      initialValues={{
        code: mode === 'edit' ? source?.code : '',
        name: source?.name ?? '',
        parentId: (source ? source.parentId : (parentId ?? root?.id)) ?? undefined,
        level: source?.level ?? 'Phòng ban',
        salaryExpenseAccount: source?.salaryExpenseAccount ?? '',
      }}
    >
      <Form.Item name="code" label="Mã đơn vị" rules={[{ required: true, whitespace: true, message: 'Nhập mã đơn vị' }]}>
        <Input style={{ width: 160 }} />
      </Form.Item>
      <Form.Item name="name" label="Tên đơn vị" rules={[{ required: true, whitespace: true, message: 'Nhập tên đơn vị' }]}>
        <Input />
      </Form.Item>
      {!isRoot && (
        <Form.Item name="parentId" label="Thuộc đơn vị" rules={[{ required: true, message: 'Chọn đơn vị cha' }]}>
          <Select
            showSearch
            optionFilterProp="label"
            options={parents.map((d) => ({ value: d.id, label: d.name, depth: d.depth }))}
            optionRender={(option) => <span style={{ paddingLeft: option.data.depth * 14 }}>{option.label}</span>}
          />
        </Form.Item>
      )}
      <Form.Item name="level" label="Cấp tổ chức" rules={[{ required: true, whitespace: true, message: 'Nhập cấp tổ chức' }]}>
        <AutoComplete options={levels.map((value) => ({ value }))} />
      </Form.Item>
      <Form.Item name="salaryExpenseAccount" label="TK chi phí lương">
        <AutoComplete options={SALARY_ACCOUNTS} style={{ width: 160 }} />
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
