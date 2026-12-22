import {
  SHIPMENT_STATUS_LABELS,
  type DriverVehicle,
  type Shipment,
  type ShipmentStatus,
} from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';

/** Bốn cột của bảng giám sát, theo thứ tự đơn đi qua. */
export const BOARD_STATUSES: ShipmentStatus[] = ['pending', 'ready', 'shipping', 'delivered'];

export const BOARD_HINTS: Record<ShipmentStatus, string> = {
  pending: 'Kho chưa xuất đủ hàng',
  ready: 'Đã xuất kho, chưa lên xe',
  shipping: 'Đang trên đường tới khách',
  delivered: 'Khách đã nhận hàng',
};

/** Khoảng thời gian xem: lọc đơn chờ giao theo ngày chứng từ và đơn đã giao theo ngày giao. Đơn đang giao luôn hiện. */
export type BoardWindow = 'today' | '3' | '7' | '30' | 'all';

export const WINDOW_OPTIONS: { value: BoardWindow; label: string }[] = [
  { value: 'today', label: 'Hôm nay' },
  { value: '3', label: '3 ngày' },
  { value: '7', label: '7 ngày' },
  { value: '30', label: '30 ngày' },
  { value: 'all', label: 'Tất cả' },
];

const WINDOW_DAYS: Record<BoardWindow, number | null> = {
  today: 0,
  '3': 2,
  '7': 6,
  '30': 29,
  all: null,
};

/** Ngày đầu của khoảng xem (YYYY-MM-DD), null là không giới hạn. */
export function windowFrom(window: BoardWindow): string | null {
  const days = WINDOW_DAYS[window];
  return days === null ? null : dayjs().subtract(days, 'day').format(ISO_DATE);
}

/** Đơn nằm trong khoảng xem hay không (chờ xuất kho và chờ giao theo ngày chứng từ, đã giao theo ngày giao). Đơn đang giao thì luôn hiện. */
export function inWindow(s: Shipment, from: string | null): boolean {
  if (s.status === 'shipping' || from === null) return true;
  const day =
    s.status === 'delivered' ? (s.deliveredAt ?? s.voucherDate).slice(0, 10) : s.voucherDate;
  return day >= from;
}

/** Đơn chờ giao lâu nhất lên đầu, đơn đang giao theo giờ lên xe, đơn đã giao mới nhất lên đầu. */
export function sortForBoard(status: ShipmentStatus, rows: Shipment[]): Shipment[] {
  const copy = [...rows];
  if (status === 'ready' || status === 'pending')
    return copy.sort(
      (a, b) =>
        a.voucherDate.localeCompare(b.voucherDate) || a.voucherNo.localeCompare(b.voucherNo),
    );
  if (status === 'shipping')
    return copy.sort((a, b) => (a.shippedAt ?? '').localeCompare(b.shippedAt ?? ''));
  return copy.sort((a, b) => (b.deliveredAt ?? '').localeCompare(a.deliveredAt ?? ''));
}

/** "2 giờ 5 phút", "35 phút", "3 ngày". */
export function fmtSpan(from: string, to: string = dayjs().format('YYYY-MM-DDTHH:mm')): string {
  const minutes = Math.max(0, dayjs(to).diff(dayjs(from), 'minute'));
  if (minutes < 60) return `${minutes} phút`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `${hours} giờ ${minutes % 60} phút` : `${hours} giờ`;
  return `${Math.floor(hours / 24)} ngày`;
}

/** Số ngày chứng từ đã quá hạn giao: sau 1 ngày chưa giao xong là trễ. */
export function lateDays(s: Shipment): number {
  if (s.status === 'delivered') return 0;
  return Math.max(0, dayjs().startOf('day').diff(dayjs(s.voucherDate).startOf('day'), 'day'));
}

export const statusLabel = (status: ShipmentStatus) => SHIPMENT_STATUS_LABELS[status];

export const VEHICLE_OPTIONS: { value: DriverVehicle; label: string }[] = [
  { value: 'motorbike', label: 'Xe máy' },
  { value: 'car', label: 'Ô tô' },
];

export const vehicleLabel = (vehicle: DriverVehicle | null) =>
  VEHICLE_OPTIONS.find((o) => o.value === vehicle)?.label ?? '';

export function totalQuantity(s: Shipment): number {
  return s.lines.reduce((sum, line) => sum + line.quantity, 0);
}
