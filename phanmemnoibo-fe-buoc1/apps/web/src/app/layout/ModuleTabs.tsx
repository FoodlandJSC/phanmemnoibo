import { useLocation, useNavigate } from 'react-router-dom';
import { Tabs } from '@/shared/ui';
import { findModule } from '../nav';

/** Tab ngang của module đang mở (Đơn mua hàng, Mua hàng hóa/dịch vụ, ...). */
export function ModuleTabs() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const current = findModule(pathname);

  if (!current) return null;

  return (
    <div className="shell-tabs">
      <Tabs
        size="small"
        activeKey={pathname}
        items={current.tabs.map((tab) => ({ key: tab.path, label: tab.label }))}
        onChange={(key) => navigate(key)}
        tabBarStyle={{ margin: 0 }}
      />
    </div>
  );
}
