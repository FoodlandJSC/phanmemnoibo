import { LockOutlined, MailOutlined } from '@ant-design/icons';
import type { LoginInput } from '@foodland/shared';
import { Navigate, useLocation } from 'react-router-dom';
import { Button, Checkbox, Form, Input, Spin } from '@/shared/ui';
import { useLogin, useSession } from '../hooks/useAuth';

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
      </section>
    </main>
  );
}
