import { useEffect, useState } from 'react';
import { ArrowLeftOutlined, LockOutlined, MailOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import type { LoginChallenge, LoginInput } from '@foodland/shared';
import { Navigate, useLocation } from 'react-router-dom';
import { Button, Checkbox, Form, Input, Spin } from '@/shared/ui';
import { useLogin, useResendLoginCode, useSession, useVerifyLogin } from '../hooks/useAuth';

const RESEND_SECONDS = 60;

/** Bước 2 của tài khoản bật 2 yếu tố: nhập mã 6 số vừa gửi về email. */
function CodeStep({ challenge, onBack }: { challenge: LoginChallenge; onBack: () => void }) {
  const verify = useVerifyLogin();
  const resend = useResendLoginCode();
  const [wait, setWait] = useState(RESEND_SECONDS);
  const [form] = Form.useForm<{ code: string; trustDevice: boolean }>();

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((n) => n - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  // Đủ 6 số thì tự gửi, người dùng khỏi bấm nút.
  const typed = Form.useWatch('code', form);
  useEffect(() => {
    if (typed && /^\d{6}$/.test(typed)) form.submit();
  }, [typed, form]);

  const submit = ({ code, trustDevice }: { code: string; trustDevice?: boolean }) =>
    verify.mutate({ challenge: challenge.challenge, code, trustDevice: !!trustDevice });

  return (
    <>
      <h2 className="login-step-title">
        <SafetyCertificateOutlined /> Nhập mã xác thực
      </h2>
      <p className="login-step-note">
        Mã 6 số đã được gửi tới <b>{challenge.email}</b>. Mã có hiệu lực 10 phút. Chưa thấy thư thì xem thêm trong mục Thư rác.
      </p>
      {(verify.error || resend.error) && (
        <div className="login-error" role="alert">
          {(verify.error ?? resend.error)?.message}
        </div>
      )}
      {resend.isSuccess && !verify.error && !resend.error && <div className="login-hint">Đã gửi mã mới. Mã cũ không còn dùng được.</div>}
      <Form
        form={form}
        layout="vertical"
        size="large"
        requiredMark={false}
        initialValues={{ trustDevice: false }}
        onFinish={submit}
        onValuesChange={() => verify.error && verify.reset()}
      >
        <Form.Item name="code" rules={[{ required: true, message: 'Chưa nhập mã.' }]}>
          <Input
            prefix={<SafetyCertificateOutlined />}
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="000000"
            className="login-code-input"
          />
        </Form.Item>
        <Form.Item name="trustDevice" valuePropName="checked">
          <Checkbox>Đây là máy của tôi, 30 ngày không hỏi lại mã</Checkbox>
        </Form.Item>
        <Button type="primary" htmlType="submit" block loading={verify.isPending}>
          Xác nhận
        </Button>
      </Form>
      <div className="login-step-actions">
        <Button type="link" icon={<ArrowLeftOutlined />} onClick={onBack}>
          Quay lại
        </Button>
        <Button
          type="link"
          disabled={wait > 0 || resend.isPending}
          loading={resend.isPending}
          onClick={() =>
            resend.mutate(challenge.challenge, {
              onSuccess: () => {
                setWait(RESEND_SECONDS);
                verify.reset();
                form.resetFields(['code']);
              },
            })
          }
        >
          {wait > 0 ? `Gửi lại mã (${wait}s)` : 'Gửi lại mã'}
        </Button>
      </div>
    </>
  );
}

export function LoginPage({ companyName, defaultPath }: { companyName: string; defaultPath: string }) {
  const { data: session, isPending } = useSession();
  const login = useLogin();
  const from = (useLocation().state as { from?: string } | null)?.from;

  if (isPending) return <Spin className="login-loading" />;
  // Đăng nhập xong (hoặc đã đăng nhập sẵn) thì về trang đang muốn vào.
  if (session) return <Navigate to={from ?? defaultPath} replace />;

  return (
    <main className="login-page">
      <section className="login-card">
        <div className="login-brand">Foodland</div>
        <p className="login-company">{companyName}</p>
        {login.data ? (
          <CodeStep challenge={login.data} onBack={() => login.reset()} />
        ) : (
          <>
            {login.error && (
              <div className="login-error" role="alert">
                {login.error.message}
              </div>
            )}
            <Form<LoginInput>
              layout="vertical"
              size="large"
              requiredMark={false}
              initialValues={{ remember: false }}
              onFinish={(values) => login.mutate(values)}
              onValuesChange={() => login.error && login.reset()}
            >
              <Form.Item
                name="email"
                label="Email"
                rules={[
                  { required: true, message: 'Chưa nhập email.' },
                  { type: 'email', message: 'Email không hợp lệ.' },
                ]}
              >
                <Input prefix={<MailOutlined />} autoFocus autoComplete="username" />
              </Form.Item>
              <Form.Item name="password" label="Mật khẩu" rules={[{ required: true, message: 'Chưa nhập mật khẩu.' }]}>
                <Input.Password prefix={<LockOutlined />} autoComplete="current-password" />
              </Form.Item>
              <Form.Item name="remember" valuePropName="checked">
                <Checkbox>Ghi nhớ đăng nhập trên máy này</Checkbox>
              </Form.Item>
              <Button type="primary" htmlType="submit" block loading={login.isPending}>
                Đăng nhập
              </Button>
            </Form>
            <p className="login-help">Quên mật khẩu? Liên hệ quản trị viên để được cấp lại.</p>
          </>
        )}
      </section>
    </main>
  );
}
