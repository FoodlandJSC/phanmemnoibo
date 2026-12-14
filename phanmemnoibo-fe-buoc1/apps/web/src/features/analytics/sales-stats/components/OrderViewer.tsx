import { useCallback, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ColDef } from 'ag-grid-community';
import type { OrderLine, OrderStat } from '@foodland/shared';
import { DocViewer, type ViewedDoc } from '@/features/vouchers/doc-viewer';
import { usePermissions } from '@/shared/auth/access';
import { DetailGrid } from '@/shared/grid';
import { fmtDate } from '@/shared/lib/format';
import { Modal, Spin } from '@/shared/ui';
import { orderLineColumns } from '../config/columns';
import { useOrderLines } from '../hooks/useSalesStats';

const VIEW_COL_DEF: ColDef = { filter: false, floatingFilter: false };
const lineId = (row: OrderLine) => row.id;

function OrderDetailModal({ order, onClose }: { order: OrderStat; onClose: () => void }) {
  const lines = useOrderLines(order.voucherId);
  return (
    <Modal open width="min(900px, 96vw)" footer={null} onCancel={onClose} title={`Đơn bán ${order.number} · ${fmtDate(order.date)} · ${order.customerName}`}>
      <p className="analytics-note">
        NV bán hàng: {order.salesPersonName || '(chưa rõ)'}.{' '}
        {order.isVoucher ? 'Tài khoản này không có quyền mở chứng từ bán hàng nên chỉ xem được các dòng hàng.' : 'Đơn lịch sử mẫu, không có chứng từ để mở.'}
      </p>
      {lines.isLoading ? (
        <Spin />
      ) : (
        <div className="stock-history-grid">
          <DetailGrid<OrderLine> rows={lines.data ?? []} columns={orderLineColumns} labelField="itemCode" sumFields={['quantity', 'revenue']} defaultColDef={VIEW_COL_DEF} getRowId={lineId} />
        </div>
      )}
    </Modal>
  );
}

/**
 * Mở một đơn bán từ bảng thống kê: đơn có chứng từ thật thì mở đúng chứng từ bán (chỉ xem, sửa được nếu có quyền);
 * người không có quyền Bán hàng, hoặc đơn lịch sử mẫu, thì xem các dòng hàng của đơn.
 * Trả về `openOrder` và phần giao diện cần đặt vào trang.
 */
export function useOrderViewer(): { openOrder: (order: OrderStat) => void; viewer: ReactNode } {
  const { levelOf } = usePermissions();
  const queryClient = useQueryClient();
  const [doc, setDoc] = useState<ViewedDoc | null>(null);
  const [order, setOrder] = useState<OrderStat | null>(null);

  const openOrder = useCallback(
    (next: OrderStat) => {
      if (next.isVoucher && levelOf('salesVouchers') !== 'none') setDoc({ kind: 'salesVoucher', id: next.voucherId, mode: 'view' });
      else setOrder(next);
    },
    [levelOf],
  );
  const closeDoc = () => {
    setDoc(null);
    // Có thể đã sửa hoặc xóa chứng từ: số liệu thống kê phải lấy lại.
    void queryClient.invalidateQueries({ queryKey: ['sales-analytics'] });
  };

  const viewer = (
    <>
      <DocViewer doc={doc} onChange={setDoc} onClose={closeDoc} />
      {order && <OrderDetailModal order={order} onClose={() => setOrder(null)} />}
    </>
  );
  return { openOrder, viewer };
}
