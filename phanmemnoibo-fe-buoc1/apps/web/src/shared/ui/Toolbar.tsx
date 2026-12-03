import type { ReactNode } from 'react';
import { Button, Tooltip } from 'antd';

export interface ToolbarAction {
  key: string;
  label: string;
  icon?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  danger?: boolean;
  /** Gợi ý khi rê chuột, ví dụ "Thêm (F9)". */
  title?: string;
}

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
  return (
    <div className={stacked ? 'toolbar toolbar-stacked' : 'toolbar'}>
      {actions.map((action) => (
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
      ))}
      <div className="toolbar-spacer" />
      {extra}
    </div>
  );
}
