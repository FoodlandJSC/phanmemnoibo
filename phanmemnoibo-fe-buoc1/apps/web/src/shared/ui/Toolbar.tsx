import type { ReactNode } from 'react';
import { DownOutlined } from '@ant-design/icons';
import { Button, Dropdown, Tooltip } from 'antd';
import { usePermissions, useReadOnly } from '@/shared/auth/access';

export interface ToolbarAction {
  key: string;
  label: string;
  icon?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  danger?: boolean;
  /** Gợi ý khi rê chuột, ví dụ "Thêm (F9)". */
  title?: string;
  /** Có thì nút mở danh sách xổ xuống (như nút "Thêm" của MISA có nhiều loại phiếu). */
  menu?: { key: string; label: string; onClick: () => void }[];
}

/** Các nút làm thay đổi dữ liệu, ẩn đi khi chỉ được xem. */
const WRITE_KEYS = new Set([
  'add', 'edit', 'delete', 'copy', 'duplicate', 'save', 'save-new', 'undo', 'post', 'unpost', 'quick-edit', 'bulk-edit',
  'import', 'opening', 'receipt', 'issue', 'transfer', 'allocate', 'unallocate', 'collect', 'confirm', 'notice',
  'rates', 'adjust', 'carry', 'enter', 'ship', 'deliver', 'revert',
]);
const POST_KEYS = new Set(['post', 'unpost']);

/**
 * Thanh công cụ của trang danh sách. Quy tắc bật/tắt nút do trang quyết định qua `disabled`:
 * vào trang chỉ "Thêm" sáng, chọn một dòng thì Sửa/Xóa... sáng theo dòng đó.
 */
export function Toolbar({
  actions,
  extra,
  stacked = false,
}: {
  actions: ToolbarAction[];
  extra?: ReactNode;
  /** true: biểu tượng trên, chữ dưới (thanh công cụ của form chứng từ). */
  stacked?: boolean;
}) {
  const readOnly = useReadOnly();
  const { canPost } = usePermissions();
  const shown = actions.filter(
    (action) => !(readOnly && WRITE_KEYS.has(action.key)) && (canPost || !POST_KEYS.has(action.key)),
  );
  return (
    <div className={stacked ? 'toolbar toolbar-stacked' : 'toolbar'}>
      {shown.map((action) =>
        action.menu ? (
          <Dropdown
            key={action.key}
            disabled={action.disabled}
            trigger={['click']}
            menu={{
              items: action.menu.map((item) => ({ key: item.key, label: item.label })),
              onClick: ({ key }) => action.menu?.find((item) => item.key === key)?.onClick(),
            }}
          >
            <Button type="text" size="small" icon={action.icon} disabled={action.disabled} title={action.title}>
              {action.label}
              <DownOutlined style={{ fontSize: 10 }} />
            </Button>
          </Dropdown>
        ) : (
          <Tooltip key={action.key} title={action.title}>
            <Button
              type="text"
              size="small"
              icon={action.icon}
              danger={action.danger}
              disabled={action.disabled}
              onClick={action.onClick}
            >
              {action.label}
            </Button>
          </Tooltip>
        ),
      )}
      <div className="toolbar-spacer" />
      {readOnly && <span className="toolbar-readonly">Chỉ xem</span>}
      {extra}
    </div>
  );
}
