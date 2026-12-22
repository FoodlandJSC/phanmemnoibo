import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { DriverVehicle, ShipmentStatus } from '@foodland/shared';
import { vehicleLabel } from '../config/board';
import { VEHICLE_ICON } from '../config/vehicles';

export interface MapPin {
  id: string;
  latitude: number;
  longitude: number;
  status: ShipmentStatus;
  precision: 'exact' | 'area' | 'province';
  /** Phương tiện chọn lúc bắt đầu giao (đơn đang giao). */
  vehicle?: DriverVehicle | null;
  /** Thứ tự đơn trong danh sách của người giao (số trên ghim điểm giao). */
  order?: number;
  /** Đơn đang giao đã thấy xe người giao trên bản đồ: xe vẽ ở vị trí xe, điểm giao chỉ đánh dấu bằng ghim. */
  driven?: boolean;
  /** Dòng ngắn hiện khi rê chuột. */
  label: string;
}

export interface MapDriver {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  vehicle: DriverVehicle;
  /** Số đơn đang giao của người này. */
  orderCount: number;
  /** Vị trí mới gửi trong 5 phút gần đây. */
  live: boolean;
  /** Điểm đơn đang giao của người này, nối bằng đường nét đứt. */
  targets: [number, number][];
}

interface Props {
  pins: MapPin[];
  drivers: MapDriver[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Thu phóng cả xe người giao đang trực tuyến cùng với ghim (khi theo dõi riêng một đơn). */
  fitDrivers?: boolean;
  /** Mã người giao mà bản đồ luôn lấy làm trung tâm (theo dõi một đơn); không có thì bản đồ tự thu phóng như thường. */
  follow?: string | null;
  /** Người xem tự kéo, phóng bản đồ. */
  onUserMove?: () => void;
  /** Bấm vào xe người giao. */
  onSelectDriver?: (id: string) => void;
}

const COLORS: Record<ShipmentStatus, string> = {
  pending: '#8c6bc8',
  ready: '#d48806',
  shipping: '#1677ff',
  delivered: '#2f855a',
};
/** Ghim điểm giao khi xe người giao đã hiện trên bản đồ; số trong ghim là thứ tự đơn trong danh sách của người giao. */
const destinationPin = (n: number) =>
  `<svg viewBox="0 0 28 36" width="28" height="36"><path d="M14 35C14 35 2 22 2 13a12 12 0 0 1 24 0C26 22 14 35 14 35z" fill="#d4380d" stroke="#fff" stroke-width="2"/><circle cx="14" cy="13" r="7.5" fill="#fff"/><text x="14" y="16.6" text-anchor="middle" font-size="10" font-weight="700" font-family="sans-serif" fill="#d4380d">${n}</text></svg>`;

/** Dưới ngưỡng này (mét) coi là đứng yên, giữ hướng cũ thay vì xoay theo nhiễu GPS. */
const MOVED_METERS = 8;

/** Hướng từ điểm a đến điểm b, độ theo chiều kim đồng hồ tính từ hướng bắc (bản đồ luôn quay lên bắc). */
function bearing(a: L.LatLngTuple, b: L.LatLngTuple): number {
  const rad = Math.PI / 180;
  const dLng = (b[1] - a[1]) * rad;
  const y = Math.sin(dLng) * Math.cos(b[0] * rad);
  const x =
    Math.cos(a[0] * rad) * Math.sin(b[0] * rad) -
    Math.sin(a[0] * rad) * Math.cos(b[0] * rad) * Math.cos(dLng);
  return (Math.atan2(y, x) / rad + 360) % 360;
}
const HANOI: L.LatLngTuple = [21.0285, 105.8542];

/** Nhiều đơn cùng tỉnh hoặc cùng phường chung một điểm nên dịch nhẹ theo mã đơn để không chồng khít lên nhau. */
function spread(pin: MapPin): L.LatLngTuple {
  if (pin.precision === 'exact') return [pin.latitude, pin.longitude];
  let h = 0;
  for (const ch of pin.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const radius = pin.precision === 'area' ? 0.006 : 0.03;
  const angle = (h % 360) * (Math.PI / 180);
  const dist = (((h >>> 9) % 100) / 100 + 0.2) * radius;
  return [pin.latitude + Math.sin(angle) * dist, pin.longitude + Math.cos(angle) * dist];
}

/** Bản đồ OpenStreetMap vẽ bằng Leaflet: ghim đơn tô màu theo giai đoạn, xe người giao và đường nối tới các đơn họ đang giao. */
export default function MapView({
  pins,
  drivers,
  selectedId,
  onSelect,
  fitDrivers,
  follow,
  onUserMove,
  onSelectDriver,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  /** Người xem đã tự kéo, phóng bản đồ thì không tự thu phóng lại nữa. */
  const touched = useRef(false);
  const fittedCount = useRef(0);
  /** Vị trí và hướng đi gần nhất của từng người giao, để xoay xe theo hướng đang chạy. */
  const heading = useRef(new Map<string, { at: L.LatLngTuple; deg: number | null }>());
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onSelectDriverRef = useRef(onSelectDriver);
  onSelectDriverRef.current = onSelectDriver;
  const onUserMoveRef = useRef(onUserMove);
  onUserMoveRef.current = onUserMove;
  /** Vị trí người giao lần gần nhất đã đưa vào giữa bản đồ. */
  const followKey = useRef('');

  useEffect(() => {
    if (!host.current || map.current) return;
    const m = L.map(host.current, { center: HANOI, zoom: 11, zoomControl: true });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap',
    }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    // Khung chứa có thể đổi cỡ sau khi dựng (thanh bên, màn hình nhỏ).
    const watcher = new ResizeObserver(() => m.invalidateSize());
    watcher.observe(host.current);
    const el = host.current;
    const mark = () => {
      touched.current = true;
      onUserMoveRef.current?.();
    };
    for (const type of ['mousedown', 'wheel', 'touchstart'])
      el.addEventListener(type, mark, { passive: true });
    return () => {
      watcher.disconnect();
      for (const type of ['mousedown', 'wheel', 'touchstart']) el.removeEventListener(type, mark);
      m.remove();
      map.current = null;
      layer.current = null;
      touched.current = false;
      fittedCount.current = 0;
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    const group = layer.current;
    if (!m || !group) return;
    group.clearLayers();
    const bounds: L.LatLngTuple[] = [];
    const driverBounds: L.LatLngTuple[] = [];
    // Đơn đã giao vẽ trước (nằm dưới), đơn đang giao vẽ sau cùng để luôn thấy.
    const order: ShipmentStatus[] = ['delivered', 'pending', 'ready', 'shipping'];
    const place = (pin: MapPin) =>
      pin.label +
      (pin.precision === 'exact'
        ? ''
        : pin.precision === 'area'
          ? ' (vị trí theo phường, quận)'
          : ' (vị trí theo tỉnh)');
    for (const status of order) {
      for (const pin of pins.filter((p) => p.status === status)) {
        const at = spread(pin);
        bounds.push(at);
        const selected = pin.id === selectedId;
        if (pin.status === 'shipping') {
          if (pin.driven) {
            // Xe đã hiện ở vị trí xe; ở đây chỉ đánh dấu nơi cần giao.
            L.marker(at, {
              icon: L.divIcon({
                className: 'map-destination',
                html: destinationPin(pin.order ?? 1),
                iconSize: [28, 36],
                iconAnchor: [14, 35],
              }),
              zIndexOffset: selected ? 900 : 500,
            })
              .bindTooltip(`Điểm giao của ${place(pin)}`)
              .on('click', () => onSelectRef.current(pin.id))
              .addTo(group);
          } else {
            // Chưa thấy xe: vẽ chính xe (theo phương tiện đã chọn lúc bắt đầu giao) tại điểm giao thay cho chấm tròn.
            const icon = VEHICLE_ICON[pin.vehicle ?? 'motorbike'];
            L.marker(at, {
              icon: L.divIcon({
                className: 'map-vehicle',
                html: `<img src="${icon.url}" alt="" width="${icon.width}" height="${icon.height}" style="transform:rotate(${icon.facing}deg)">`,
                iconSize: [icon.width, icon.height],
                iconAnchor: [icon.width / 2, icon.height / 2],
              }),
              zIndexOffset: selected ? 1100 : 600,
            })
              .bindTooltip(place(pin))
              .on('click', () => onSelectRef.current(pin.id))
              .addTo(group);
          }
          continue;
        }
        L.circleMarker(at, {
          radius: selected ? 11 : 6,
          color: selected ? '#111' : '#fff',
          weight: selected ? 3 : 1.5,
          fillColor: COLORS[pin.status],
          fillOpacity: pin.precision === 'exact' ? 0.95 : pin.precision === 'area' ? 0.7 : 0.45,
        })
          .bindTooltip(
            pin.label +
              (pin.precision === 'exact'
                ? ''
                : pin.precision === 'area'
                  ? ' (vị trí theo phường, quận)'
                  : ' (vị trí theo tỉnh)'),
          )
          .on('click', () => onSelectRef.current(pin.id))
          .addTo(group);
      }
    }
    for (const d of drivers) {
      for (const target of d.targets)
        L.polyline([[d.latitude, d.longitude], target], {
          color: '#1677ff',
          weight: 2,
          dashArray: '6 6',
          opacity: 0.7,
        }).addTo(group);
      const here: L.LatLngTuple = [d.latitude, d.longitude];
      const last = heading.current.get(d.id);
      let deg = last?.deg ?? null;
      if (last && m.distance(last.at, here) >= MOVED_METERS) deg = bearing(last.at, here);
      // Chưa thấy xe di chuyển thì quay đầu về đơn gần nhất mà họ đang giao.
      if (deg === null && d.targets[0]) deg = bearing(here, d.targets[0]);
      if (!last || m.distance(last.at, here) >= MOVED_METERS)
        heading.current.set(d.id, { at: here, deg });
      const icon = VEHICLE_ICON[d.vehicle];
      const rotate = ((deg ?? 0) + icon.facing) % 360;
      L.marker(here, {
        icon: L.divIcon({
          className: 'map-vehicle',
          html: `<img src="${icon.url}" alt="" width="${icon.width}" height="${icon.height}" style="transform:rotate(${rotate}deg)">`,
          iconSize: [icon.width, icon.height],
          iconAnchor: [icon.width / 2, icon.height / 2],
        }),
        zIndexOffset: 1000,
      })
        .bindTooltip(
          `${d.name} · ${vehicleLabel(d.vehicle)} · ${d.orderCount} đơn đang giao${d.live ? '' : ' (mất tín hiệu, vị trí lần gửi gần nhất)'}`,
        )
        .on('click', () => onSelectDriverRef.current?.(d.id))
        .addTo(group);
      if (d.live) driverBounds.push([d.latitude, d.longitude]);
    }
    // Tự thu phóng vừa các ghim đơn (ghim hiện dần khi tra xong địa chỉ), dừng khi người xem tự kéo hoặc phóng bản đồ.
    // Xe người giao chỉ tính khi chưa có ghim nào, kẻo một xe ở xa kéo cả bản đồ ra.
    const followed = follow ? drivers.find((d) => d.id === follow) : undefined;
    if (followed) {
      // Luôn đưa xe đang giao đơn này vào giữa bản đồ mỗi khi nó báo vị trí mới.
      const key = `${followed.id}|${followed.latitude}|${followed.longitude}`;
      if (followKey.current !== key) {
        followKey.current = key;
        m.setView([followed.latitude, followed.longitude], Math.max(m.getZoom(), 15), {
          animate: true,
        });
      }
      return;
    }
    followKey.current = '';
    const focus = fitDrivers ? [...bounds, ...driverBounds] : bounds.length ? bounds : driverBounds;
    if (!touched.current && focus.length && focus.length !== fittedCount.current) {
      m.fitBounds(L.latLngBounds(focus), { padding: [40, 40], maxZoom: 14 });
      fittedCount.current = focus.length;
    }
  }, [pins, drivers, selectedId, fitDrivers, follow]);

  useEffect(() => {
    const target = pins.find((p) => p.id === selectedId);
    if (target && map.current) map.current.panTo(spread(target), { animate: true });
    // Chỉ dời khi đổi đơn được chọn, không dời mỗi lần dữ liệu nạp lại.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  return <div ref={host} className="map-host" />;
}
