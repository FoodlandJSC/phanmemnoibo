import { useState } from 'react';
import { KeyOutlined, LockOutlined, MailOutlined, PhoneOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import type { LoginField, UserProfile } from '@foodland/shared';
import { Button, Tag, useAppApi } from '@/shared/ui';
import { LoginFieldModal } from './LoginFieldModal';
import { PasswordModal } from './PasswordModal';
import { Card, SettingRow } from './parts';

const verified = (ok: boolean) => <Tag color={ok ? 'green' : 'gold'}>{ok ? 'Đã xác thực' : 'Chưa xác thực'}</Tag>;

export function SecurityTab({ profile }: { profile: UserProfile }) {
  const { message } = useAppApi();
  const [editing, setEditing] = useState<LoginField | 'password' | null>(null);
  const notReady = () => void message.info('Chức năng này làm khi có backend.');

  const change = (label: string, onClick: () => void) => (
    <Button block onClick={onClick}>
      {label}
    </Button>
  );

  return (
    <>
      <Card title="Đăng nhập">
        <SettingRow icon={<MailOutlined />} label="Email" status={verified(profile.emailVerified)} action={change('Thay đổi', () => setEditing('email'))}>
          {profile.email}
        </SettingRow>
        <SettingRow icon={<PhoneOutlined />} label="Số điện thoại" status={verified(profile.phoneVerified)} action={change('Thay đổi', () => setEditing('phone'))}>
          {profile.phone}
        </SettingRow>
        <SettingRow icon={<LockOutlined />} label="Mật khẩu" action={change('Đổi mật khẩu', () => setEditing('password'))}>
          ••••••••
        </SettingRow>
      </Card>

      <Card title="Bảo vệ tài khoản">
        <SettingRow icon={<SafetyCertificateOutlined />} label="Xác thực 2 yếu tố" status={<Tag>Đang tắt</Tag>} action={change('Bật', notReady)}>
          Đăng nhập cần thêm mã từ ứng dụng xác thực.
        </SettingRow>
        <SettingRow icon={<KeyOutlined />} label="Khóa bảo mật" status={<Tag>Chưa có</Tag>} action={change('Thêm khóa', notReady)}>
          Đăng nhập không cần mật khẩu.
        </SettingRow>
      </Card>

      {editing === 'password' && <PasswordModal onClose={() => setEditing(null)} />}
      {(editing === 'email' || editing === 'phone') && <LoginFieldModal field={editing} profile={profile} onClose={() => setEditing(null)} />}
    </>
  );
}
