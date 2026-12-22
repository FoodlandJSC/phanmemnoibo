import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeftOutlined,
  CheckCircleFilled,
  EnvironmentOutlined,
  ReloadOutlined,
  SearchOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { normalizeVi, type DriverVehicle, type Shipment } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { fmtNumber } from '@/shared/lib/format';
import { Button, Input, Spin, Tag } from '@/shared/ui';
import type { MapDriver, MapPin } from '../components/MapView';
import { fmtSpan, statusLabel, vehicleLabel } from '../config/board';
import { VEHICLE_ICON } from '../config/vehicles';
import { useDrivers, useShipmentGeo, useShipments } from '../hooks/useShipments';

const MapView = lazy(() => import('../components/MapView'));

/** Mỗi lần chỉ hỏi vị trí tối đa chừng này đơn; nhiều hơn thì thu hẹp bộ lọc. */
const MAX_PINS = 400;
const LIVE_MS = 5 * 60_000;

const stamp = (iso: string | null) => (iso ? dayjs(iso).format('HH:mm DD/MM') : '—');

interface Group {
  key: string;
  name: string;
  vehicle: DriverVehicle | null;
  sharing: 'live' | 'lost' | 'none';
  /** Đơn đang giao (hiện trên bản đồ), cũ nhất trước; số thứ tự trong danh sách cũng là số trên ghim điểm giao. */
  active: Shipment[];
  /** Đơn người này đã giao xong trong hôm nay, mới nhất trước. */
  done: Shipment[];
}

const SHARING_LABEL = {
  live: 'Đang trực tuyến',
  lost: 'Mất tín hiệu',
  none: 'Chưa chia sẻ vị trí',
} as const;

/** Dòng thời gian dưới mỗi đơn của người giao. */
function stopTime(s: Shipment): string {
  if (s.status === 'delivered') {
    const took =
      s.shippedAt && s.deliveredAt ? ` · mất ${fmtSpan(s.shippedAt, s.deliveredAt)}` : '';
    return `Giao xong ${stamp(s.deliveredAt)}${took}`;
  }
  return s.shippedAt ? `Lên xe ${stamp(s.shippedAt)} · đã đi ${fmtSpan(s.shippedAt)}` : 'Đang giao';
}

interface PersonProps {
  group: Group;
  open: boolean;
  selectedId: string | null;
  onToggle: () => void;
  onPick: (id: string) => void;
}

/** Thẻ một người giao: phương tiện, tình trạng chia sẻ vị trí, số đơn; mở ra thì liệt kê các đơn của họ kèm trạng thái. */
function PersonCard({ group: g, open, selectedId, onToggle, onPick }: PersonProps) {
  const icon = g.vehicle ? VEHICLE_ICON[g.vehicle] : null;
  const row = (o: Shipment, n: number | null) => (
    <button
      key={o.id}
      type="button"
      className={`map-stop map-stop-${o.status}${o.id === selectedId ? ' sel' : ''}`}
      onClick={() => onPick(o.id)}
    >
      <span className="map-stop-num">{n === null ? <CheckCircleFilled /> : n}</span>
      <span className="map-stop-body">
        <span className="map-stop-top">
          <b>{o.voucherNo}</b>
          <Tag className={`ship-tag ship-tag-${o.status}`}>{statusLabel(o.status)}</Tag>
        </span>
        <span className="map-stop-customer">{o.customerName || 'Khách lẻ'}</span>
        <span className="map-stop-address">
          <EnvironmentOutlined /> {o.address || 'Chưa có địa chỉ giao'}
        </span>
        <span className="map-stop-time">{stopTime(o)}</span>
      </span>
    </button>
  );
  return (
    <div className={`map-person${open ? ' open' : ''}`}>
      <button type="button" className="map-person-head" onClick={onToggle}>
        <span className="map-person-avatar">
          {icon ? <img src={icon.url} alt="" /> : <UserOutlined />}
        </span>
        <span className="map-person-main">
          <b>{g.name}</b>
          <span className={`map-person-sharing ${g.sharing}`}>{SHARING_LABEL[g.sharing]}</span>
          <span className="map-person-meta">
            {g.vehicle ? vehicleLabel(g.vehicle) : 'Chưa chọn phương tiện'}
          </span>
        </span>
        <span className="map-person-kpi">
          <i className="shipping">
            {fmtNumber(g.active.length)}
            <small>đang giao</small>
          </i>
          <i className="delivered">
            {fmtNumber(g.done.length)}
            <small>đã giao</small>
          </i>
        </span>
      </button>
      {open && (
        <div className="map-person-orders">
          {g.active.length + g.done.length === 0 && (
            <p className="map-empty">Chưa có đơn nào đang giao hoặc đã giao hôm nay.</p>
          )}
          {g.active.map((o, i) => row(o, i + 1))}
          {g.done.map((o) => row(o, null))}
        </div>
      )}
    </div>
  );
}

