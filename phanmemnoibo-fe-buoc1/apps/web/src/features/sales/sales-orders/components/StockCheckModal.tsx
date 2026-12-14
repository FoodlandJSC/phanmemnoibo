import { useStockOverview } from '@/features/inventory/stock';
import type { SalesOrderLine } from '@foodland/shared';
import { fmtNumber } from '@/shared/lib/format';
import { Modal, Table } from '@/shared/ui';

const num = (value: number) => <span style={{ float: 'right' }}>{fmtNumber(value)}</span>;

/**
 * "Xem SL tồn chưa đặt hàng": tồn kho, số khách đã đặt chưa giao và phần còn lại chưa ai đặt, theo các mặt hàng của đơn.
 * [GIẢ ĐỊNH] Chưa có ảnh cửa sổ này của MISA; số lấy từ trang Tồn kho (mọi kho).
 */
export function StockCheckModal({ lines, onClose }: { lines: SalesOrderLine[]; onClose: () => void }) {
  const stock = useStockOverview([]);
  const codes = new Set(lines.map((l) => l.itemCode).filter(Boolean));
  const rows = (stock.data ?? []).filter((r) => codes.has(r.code));
  return (
    <Modal open title="Số lượng tồn chưa đặt hàng" width={820} footer={null} onCancel={onClose}>
      <Table
        size="small"
        pagination={false}
        loading={stock.isLoading}
        rowKey="id"
        dataSource={rows}
        locale={{ emptyText: 'Chưa có mặt hàng nào trên đơn là hàng hóa có theo dõi tồn.' }}
        columns={[
          { title: 'Mã hàng', dataIndex: 'code', width: 150 },
          { title: 'Tên hàng', dataIndex: 'name', ellipsis: true },
          { title: 'ĐVT', dataIndex: 'unit', width: 80 },
          { title: 'Tồn kho', dataIndex: 'quantity', width: 110, render: num },
          { title: 'Khách đặt chưa giao', dataIndex: 'orderedQuantity', width: 160, render: num },
          { title: 'Chưa đặt hàng', dataIndex: 'availableQuantity', width: 130, render: num },
        ]}
      />
      <div className="picker-note">Số khách đặt gồm cả đơn đang lập sau khi cất; đơn này chưa cất thì chưa tính.</div>
    </Modal>
  );
}
