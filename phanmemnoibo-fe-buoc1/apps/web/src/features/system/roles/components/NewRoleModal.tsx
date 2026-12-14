import { ADMIN_ROLE, FUNCTION_KEYS, type Role } from '@foodland/shared';
import { Form, Input, Modal, Select, useAppApi } from '@/shared/ui';
import { useCreateRole } from '../hooks/useRoles';

interface Props {
  roles: Role[];
  /** Vai trò chọn sẵn để sao chép quyền. */
  from: Role;
  onCreated: (role: Role) => void;
  onClose: () => void;
}

export function NewRoleModal({ roles, from, onCreated, onClose }: Props) {
  const { message } = useAppApi();
  const create = useCreateRole();
  const [form] = Form.useForm<{ name: string; source: string }>();

  const submit = ({ name, source }: { name: string; source: string }) => {
    const base = roles.find((r) => r.code === source) ?? from;
    const levels =
      base.code === ADMIN_ROLE ? Object.fromEntries(FUNCTION_KEYS.map((key) => [key, 'full' as const])) : base.levels;
    create.mutate(
      { name, levels, viewPersonal: base.viewPersonal, canPost: base.canPost },
      {
        onSuccess: (role) => {
          void message.success('Đã thêm vai trò.');
          onCreated(role);
        },
        onError: (error) => void message.error(error.message),
      },
    );
  };

  return (
    <Modal open title="Thêm vai trò" okText="Thêm" cancelText="Hủy" width={420} confirmLoading={create.isPending} onOk={() => form.submit()} onCancel={onClose}>
      <Form form={form} layout="vertical" initialValues={{ source: from.code }} onFinish={submit}>
        <Form.Item name="name" label="Tên vai trò" rules={[{ required: true, whitespace: true, message: 'Nhập tên vai trò.' }]}>
          <Input autoFocus placeholder="Ví dụ: Trưởng nhóm bán hàng" />
        </Form.Item>
        <Form.Item name="source" label="Sao chép quyền từ">
          <Select options={roles.map((r) => ({ value: r.code, label: r.name }))} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