interface OrderPanelProps {
  shipment: Shipment;
  pin: MapPin | undefined;
  onBack: () => void;
}

/** Chi tiết một đơn, thay cho danh sách người giao ở cột bên phải: người giao, thời gian, hàng hóa trong đơn. */
function OrderPanel({ shipment: s, pin, onBack }: OrderPanelProps) {
  const total = s.lines.reduce((sum, line) => sum + line.quantity, 0);
  const icon = s.vehicle ? VEHICLE_ICON[s.vehicle] : null;
  const rows: [string, ReactNode][] = [
    ['Địa chỉ', s.address || '—'],
    ['Điện thoại', s.phone ? <a href={`tel:${s.phone.replace(/[^\d+]/g, '')}`}>{s.phone}</a> : '—'],
    ['Kho lấy xong', stamp(s.pickedAt)],
    ['Lên xe', stamp(s.shippedAt)],
    ['Giao xong', stamp(s.deliveredAt)],
    ['NV bán hàng', s.salesPersonName || '—'],
  ];
  if (s.note) rows.push(['Ghi chú giao', s.note]);
  return (
    <div className="map-detail">
      <button type="button" className="map-detail-back" onClick={onBack}>
        <ArrowLeftOutlined /> Quay lại danh sách
      </button>
      <div className="map-order">
        <div className="map-order-top">
          <b>{s.voucherNo}</b>
          <Tag className={`ship-tag ship-tag-${s.status}`}>{statusLabel(s.status)}</Tag>
        </div>
        <div className="map-order-customer">{s.customerName || 'Khách lẻ'}</div>
        <div className="map-detail-person">
          <span className="map-person-avatar small">
            {icon ? <img src={icon.url} alt="" /> : <UserOutlined />}
          </span>
          <span>
            <b>{s.deliverer || 'Chưa ghi người giao'}</b>
            <small>
              {s.vehicle ? vehicleLabel(s.vehicle) : 'Chưa chọn phương tiện'}
              {s.status === 'shipping' && s.shippedAt ? ` · đã đi ${fmtSpan(s.shippedAt)}` : ''}
              {s.status === 'delivered' && s.shippedAt && s.deliveredAt
                ? ` · mất ${fmtSpan(s.shippedAt, s.deliveredAt)}`
                : ''}
            </small>
          </span>
        </div>
        <dl className="ship-info">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {s.status === 'shipping' && !pin && (
          <small className="map-warn">Chưa xác định được vị trí trên bản đồ từ địa chỉ này.</small>
        )}
        {pin && pin.precision !== 'exact' && (
          <small className="map-warn">
            Vị trí chỉ theo {pin.precision === 'area' ? 'phường, quận' : 'tỉnh, thành phố'}, không
            phải đúng địa chỉ.
          </small>
        )}
      </div>
      <header className="map-side-head">
        <h3>Hàng hóa</h3>
        <span className="map-side-count">{fmtNumber(s.lines.length)}</span>
        <small className="map-goods-total">Tổng số lượng {fmtNumber(total)}</small>
      </header>
      <ul className="map-goods">
        {s.lines.map((line) => (
          <li key={line.id}>
            <span className="map-goods-name">
              {line.itemName}
              <small>
                {line.itemCode}
                {line.warehouseCode ? ` · kho ${line.warehouseCode}` : ''}
                {line.waiting ? ' · chờ hàng về' : ''}
              </small>
            </span>
            <span className="map-goods-qty">
              {fmtNumber(line.quantity)} <small>{line.unit}</small>
            </span>
          </li>
        ))}
        {s.lines.length === 0 && <li className="map-empty">Đơn chưa có dòng hàng.</li>}
      </ul>
    </div>
  );
}

