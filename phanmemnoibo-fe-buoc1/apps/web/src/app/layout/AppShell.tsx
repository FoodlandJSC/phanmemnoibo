import { Outlet } from 'react-router-dom';
import { ModuleSidebar } from './ModuleSidebar';
import { ModuleTabs } from './ModuleTabs';
import { TopBar } from './TopBar';

/** Khung chung theo bố cục MISA: thanh trên, cột trái, tab ngang, vùng nội dung. */
export function AppShell() {
  return (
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
  );
}
