import { Outlet } from 'react-router-dom';
import { useIsDriverOnly } from '../access';
import { ActionDialogProvider } from './ActionDialogContext';
import { DocOpenerProvider } from './DocOpenerProvider';
import { DriverShell } from './DriverShell';
import { ModuleSidebar } from './ModuleSidebar';
import { ModuleTabs } from './ModuleTabs';
import { TopBar } from './TopBar';

/** Khung chung theo bố cục MISA: thanh trên, cột trái, tab ngang, vùng nội dung. */
export function AppShell() {
  // Tài khoản Vận chuyển dùng khung riêng gọn cho điện thoại.
  if (useIsDriverOnly()) return <DriverShell />;
  return (
    <ActionDialogProvider>
      <DocOpenerProvider>
        <div className="shell">
          <TopBar />
          <div className="shell-body">
            <ModuleSidebar />
            <div className="shell-main">
              <ModuleTabs />
              <main className="shell-content">
                <Outlet />
              </main>
            </div>
          </div>
        </div>
      </DocOpenerProvider>
    </ActionDialogProvider>
  );
}