/** Giao nhận → Bản đồ: chỉ các đơn đang giao, ghim theo địa chỉ giao, xe người giao theo vị trí điện thoại gửi về. */
export function DeliveryMapPage() {
  const list = useShipments(60_000);
  const driversQuery = useDrivers();
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  /** Người giao đang mở danh sách đơn ở cột bên phải (bấm tên người hoặc bấm xe trên bản đồ). */
  const [personKey, setPersonKey] = useState<string | null>(null);
  // Mở từ bảng Giám sát (bấm đúp đơn đang giao): theo dõi người giao của đơn đó cùng tất cả đơn họ đang giao.
  const [params, setParams] = useSearchParams();
  const focusId = params.get('don');
  const selectedId = picked ?? focusId;
  /** Người xem đã tự kéo bản đồ thì thôi bám theo xe cho tới khi bấm "Về vị trí xe". */
  const [pausedFor, setPausedFor] = useState<string | null>(null);

  const focusKey = useMemo(() => {
    const order = focusId ? list.data?.find((s) => s.id === focusId) : undefined;
    return order ? normalizeVi(order.deliverer) : null;
  }, [focusId, list.data]);

  const { visible, doneToday } = useMemo(() => {
    const keyword = normalizeVi(search.trim());
    const today = dayjs().format('YYYY-MM-DD');
    const wanted = (s: Shipment) =>
      focusId
        ? focusKey !== null && normalizeVi(s.deliverer) === focusKey
        : !keyword ||
          normalizeVi(`${s.voucherNo} ${s.customerName} ${s.address} ${s.deliverer}`).includes(
            keyword,
          );
    const rows = list.data ?? [];
    return {
      // Bản đồ chỉ theo dõi đơn đang giao (đơn khác xem ở tab Giám sát).
      visible: rows.filter((s) => s.status === 'shipping' && wanted(s)),
      doneToday: rows.filter(
        (s) => s.status === 'delivered' && s.deliveredAt?.slice(0, 10) === today && wanted(s),
      ),
    };
  }, [list.data, search, focusId, focusKey]);
  const capped = useMemo(() => visible.slice(0, MAX_PINS), [visible]);
  const geo = useShipmentGeo(
    useMemo(
      () => capped.filter((s) => s.address.trim()).map((s) => ({ id: s.id, address: s.address })),
      [capped],
    ),
  );

  /** Tên người giao (không dấu) đã gửi vị trí: đơn của họ thì vẽ xe ở vị trí xe, không vẽ ở điểm giao. */
  const sharing = useMemo(
    () => new Set((driversQuery.data ?? []).map((d) => normalizeVi(d.name))),
    [driversQuery.data],
  );

  /** Mỗi người giao một nhóm: phương tiện, tình trạng chia sẻ vị trí, đơn đang giao và đơn đã giao hôm nay. */
  const groups = useMemo(() => {
    const byKey = new Map<string, Group>();
    const ensure = (name: string) => {
      const key = normalizeVi(name);
      let group = byKey.get(key);
      if (!group) {
        group = {
          key,
          name: name || 'Chưa ghi người giao',
          vehicle: null,
          sharing: 'none',
          active: [],
          done: [],
        };
        byKey.set(key, group);
      }
      return group;
    };
    for (const s of visible) {
      const group = ensure(s.deliverer);
      group.active.push(s);
      group.vehicle ??= s.vehicle;
    }
    for (const s of doneToday) {
      const group = ensure(s.deliverer);
      group.done.push(s);
      group.vehicle ??= s.vehicle;
    }
    for (const d of driversQuery.data ?? []) {
      const key = normalizeVi(d.name);
      // Đang theo dõi một người thì không thêm người khác chỉ vì họ cũng chia sẻ vị trí.
      if (focusId && !byKey.has(key)) continue;
      const group = ensure(d.name);
      group.vehicle ??= d.vehicle;
      group.sharing = Date.now() - new Date(d.recordedAt).getTime() < LIVE_MS ? 'live' : 'lost';
    }
    for (const group of byKey.values()) {
      group.active.sort((a, b) => (a.shippedAt ?? '').localeCompare(b.shippedAt ?? ''));
      group.done.sort((a, b) => (b.deliveredAt ?? '').localeCompare(a.deliveredAt ?? ''));
    }
    return [...byKey.values()].sort(
      (a, b) => b.active.length - a.active.length || a.name.localeCompare(b.name, 'vi'),
    );
  }, [visible, doneToday, driversQuery.data, focusId]);

  /** Thứ tự đơn trong danh sách của từng người giao, in lên ghim điểm giao để đối chiếu với danh sách bên phải. */
  const stopNumber = useMemo(() => {
    const numbers = new Map<string, number>();
    for (const g of groups) g.active.forEach((s, i) => numbers.set(s.id, i + 1));
    return numbers;
  }, [groups]);

  const pins = useMemo<MapPin[]>(() => {
    const points = geo.data?.points ?? {};
    return capped.flatMap((s) => {
      const p = points[s.id];
      if (!p) return [];
      const person = groups.find((g) => g.key === normalizeVi(s.deliverer));
      return [
        {
          id: s.id,
          latitude: p.latitude,
          longitude: p.longitude,
          status: s.status,
          precision: p.precision,
          vehicle: s.vehicle,
          driven: sharing.has(normalizeVi(s.deliverer)),
          order: stopNumber.get(s.id),
          label: `${s.deliverer || 'Chưa ghi người giao'} · ${s.vehicle ? `${vehicleLabel(s.vehicle)} · ` : ''}${person?.active.length ?? 1} đơn đang giao`,
        },
      ];
    });
  }, [capped, geo.data, sharing, groups, stopNumber]);
  const missing = capped.length - pins.length;

  const drivers = useMemo<MapDriver[]>(() => {
    const pinById = new Map(pins.map((p) => [p.id, p]));
    const people = (driversQuery.data ?? []).filter(
      (d) => !focusId || normalizeVi(d.name) === focusKey,
    );
    return people.map((d) => {
      const mine = normalizeVi(d.name);
      const orders = capped.filter(
        (s) => s.status === 'shipping' && normalizeVi(s.deliverer) === mine,
      );
      const targets = orders.flatMap((s) => {
        const pin = pinById.get(s.id);
        return pin ? [[pin.latitude, pin.longitude] as [number, number]] : [];
      });
      return {
        id: d.userId,
        name: d.name,
        latitude: d.latitude,
        longitude: d.longitude,
        // Phương tiện chọn lúc bắt đầu giao đơn; người giao chưa có đơn nào thì theo lần báo vị trí.
        vehicle: orders.find((s) => s.vehicle)?.vehicle ?? d.vehicle,
        orderCount: orders.length,
        live: Date.now() - new Date(d.recordedAt).getTime() < LIVE_MS,
        targets,
      };
    });
  }, [driversQuery.data, capped, pins, focusId, focusKey]);

  const selected: Shipment | undefined = useMemo(
    () => list.data?.find((s) => s.id === selectedId),
    [list.data, selectedId],
  );
  const selectedPin = pins.find((p) => p.id === selectedId);
  const activeKey = personKey ?? (selected ? normalizeVi(selected.deliverer) : focusKey);
  const followed = focusId ? drivers[0] : undefined;
  const following = !!followed && pausedFor !== focusId;
  /** Mở chi tiết một đơn ở cột bên phải; quay lại thì danh sách vẫn mở sẵn người giao của đơn đó. */
  const openOrder = (id: string) => {
    setPicked(id);
    const order = list.data?.find((s) => s.id === id);
    setPersonKey(order ? normalizeVi(order.deliverer) : null);
  };
  const focusGroup = focusKey === null ? undefined : groups.find((g) => g.key === focusKey);

  return (
    <div className="page ship-page">
      <h1 className="page-title">Bản đồ giao hàng</h1>
      {focusId && (
        <div className="map-note">
          Đang theo dõi <b>{focusGroup?.name ?? '...'}</b>
          {focusGroup ? ` · ${focusGroup.active.length} đơn đang giao` : ''}.{' '}
          {followed
            ? following
              ? 'Bản đồ luôn lấy xe làm trung tâm. '
              : ''
            : 'Người giao chưa chia sẻ vị trí nên bản đồ hiện điểm giao. '}
          {followed && !following && (
            <Button size="small" type="primary" onClick={() => setPausedFor(null)}>
              Về vị trí xe
            </Button>
          )}{' '}
          <Button
            size="small"
            onClick={() => {
              setPicked(null);
              setParams({}, { replace: true });
            }}
          >
            Xem tất cả đơn
          </Button>
        </div>
      )}
      <div className="ship-bar" style={focusId ? { display: 'none' } : undefined}>
        <Input
          allowClear
          className="ship-search"
          prefix={<SearchOutlined />}
          placeholder="Tìm số chứng từ, khách, địa chỉ, người giao..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Button
          icon={<ReloadOutlined />}
          loading={list.isFetching || driversQuery.isFetching}
          onClick={() => {
            void list.refetch();
            void driversQuery.refetch();
          }}
        >
          Nạp
        </Button>
      </div>
      {(geo.data?.pending ?? 0) > 0 && (
        <div className="map-note">
          Đang tra vị trí {fmtNumber(geo.data?.pending ?? 0)} địa chỉ (mỗi địa chỉ chỉ tra một lần,
          dịch vụ bản đồ cho tra khoảng một địa chỉ mỗi giây). Ghim sẽ hiện dần.
        </div>
      )}
      {geo.data?.disabled && (
        <div className="map-note warn">
          Việc tra vị trí từ địa chỉ đang tắt nên đơn chưa có ghim.
        </div>
      )}
      <div className="map-layout">
        <div className="map-stage">
          <Suspense
            fallback={
              <div className="map-loading">
                <Spin />
              </div>
            }
          >
            <MapView
              pins={pins}
              drivers={drivers}
              selectedId={selectedId}
              onSelect={openOrder}
              onSelectDriver={(id) => {
                const name = drivers.find((d) => d.id === id)?.name;
                setPersonKey(name ? normalizeVi(name) : null);
                setPicked(null);
              }}
              fitDrivers={!!focusId}
              follow={following ? followed.id : null}
              onUserMove={() => focusId && setPausedFor(focusId)}
            />
          </Suspense>
          <div className="map-legend">
            <span className="map-chip-shipping">
              <i /> Đang giao
            </span>
          </div>
        </div>
        <aside className="map-side">
          {picked && selected ? (
            <OrderPanel shipment={selected} pin={selectedPin} onBack={() => setPicked(null)} />
          ) : (
            <section>
              <header className="map-side-head">
                <h3>Người giao</h3>
                <span className="map-side-count">{groups.length}</span>
              </header>
              {groups.length === 0 && <p className="map-empty">Chưa có đơn nào đang giao.</p>}
              {groups.map((g) => (
                <PersonCard
                  key={g.key}
                  group={g}
                  open={g.key === activeKey}
                  selectedId={selectedId}
                  onToggle={() => setPersonKey(g.key === personKey ? null : g.key)}
                  onPick={openOrder}
                />
              ))}
            </section>
          )}
          <section className="map-foot">
            {fmtNumber(pins.length)} đơn đang giao trên bản đồ
            {missing > 0 && ` · ${fmtNumber(missing)} đơn chưa có vị trí`}
            {visible.length > MAX_PINS && ` · chỉ lấy ${MAX_PINS} đơn đầu, hãy thu hẹp bộ lọc`}
          </section>
        </aside>
      </div>
    </div>
  );
}
