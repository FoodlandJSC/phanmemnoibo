import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { normalizeVi, type ShipmentStatus } from '@foodland/shared';
import { fmtNumber } from '@/shared/lib/format';
import { Button, Input, Segmented, useAppApi } from '@/shared/ui';
import { BoardColumn } from '../components/BoardColumn';
import { ConfirmDeliveryModal } from '../components/ConfirmDeliveryModal';
import { ShipmentDetail } from '../components/ShipmentDetail';
import {
  BOARD_STATUSES,
  inWindow,
  sortForBoard,
  WINDOW_OPTIONS,
  windowFrom,
  type BoardWindow,
} from '../config/board';
import { useRevertDelivery, useShipments } from '../hooks/useShipments';

/** Mở trang là thấy ngay đơn đang ở đâu; tự nạp lại để người đứng kho không phải bấm. */
const REFRESH_MS = 60_000;

/** Giao nhận → Giám sát: bốn cột Chờ xuất kho / Chờ giao / Đang giao / Đã giao, bấm một đơn để xem chi tiết ở dưới. */
export function DeliveryBoardPage() {
  const { modal, message } = useAppApi();
  const list = useShipments(REFRESH_MS);
  const revert = useRevertDelivery();
  const navigate = useNavigate();
  const [window, setWindow] = useState<BoardWindow>('today');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<'ready' | 'shipping' | 'delivered' | null>(null);

  const from = windowFrom(window);
  const { columns, hidden } = useMemo(() => {
    const keyword = normalizeVi(search.trim());
    const matches = (text: string) => normalizeVi(text).includes(keyword);
    const all = (list.data ?? []).filter(
      (s) =>
        !keyword ||
        matches(
          `${s.voucherNo} ${s.customerName} ${s.address} ${s.phone} ${s.deliverer} ${s.salesPersonName}`,
        ),
    );
    const cols = {} as Record<ShipmentStatus, typeof all>;
    for (const status of BOARD_STATUSES)
      cols[status] = sortForBoard(
        status,
        all.filter((s) => s.status === status && inWindow(s, from)),
      );
    const outside = all.filter(
      (s) => (s.status === 'ready' || s.status === 'pending') && !inWindow(s, from),
    ).length;
    return { columns: cols, hidden: outside };
  }, [list.data, search, from]);

  const selected = useMemo(
    () => list.data?.find((s) => s.id === selectedId),
    [list.data, selectedId],
  );

  const askRevert = () => {
    if (!selected) return;
    modal.confirm({
      title: `Hủy xác nhận gần nhất của đơn ${selected.voucherNo}?`,
      okText: 'Hủy xác nhận',
      cancelText: 'Đóng',
      onOk: () =>
        revert.mutateAsync(selected.id).catch((error: Error) => void message.error(error.message)),
    });
  };

  return (
    <div className="page ship-page">
      <h1 className="page-title">Giám sát giao hàng</h1>
      <div className="ship-bar">
        <Segmented<BoardWindow> options={WINDOW_OPTIONS} value={window} onChange={setWindow} />
        <Input
          allowClear
          className="ship-search"
          prefix={<SearchOutlined />}
          placeholder="Tìm số chứng từ, khách, địa chỉ, người giao..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Button
          icon={<ReloadOutlined />}
          loading={list.isFetching}
          onClick={() => void list.refetch()}
        >
          Nạp
        </Button>
        <span className="filter-note">
          {hidden > 0
            ? `Còn ${fmtNumber(hidden)} đơn chờ xuất kho hoặc chờ giao cũ hơn khoảng đang xem (xem ở tab Đơn đi). `
            : ''}
          Đơn đang giao luôn hiện (bấm đúp để xem trên bản đồ); tự nạp lại mỗi phút.
        </span>
      </div>
      <div className="ship-board">
        {BOARD_STATUSES.map((status) => (
          <BoardColumn
            key={`${status}-${window}-${search}`}
            status={status}
            rows={columns[status]}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onOpenMap={(id) => navigate(`/giao-nhan/ban-do?don=${encodeURIComponent(id)}`)}
          />
        ))}
      </div>
      <ShipmentDetail
        shipment={selected}
        onPick={() => setConfirming('ready')}
        onShip={() => setConfirming('shipping')}
        onDeliver={() => setConfirming('delivered')}
        onRevert={askRevert}
      />
      {confirming && selected && (
        <ConfirmDeliveryModal
          ids={[selected.id]}
          status={confirming}
          deliverer={selected.deliverer}
          onClose={() => setConfirming(null)}
        />
      )}
    </div>
  );
}
