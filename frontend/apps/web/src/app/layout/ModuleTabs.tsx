import { useLocation, useNavigate } from 'react-router-dom';
import { useWaitingCount } from '@/features/inventory/waiting';
import { Badge, Tabs } from '@/shared/ui';
import { useNavAccess } from '../access';
import { findModule } from '../nav';

/** Tab ngang của module đang mở (Đơn mua hàng, Mua hàng hóa/dịch vụ, ...). */
export function ModuleTabs() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const current = findModule(pathname);
  const waiting = useWaitingCount();
  const { canSee, canSeeModule } = useNavAccess();

  if (!current || !canSeeModule(current)) return null;

  return (
    <div className="shell-tabs">
      <Tabs
        size="small"
        activeKey={pathname}
        items={current.tabs
          .filter((tab) => canSee(tab.path))
          .map((tab) => ({
            key: tab.path,
            label:
              tab.path === '/kho/cho-hang-ve' ? (
                <>
                  {tab.label} <Badge count={waiting} size="small" />
                </>
              ) : (
                tab.label
              ),
          }))}
        onChange={(key) => navigate(key)}
        tabBarStyle={{ margin: 0 }}
      />
    </div>
  );
}
