import type { ReactNode } from 'react';
import { Button, Modal, Table } from '@/shared/ui';

export interface DrillColumn<T> {
  key: string;
  title: string;
  /** Cột số: căn phải. */
  num?: boolean;
  width?: number;
  render: (row: T) => ReactNode;
  sort?: (a: T, b: T) => number;
}

interface DrillModalProps<T> {
  title: ReactNode;
  note?: ReactNode;
  onClose: () => void;
  /** Có thì hiện nút quay lại màn trước. */
  onBack?: () => void;
  /** Chỗ đặt nút chuyển giữa các bảng, nút mở trang đầy đủ... */
  extra?: ReactNode;
  columns: DrillColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  onRowClick?: (row: T) => void;
  /** Dòng tổng ở cuối bảng. */
  footer?: ReactNode;
  emptyText?: string;
}

/** Hộp xem chi tiết một cột biểu đồ: bảng số có sắp xếp, chia trang. */
export function DrillModal<T>({ title, note, onClose, onBack, extra, columns, rows, rowKey, loading, onRowClick, footer, emptyText = 'Không có số liệu.' }: DrillModalProps<T>) {
  return (
    <Modal
      open
      width={1040}
      footer={null}
      onCancel={onClose}
      title={
        <span className="fa-drill-title">
          {onBack && (
            <Button size="small" onClick={onBack}>
              ← Quay lại
            </Button>
          )}
          {title}
        </span>
      }
    >
      {(note || extra) && (
        <div className="fa-drill-head">
          {note && <p>{note}</p>}
          {extra}
        </div>
      )}
      <Table<T>
        size="small"
        loading={loading}
        rowKey={rowKey}
        dataSource={rows}
        pagination={rows.length > 12 ? { pageSize: 12, showSizeChanger: false } : false}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText }}
        onRow={onRowClick ? (row) => ({ onClick: () => onRowClick(row), style: { cursor: 'pointer' } }) : undefined}
        columns={columns.map((c) => ({
          key: c.key,
          title: c.title,
          align: c.num ? ('right' as const) : ('left' as const),
          width: c.width,
          render: (_: unknown, row: T) => c.render(row),
          sorter: c.sort,
        }))}
      />
      {footer && <div className="fa-drill-foot">{footer}</div>}
    </Modal>
  );
}
