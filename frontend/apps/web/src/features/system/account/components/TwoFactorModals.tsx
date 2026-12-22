import { useState } from 'react';
import type { LoginChallenge } from '@foodland/shared';
import { Button, Form, Input, Modal, useAppApi } from '@/shared/ui';
import { useDisableTwoFactor, useEnableTwoFactor, useRequestTwoFactor, useResendTwoFactor } from '../hooks/useAccount';

/** Bật: nhập mật khẩu → hệ thống gửi mã thử về email → nhập mã đó. Nhập được mã nghĩa là email nhận thư được, khỏi tự khóa mình. */
export function TwoFactorSetupModal({ onClose }: { onClose: () => void }) {
  const { message } = useAppApi();
  const request = useRequestTwoFactor();
  const resend = useResendTwoFactor();
  const enable = useEnableTwoFactor();
  const [sent, setSent] = useState<LoginChallenge | null>(null);
  const [form] = Form.useForm<{ password?: string; code?: string }>();
  const onError = (error: Error) => void message.error(error.message);

  const submit = ({ password, code }: { password?: string; code?: string }) => {
    if (!sent) {
      request.mutate(password ?? '', { onSuccess: setSent, onError });
      return;
    }
    enable.mutate(
      { challenge: sent.challenge, code: code ?? '' },
      {
        onSuccess: () => {
          void message.success('Đã bật xác thực 2 yếu tố.');
          onClose();
        },
        onError,
      },
    );
  };

  return (
    <Modal
      open
      title="Bật xác thực 2 yếu tố"
      okText={sent ? 'Xác nhận và bật' : 'Gửi mã về email'}
      cancelText="Hủy"
      width={420}
      confirmLoading={request.isPending || enable.isPending}
      onOk={() => form.submit()}
      onCancel={onClose}
    >
      <Form form={form} layout="vertical" requiredMark={false} onFinish={submit}>
        {!sent ? (
          <>
            <p>Mỗi lần đăng nhập trên máy lạ, hệ thống gửi một mã 6 số về email của bạn. Bạn chỉ cần mở thư, nhập mã. Không phải cài thêm gì.</p>
            <Form.Item name="password" label="Nhập mật khẩu để tiếp tục" rules={[{ required: true, message: 'Chưa nhập mật khẩu.' }]}>
              <Input.Password autoFocus autoComplete="current-password" />
            </Form.Item>
          </>
        ) : (
          <>
            <p>
              Đã gửi mã 6 số tới <b>{sent.email}</b>. Nhập mã để hoàn tất. Chưa thấy thư thì xem trong mục Thư rác.
            </p>
            <Form.Item name="code" label="Mã 6 số" rules={[{ required: true, message: 'Chưa nhập mã.' }]}>
              <Input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" />
            </Form.Item>
            <Button
              type="link"
              style={{ padding: 0 }}
              loading={resend.isPending}
              onClick={() =>
                resend.mutate(sent.challenge, {
                  onSuccess: () => void message.success('Đã gửi mã mới.'),
                  onError,
                })
              }
            >
              Gửi lại mã
            </Button>
          </>
        )}
      </Form>
    </Modal>
  );
}

/** Tắt: hỏi lại mật khẩu cho chắc là chính chủ. */
export function TwoFactorOffModal({ onClose }: { onClose: () => void }) {
  const { message } = useAppApi();
  const disable = useDisableTwoFactor();
  const [form] = Form.useForm<{ password: string }>();

  return (
    <Modal
      open
      title="Tắt xác thực 2 yếu tố"
      okText="Tắt"
      okButtonProps={{ danger: true }}
      cancelText="Hủy"
      width={420}
      confirmLoading={disable.isPending}
      onOk={() => form.submit()}
      onCancel={onClose}
    >
      <Form
        form={form}
        layout="vertical"
        requiredMark={false}
        onFinish={({ password }) =>
          disable.mutate(password, {
            onSuccess: () => {
              void message.success('Đã tắt xác thực 2 yếu tố.');
              onClose();
            },
            onError: (error) => void message.error(error.message),
          })
        }
      >
        <p>Tài khoản sẽ chỉ còn được bảo vệ bằng mật khẩu.</p>
        <Form.Item name="password" label="Mật khẩu" rules={[{ required: true, message: 'Chưa nhập mật khẩu.' }]}>
          <Input.Password autoFocus autoComplete="current-password" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
