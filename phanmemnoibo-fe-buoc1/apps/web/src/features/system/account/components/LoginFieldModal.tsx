import type { LoginField, UserProfile } from '@foodland/shared';
import { Form, Input, Modal, useAppApi } from '@/shared/ui';
import { useChangeLogin } from '../hooks/useAccount';
import { PHONE_PATTERN } from './rules';

const TEXT: Record<LoginField, { label: string; title: string }> = {
  phone: { label: 'Số điện thoại', title: 'Thay đổi số điện thoại đăng nhập' },
  email: { label: 'Email', title: 'Thay đổi email đăng nhập' },
};

export function LoginFieldModal({ field, profile, onClose }: { field: LoginField; profile: UserProfile; onClose: () => void }) {
  const { message } = useAppApi();
  const change = useChangeLogin();
  const [form] = Form.useForm<{ value: string }>();
  const text = TEXT[field];

  const submit = ({ value }: { value: string }) => {
    change.mutate(
      { field, value: value.trim() },
      {
        onSuccess: () => {
          void message.success(`Đã thay đổi ${text.label.toLowerCase()}.`);
          onClose();
        },
        onError: (error) => void message.error(error.message),
      },
    );
  };

  return (
    <Modal open title={text.title} okText="Lưu" cancelText="Hủy" width={420} confirmLoading={change.isPending} onOk={() => form.submit()} onCancel={onClose}>
      <Form form={form} layout="vertical" initialValues={{ value: profile[field] }} onFinish={submit}>
        <Form.Item
          name="value"
          label={text.label}
          rules={[
            { required: true, message: `${text.label} không được để trống.` },
            field === 'email' ? { type: 'email', message: 'Email không hợp lệ.' } : { pattern: PHONE_PATTERN, message: 'Số điện thoại không hợp lệ.' },
          ]}
        >
          <Input autoFocus />
        </Form.Item>
      </Form>
    </Modal>
  );
}
