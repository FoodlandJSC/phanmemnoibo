import { useState } from 'react';
import type { Shipment, ShipmentStatus } from '@foodland/shared';
import { fmtNumber } from '@/shared/lib/format';
import dayjs from '@/shared/lib/dayjs';
import { Button, Empty } from '@/shared/ui';
import { BOARD_HINTS, fmtSpan, lateDays, statusLabel, totalQuantity } from '../config/board';

const PAGE = 40;

interface CardProps {
  shipment: Shipment;
  selected: boolean;
  onSelect: () => void;
  /** Bấm đúp; chỉ đơn đang giao có (xem đơn đó trên bản đồ). */
  onOpen?: () => void;
}

/** Dòng thời gian trên thẻ: đơn đang ở giai đoạn này được bao lâu. */
function timeNote(s: Shipment): { text: string; late: boolean } {
  if (s.status === 'pending') {
    const late = lateDays(s);
    const waiting = !s.issued ? ' · chưa xuất đủ hàng' : '';
    return late > 0
      ? {
          text: `Trễ ${late} ngày (chứng từ ${dayjs(s.voucherDate).format('DD/MM')})${waiting}`,
          late: true,
        }
      : { text: `Chứng từ hôm nay${waiting}`, late: false };
  }
  if (s.status === 'ready') {
    const late = lateDays(s);
    const picked = s.pickedAt
      ? `Kho lấy xong ${dayjs(s.pickedAt).format('HH:mm DD/MM')} · chờ ${fmtSpan(s.pickedAt)}`
      : 'Chờ giao';
    return { text: late > 0 ? `${picked} · trễ ${late} ngày` : picked, late: late > 0 };
  }
  if (s.status === 'shipping')
    return {
      text: s.shippedAt
        ? `Lên xe ${dayjs(s.shippedAt).format('HH:mm DD/MM')} · đã ${fmtSpan(s.shippedAt)}`
        : 'Đang giao',
      late: false,
    };
  const took = s.shippedAt && s.deliveredAt ? ` · mất ${fmtSpan(s.shippedAt, s.deliveredAt)}` : '';
  return {
    text: `Giao ${s.deliveredAt ? dayjs(s.deliveredAt).format('HH:mm DD/MM') : ''}${took}`,
    late: false,
  };
}

function ShipmentCard({ shipment: s, selected, onSelect, onOpen }: CardProps) {
  const note = timeNote(s);
  return (
    <button
      type="button"
      className={`ship-card ship-${s.status}${selected ? ' selected' : ''}`}
      onClick={onSelect}
      onDoubleClick={onOpen}
      title={onOpen ? 'Bấm đúp để xem đơn này trên bản đồ' : undefined}
    >
      <span className="ship-card-top">
        <b>{s.voucherNo}</b>
        <span className="ship-card-qty">
          {s.lines.length} mặt hàng · {fmtNumber(totalQuantity(s))}
        </span>
      </span>
      <span className="ship-card-customer">{s.customerName || 'Khách lẻ'}</span>
      {s.address && <span className="ship-card-address">{s.address}</span>}
      <span className={`ship-card-time${note.late ? ' late' : ''}`}>{note.text}</span>
      {(s.deliverer || s.salesPersonName) && (
        <span className="ship-card-people">
          {s.deliverer ? `Giao: ${s.deliverer}` : `Bán: ${s.salesPersonName}`}
        </span>
      )}
    </button>
  );
}

interface ColumnProps {
  status: ShipmentStatus;
  rows: Shipment[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Bấm đúp một đơn đang giao thì mở bản đồ theo dõi riêng đơn đó. */
  onOpenMap?: (id: string) => void;
}

/** Một cột của bảng giám sát: tiêu đề, số đơn và các thẻ đơn. Hiện từng đợt cho nhẹ khi có hàng trăm đơn. */
export function BoardColumn({ status, rows, selectedId, onSelect, onOpenMap }: ColumnProps) {
  const [shown, setShown] = useState(PAGE);
  const late = status === 'delivered' ? 0 : rows.filter((s) => lateDays(s) > 0).length;
  return (
    <section className={`ship-col ship-col-${status}`} aria-label={statusLabel(status)}>
      <header className="ship-col-head">
        <span className="ship-col-title">{statusLabel(status)}</span>
        <span className="ship-col-count">{fmtNumber(rows.length)}</span>
        <span className="ship-col-hint">{BOARD_HINTS[status]}</span>
        {late > 0 && <span className="ship-col-late">{fmtNumber(late)} đơn trễ</span>}
      </header>
      <div className="ship-col-body">
        {rows.length === 0 && (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có đơn" />
        )}
        {rows.slice(0, shown).map((s) => (
          <ShipmentCard
            key={s.id}
            shipment={s}
            selected={s.id === selectedId}
            onSelect={() => onSelect(s.id)}
            onOpen={status === 'shipping' && onOpenMap ? () => onOpenMap(s.id) : undefined}
          />
        ))}
        {rows.length > shown && (
          <Button size="small" block onClick={() => setShown((n) => n + PAGE)}>
            Hiện thêm ({fmtNumber(rows.length - shown)} đơn nữa)
          </Button>
        )}
      </div>
    </section>
  );
}
