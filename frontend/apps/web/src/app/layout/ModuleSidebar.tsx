import { NavLink, useLocation } from 'react-router-dom';
import { useWaitingCount } from '@/features/inventory/waiting';
import { Badge } from '@/shared/ui';
import { useNavAccess } from '../access';
import { findModule, navModules } from '../nav';
import { useOpenActionDialog } from './ActionDialogContext';

const navClass = ({ isActive }: { isActive: boolean }) => `nav-item${isActive ? ' active' : ''}`;

/**
 * Cột trái kiểu MISA: phía trên là menu con (action sidebar) của module đang mở,
 * phía dưới là danh sách module.
 */
export function ModuleSidebar() {
  const { pathname } = useLocation();
  const current = findModule(pathname);
  const waiting = useWaitingCount();
  const openDialog = useOpenActionDialog();
  const { canSee, canSeeModule } = useNavAccess();
  const actions = current?.actions.filter((action) => canSee(action.path)) ?? [];

  return (
    <aside className="shell-sidebar">
      <div className="sidebar-actions">
        {current && actions.length > 0 && (
          <>
            <div className="sidebar-title">{current.label}</div>
            {actions.map((action) =>
              action.dialog ? (
                <button
                  key={action.path}
                  type="button"
                  className="nav-item nav-button"
                  onClick={() => action.dialog && openDialog(action.dialog, action.method)}
                >
                  {action.label}
                </button>
              ) : (
                <NavLink key={action.path} to={action.path} className={navClass}>
                  {action.label}
                </NavLink>
              ),
            )}
          </>
        )}
      </div>
      <nav className="sidebar-modules">
        {navModules.filter(canSeeModule).map((module) => (
          <NavLink
            key={module.key}
            to={module.tabs.find((tab) => canSee(tab.path))?.path ?? module.basePath}
            className={() => `nav-item${current?.key === module.key ? ' active' : ''}`}
          >
            {module.icon}
            <span>{module.label}</span>
            {module.key === 'kho' && (
              <Badge count={waiting} size="small" title={`${waiting} đơn đang chờ hàng`} />
            )}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
