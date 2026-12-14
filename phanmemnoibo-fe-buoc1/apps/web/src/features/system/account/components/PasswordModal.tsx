import { isStrongPassword, PASSWORD_RULE, type PasswordChangeInput } from '@foodland/shared';
import { Form, Input, Modal, useAppApi } from '@/shared/ui';
import { useChangePassword } from '../hooks/useAccount';

export function PasswordModal({ onClose }: { onClose: () => void }) {
  const { message } = useAppApi();
  const change = useChangePassword();
  const [form] = Form.useForm<PasswordChangeInput>();

  const submit = (values: PasswordChangeInput) => {
    change.mutate(values, {
      onSuccess: () => {
        void message.success('Đã đổi mật khẩu.');
        onClose();
      },
      onError: (error) => void message.error(error.message),
    });
  };

  return (
    <Modal open title="Đổi mật khẩu" okText="Đổi mật khẩu" cancelText="Hủy" width={420} confirmLoading={change.isPending} onOk={() => form.submit()} onCancel={onClose}>
      <Form<PasswordChangeInput> form={form} layout="vertical" requiredMark={false} onFinish={submit}>
        <Form.Item name="current" label="Mật khẩu hiện tại" rules={[{ required: true, message: 'Chưa nhập mật khẩu hiện tại.' }]}>
          <Input.Password autoFocus autoComplete="current-password" />
        </Form.Item>
        <Form.Item
          name="next"
          label="Mật khẩu mới"
          extra={PASSWORD_RULE}
          rules={[
            { required: true, message: 'Chưa nhập mật khẩu mới.' },
            { validator: (_, value: string) => (!value || isStrongPassword(value) ? Promise.resolve() : Promise.reject(new Error('Mật khẩu chưa đủ mạnh.'))) },
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Form.Item
          name="confirm"
          label="Xác nhận mật khẩu mới"
          dependencies={['next']}
          rules={[
            { required: true, message: 'Chưa xác nhận mật khẩu mới.' },
            ({ getFieldValue }) => ({
              validator: (_, value: string) =>
                !value || value === getFieldValue('next') ? Promise.resolve() : Promise.reject(new Error('Xác nhận mật khẩu mới không khớp.')),
            }),
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
