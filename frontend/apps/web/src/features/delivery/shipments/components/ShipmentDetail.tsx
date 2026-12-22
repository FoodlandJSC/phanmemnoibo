import type { ColDef } from 'ag-grid-community';
import { CarOutlined, CheckCircleOutlined, InboxOutlined, UndoOutlined } from '@ant-design/icons';
import type { Shipment, ShipmentLine, ShipmentStatus } from '@foodland/shared';
import { DetailGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate } from '@/shared/lib/format';
import { Button, Space, Tag } from '@/shared/ui';
import { BOARD_STATUSES, fmtSpan, lateDays, statusLabel, vehicleLabel } from '../config/board';
import { shipmentLineColumns } from '../config/columns';

const DEFAULT_COL_DEF: ColDef = { filter: false, floatingFilter: false };
const stamp = (iso: string | null) => (iso ? dayjs(iso).format('HH:mm DD/MM/YYYY') : '');

interface Props {
  shipment: Shipment | undefined;
  onPick: () => void;
  onShip: () => void;
  onDeliver: () => void;
  onRevert: () => void;
}

/** Bốn chặng: lập chứng từ → kho xuất đủ hàng → lên xe → khách nhận. Chặng đã qua có giờ, chặng hiện tại được tô đậm. */
function Progress({ s }: { s: Shipment }) {
  const reached = BOARD_STATUSES.indexOf(s.status);
  const times: Record<ShipmentStatus, string> = {
    pending: fmtDate(s.voucherDate),
    ready: stamp(s.pickedAt) || 'Kho đã lấy hàng',
    shipping: stamp(s.shippedAt),
    delivered: stamp(s.deliveredAt),
  };
  return (
    <ol className="ship-steps">
      {BOARD_STATUSES.map((key, index) => (
        <li
          key={key}
          className={`ship-step ship-step-${key}${index < reached ? ' done' : ''}${index === reached ? ' current' : ''}`}
        >
          <span className="ship-step-dot">{index < reached ? '✓' : index + 1}</span>
          <span className="ship-step-text">
            <b>{statusLabel(key)}</b>
            <small>{index <= reached ? times[key] || '—' : 'Chưa tới'}</small>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Chi tiết đơn đang chọn trên bảng giám sát: tiến độ, thông tin giao, hàng trong đơn và nút xác nhận. */
export function ShipmentDetail({ shipment: s, onPick, onShip, onDeliver, onRevert }: Props) {
  if (!s)
    return (
      <div className="ship-detail ship-detail-empty">
        Bấm vào một đơn ở trên để xem chi tiết đơn đó.
      </div>
    );
  const late = lateDays(s);
  const info: [string, string][] = [
    ['Khách hàng', s.customerName],
    ['Điện thoại', s.phone],
    ['Địa chỉ giao', s.address],
    ['NV bán hàng', s.salesPersonName],
    ['Người giao', s.deliverer],
    ['Phương tiện', vehicleLabel(s.vehicle)],
    ['Người xác nhận', s.confirmedBy],
    ['Ghi chú giao', s.note],
  ];
  return (
    <div className="ship-detail">
      <div className="ship-detail-head">
        <div>
          <span className="ship-detail-no">{s.voucherNo}</span>
          <Tag className={`ship-tag ship-tag-${s.status}`}>{statusLabel(s.status)}</Tag>
          {late > 0 && <Tag color="red">Trễ {late} ngày</Tag>}
          {s.status === 'shipping' && s.shippedAt && <Tag>Đã đi {fmtSpan(s.shippedAt)}</Tag>}
        </div>
        <Space>
          {s.status === 'pending' && (
            <Button
              type="primary"
              icon={<InboxOutlined />}
              disabled={!s.issued}
              title={s.issued ? '' : 'Chứng từ chưa xuất đủ hàng'}
              onClick={onPick}
            >
              Kho đã lấy hàng
            </Button>
          )}
          {s.status === 'ready' && (
            <Button icon={<CarOutlined />} onClick={onShip}>
              Bắt đầu giao
            </Button>
          )}
          {(s.status === 'ready' || s.status === 'shipping') && (
            <Button type="primary" icon={<CheckCircleOutlined />} onClick={onDeliver}>
              Giao xong
            </Button>
          )}
          {(s.status === 'ready' || s.status === 'shipping') && (
            <Button icon={<UndoOutlined />} onClick={onRevert}>
              Hủy xác nhận
            </Button>
          )}
        </Space>
      </div>
      {s.status === 'pending' && (
        <div className="ship-detail-note">
          {s.issued
            ? 'Đơn đang chờ kho lấy hàng ra. Kho lấy xong thì bấm "Kho đã lấy hàng", đơn sang cột Chờ giao.'
            : 'Chứng từ chưa xuất đủ hàng (chưa có phiếu xuất kho hoặc còn dòng chờ hàng về) nên kho chưa lấy hàng được.'}
        </div>
      )}
      <Progress s={s} />
      <div className="ship-detail-body">
        <dl className="ship-info">
          {info.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value || '—'}</dd>
            </div>
          ))}
        </dl>
        <div className="ship-lines">
          <DetailGrid<ShipmentLine>
            rows={s.lines}
            columns={shipmentLineColumns}
            labelField="itemCode"
            defaultColDef={DEFAULT_COL_DEF}
            getRowId={(row) => row.id}
          />
        </div>
      </div>
    </div>
  );
}
