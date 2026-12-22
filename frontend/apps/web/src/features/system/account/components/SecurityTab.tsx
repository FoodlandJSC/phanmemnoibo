import { useState } from 'react';
import {
  LockOutlined,
  MailOutlined,
  PhoneOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import type { LoginField, UserProfile } from '@foodland/shared';
import { Button, Tag } from '@/shared/ui';
import { LoginFieldModal } from './LoginFieldModal';
import { PasswordModal } from './PasswordModal';
import { Card, SettingRow } from './parts';
import { TwoFactorOffModal, TwoFactorSetupModal } from './TwoFactorModals';

const verified = (ok: boolean) => (
  <Tag color={ok ? 'green' : 'gold'}>{ok ? 'Đã xác thực' : 'Chưa xác thực'}</Tag>
);

export function SecurityTab({ profile }: { profile: UserProfile }) {
  const [editing, setEditing] = useState<
    LoginField | 'password' | 'two-factor' | 'two-factor-off' | null
  >(null);

  const change = (label: string, onClick: () => void) => (
    <Button block onClick={onClick}>
      {label}
    </Button>
  );

  return (
    <>
      <Card title="Đăng nhập">
        <SettingRow
          icon={<MailOutlined />}
          label="Email"
          status={verified(profile.emailVerified)}
          action={change('Thay đổi', () => setEditing('email'))}
        >
          {profile.email}
        </SettingRow>
        <SettingRow
          icon={<PhoneOutlined />}
          label="Số điện thoại"
          status={verified(profile.phoneVerified)}
          action={change('Thay đổi', () => setEditing('phone'))}
        >
          {profile.phone}
        </SettingRow>
        <SettingRow
          icon={<LockOutlined />}
          label="Mật khẩu"
          action={change('Đổi mật khẩu', () => setEditing('password'))}
        >
          ••••••••
        </SettingRow>
      </Card>

      <Card title="Bảo vệ tài khoản">
        <SettingRow
          icon={<SafetyCertificateOutlined />}
          label="Xác thực 2 yếu tố"
          status={
            <Tag color={profile.twoFactorEnabled ? 'green' : undefined}>
              {profile.twoFactorEnabled ? 'Đang bật' : 'Đang tắt'}
            </Tag>
          }
          action={
            profile.twoFactorEnabled
              ? change('Tắt', () => setEditing('two-factor-off'))
              : change('Bật', () => setEditing('two-factor'))
          }
        >
          {profile.twoFactorEnabled
            ? `Khi đăng nhập trên máy lạ, hệ thống gửi mã 6 số về ${profile.email}. Máy đã nhập mã đúng được nhớ 30 ngày.`
            : 'Bật thì khi đăng nhập trên máy lạ phải nhập thêm mã 6 số gửi về email của bạn, người biết mật khẩu cũng chưa vào được.'}
        </SettingRow>
      </Card>

      {editing === 'password' && <PasswordModal onClose={() => setEditing(null)} />}
      {editing === 'two-factor' && <TwoFactorSetupModal onClose={() => setEditing(null)} />}
      {editing === 'two-factor-off' && <TwoFactorOffModal onClose={() => setEditing(null)} />}
      {(editing === 'email' || editing === 'phone') && (
        <LoginFieldModal field={editing} profile={profile} onClose={() => setEditing(null)} />
      )}
    </>
  );
}
