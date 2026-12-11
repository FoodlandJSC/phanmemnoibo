import { Spin, Tabs } from '@/shared/ui';
import { ActivityTab } from '../components/ActivityTab';
import { ProfileForm } from '../components/ProfileForm';
import { ProfileSummary } from '../components/ProfileSummary';
import { SecurityTab } from '../components/SecurityTab';
import { useProfile } from '../hooks/useAccount';

/** Tài khoản của người đang đăng nhập. Thiết kế riêng, không theo màn hình MISA. */
export function AccountPage() {
  const { data: profile } = useProfile();

  return (
    <div className="page account-page">
      {profile ? (
        <div className="account-layout">
          <ProfileSummary profile={profile} />
          <Tabs
            className="account-tabs"
            items={[
              { key: 'profile', label: 'Hồ sơ', children: <ProfileForm profile={profile} /> },
              { key: 'security', label: 'Bảo mật', children: <SecurityTab profile={profile} /> },
              { key: 'activity', label: 'Thiết bị & nhật ký', children: <ActivityTab /> },
            ]}
          />
        </div>
      ) : (
        <Spin />
      )}
    </div>
  );
}
