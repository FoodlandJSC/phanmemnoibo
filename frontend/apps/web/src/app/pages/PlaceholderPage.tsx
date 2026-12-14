import { useLocation } from 'react-router-dom';
import { Empty } from '@/shared/ui';
import { findEntry } from '../nav';

/** Trang giữ chỗ cho các chức năng chưa dựng. */
export function PlaceholderPage() {
  const { pathname } = useLocation();
  const entry = findEntry(pathname);

  return (
    <div className="placeholder">
      <Empty
        description={
          <div>
            <div className="placeholder-title">{entry?.label ?? 'Chức năng'}</div>
            {entry && <div className="placeholder-group">{entry.group}</div>}
            <div>Màn hình này chưa được dựng trong bản mẫu.</div>
          </div>
        }
      />
    </div>
  );
}

export function NotFoundPage() {
  return (
    <div className="placeholder">
      <Empty description="Không tìm thấy trang." />
    </div>
  );
}
