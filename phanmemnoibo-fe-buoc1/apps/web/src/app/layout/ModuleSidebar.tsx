import { NavLink, useLocation } from 'react-router-dom';
import { findModule, navModules } from '../nav';

const navClass = ({ isActive }: { isActive: boolean }) => `nav-item${isActive ? ' active' : ''}`;

/**
 * Cột trái kiểu MISA: phía trên là menu con (action sidebar) của module đang mở,
 * phía dưới là danh sách module.
 */
export function ModuleSidebar() {
  const { pathname } = useLocation();
  const current = findModule(pathname);

  return (
    <aside className="shell-sidebar">
      <div className="sidebar-actions">
        {current && current.actions.length > 0 && (
          <>
            <div className="sidebar-title">{current.label}</div>
            {current.actions.map((action) => (
              <NavLink key={action.path} to={action.path} className={navClass}>
                {action.label}
              </NavLink>
            ))}
          </>
        )}
      </div>
      <nav className="sidebar-modules">
        {navModules.map((module) => (
          <NavLink
            key={module.key}
            to={module.tabs[0]?.path ?? module.basePath}
            className={() => `nav-item${current?.key === module.key ? ' active' : ''}`}
          >
            {module.icon}
            <span>{module.label}</span>
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
