import { Outlet } from 'react-router-dom';
import { LogoutOutlined } from '@ant-design/icons';
import { Avatar, useProfile } from '@/features/system/account';
import { useLogout } from '@/features/system/auth';
import { Button } from '@/shared/ui';

/**
 * Khung riêng cho tài khoản Vận chuyển (chỉ dùng trang Người giao, phần lớn trên điện thoại): thanh trên gọn, không menu trái,
 * không tab, nội dung một cột rộng tối đa 720 px ở giữa màn hình để dùng tốt từ điện thoại đến máy tính bảng và máy tính.
 */
export function DriverShell() {
  const { data: profile } = useProfile();
  const logout = useLogout();
  return (
    <div className="driver-shell">
      <header className="driver-top">
        <span className="driver-brand">Foodland</span>
        <span className="driver-top-title">Người giao</span>
        <span className="driver-top-user">
          <Avatar src={profile?.avatar ?? ''} name={profile?.firstName} />
          <span className="driver-top-name">{profile?.firstName}</span>
        </span>
        <Button
          icon={<LogoutOutlined />}
          loading={logout.isPending}
          onClick={() => logout.mutate()}
          aria-label="Đăng xuất"
        >
          <span className="driver-top-logout">Thoát</span>
        </Button>
      </header>
      <main className="driver-main">
        <Outlet />
      </main>
    </div>
  );
}
