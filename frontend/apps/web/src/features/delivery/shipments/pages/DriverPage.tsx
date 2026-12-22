import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircleOutlined,
  EnvironmentOutlined,
  PauseCircleOutlined,
  PhoneOutlined,
  ReloadOutlined,
  RightCircleOutlined,
} from '@ant-design/icons';
import { normalizeVi, type Shipment } from '@foodland/shared';
import { useSession } from '@/features/system/auth';
import { usePermissions } from '@/shared/auth/access';
import dayjs from '@/shared/lib/dayjs';
import { fmtNumber } from '@/shared/lib/format';
import { Alert, Button, Empty, Tag } from '@/shared/ui';
import { ConfirmDeliveryModal } from '../components/ConfirmDeliveryModal';
import { fmtSpan, totalQuantity } from '../config/board';
import { useDrivers, useSendLocation, useShipments } from '../hooks/useShipments';

/** Gửi vị trí về nhiều nhất mỗi chừng này; điện thoại báo vị trí dày hơn nhưng không cần gửi hết. */
const SEND_EVERY_MS = 15_000;

const GEO_ERRORS: Record<number, string> = {
  1: 'Trình duyệt chưa được cho phép lấy vị trí. Hãy bật quyền vị trí cho trang này rồi thử lại.',
  2: 'Không xác định được vị trí. Hãy bật GPS hoặc ra chỗ thoáng hơn.',
  3: 'Lấy vị trí quá lâu. Hãy thử lại.',
};

/** Giao nhận → Người giao: trang cho điện thoại. Bấm chia sẻ để gửi vị trí về bản đồ, xem và bấm xong các đơn mình đang giao. */
export function DriverPage() {
  const { data: session } = useSession();
  const drivers = useDrivers();
  const shipments = useShipments(30_000);
  const send = useSendLocation();
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState('');
  const [lastSent, setLastSent] = useState<Date | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [finishing, setFinishing] = useState<{ id: string; deliverer: string } | null>(null);
  const watchId = useRef<number | null>(null);
  const lastPost = useRef(0);

  const secure =
    typeof window !== 'undefined' &&
    (window.isSecureContext || window.location.hostname === 'localhost');
  // Tài khoản Vận chuyển: backend chỉ trả đơn của chính họ nên không cần đoán tên qua vị trí đã gửi.
  const driverOnly = usePermissions().levelOf('delivery') === 'none';
  const me = drivers.data?.find((d) => d.userId === session?.userId);
  /** Đơn của người đang dùng trang: tài khoản Vận chuyển thì backend đã lọc sẵn, người khác thì lọc theo tên đã gửi vị trí. */
  const own = useMemo(() => {
    const rows = shipments.data ?? [];
    if (driverOnly) return rows;
    if (!me) return [];
    const name = normalizeVi(me.name);
    return rows.filter((s) => normalizeVi(s.deliverer) === name);
  }, [me, driverOnly, shipments.data]);
  const mine = useMemo(() => own.filter((s) => s.status === 'shipping'), [own]);
  const doneToday = useMemo(() => {
    const today = dayjs().format('YYYY-MM-DD');
    return own
      .filter((s) => s.status === 'delivered' && s.deliveredAt?.slice(0, 10) === today)
      .sort((a, b) => (b.deliveredAt ?? '').localeCompare(a.deliveredAt ?? ''));
  }, [own]);

  // Giữ màn hình sáng khi đang chia sẻ vị trí: màn hình tắt thì trình duyệt điện thoại ngừng gửi vị trí.
  useEffect(() => {
    if (!sharing || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const request = async () => {
      try {
        lock = await navigator.wakeLock.request('screen');
      } catch {
        lock = null; // trình duyệt từ chối (pin yếu, tab ẩn): bỏ qua, vẫn chia sẻ được
      }
    };
    void request();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void request();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release();
    };
  }, [sharing]);

  const stop = useCallback(() => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
    setSharing(false);
  }, []);
  useEffect(() => stop, [stop]);

  const start = () => {
    if (!navigator.geolocation) return setError('Thiết bị này không hỗ trợ lấy vị trí.');
    setError('');
    setSharing(true);
    lastPost.current = 0;
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        setAccuracy(Math.round(pos.coords.accuracy));
        if (Date.now() - lastPost.current < SEND_EVERY_MS) return;
        lastPost.current = Date.now();
        send.mutate(
          {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          },
          {
            onSuccess: () => {
              setLastSent(new Date());
              void drivers.refetch();
            },
            onError: (e) => setError((e as Error).message),
          },
        );
      },
      (e) => {
        setError(GEO_ERRORS[e.code] ?? e.message);
        if (e.code === 1) stop();
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
    );
  };

  const orderCard = (s: Shipment) => (
    <article key={s.id} className="driver-order">
      <div className="driver-order-top">
        <b>{s.voucherNo}</b>
        <Tag className="ship-tag ship-tag-shipping">
          Đang giao{s.shippedAt ? ` ${fmtSpan(s.shippedAt)}` : ''}
        </Tag>
      </div>
      <div className="driver-order-customer">{s.customerName || 'Khách lẻ'}</div>
      <div className="driver-order-address">
        <EnvironmentOutlined /> {s.address || 'Chưa có địa chỉ giao'}
      </div>
      <details className="driver-goods">
        <summary>
          Hàng hóa: {fmtNumber(s.lines.length)} mặt hàng, tổng số lượng{' '}
          {fmtNumber(totalQuantity(s))}
        </summary>
        <ul>
          {s.lines.map((line) => (
            <li key={line.id}>
              <span>{line.itemName}</span>
              <b>
                {fmtNumber(line.quantity)} {line.unit}
              </b>
            </li>
          ))}
        </ul>
      </details>
      <div className="driver-order-actions">
        {s.phone ? (
          <a className="driver-action" href={`tel:${s.phone.replace(/[^\d+]/g, '')}`}>
            <Button size="large" block icon={<PhoneOutlined />}>
              Gọi khách
            </Button>
          </a>
        ) : null}
        {s.address ? (
          <a
            className="driver-action"
            href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(s.address)}`}
            target="_blank"
            rel="noreferrer noopener"
          >
            <Button size="large" block icon={<RightCircleOutlined />}>
              Chỉ đường
            </Button>
          </a>
        ) : null}
        <Button
          className="driver-finish"
          type="primary"
          size="large"
          block
          icon={<CheckCircleOutlined />}
          onClick={() => setFinishing({ id: s.id, deliverer: s.deliverer })}
        >
          Giao xong
        </Button>
      </div>
    </article>
  );

  return (
    <div className="page driver-page">
      <h1 className="page-title">Người giao</h1>
      <div className="driver-body">
        {!secure && (
          <Alert
            type="warning"
            showIcon
            message="Điện thoại chỉ cho lấy vị trí khi mở trang bằng địa chỉ https (hoặc localhost). Địa chỉ hiện tại là http nên không chia sẻ được."
          />
        )}
        {error && (
          <Alert type="error" showIcon message={error} closable onClose={() => setError('')} />
        )}
        <div className={`driver-share${sharing ? ' on' : ''}`}>
          <div>
            <b>{sharing ? 'Đang chia sẻ vị trí' : 'Chưa chia sẻ vị trí'}</b>
            <small>
              {sharing
                ? `Cứ ${SEND_EVERY_MS / 1000} giây gửi một lần${lastSent ? ` · gửi lúc ${dayjs(lastSent).format('HH:mm:ss')}` : ''}${accuracy !== null ? ` · sai số khoảng ${accuracy} m` : ''}. Màn hình được giữ sáng, hãy để trang này mở.`
                : 'Bật khi bắt đầu đi giao để văn phòng thấy xe của bạn trên bản đồ.'}
            </small>
          </div>
          {sharing ? (
            <Button size="large" icon={<PauseCircleOutlined />} onClick={stop}>
              Dừng
            </Button>
          ) : (
            <Button
              size="large"
              type="primary"
              icon={<EnvironmentOutlined />}
              disabled={!secure}
              onClick={start}
            >
              Chia sẻ
            </Button>
          )}
        </div>
        <div className="driver-stats">
          <div>
            <b>{me || driverOnly ? mine.length : '–'}</b>
            <span>Đang giao</span>
          </div>
          <div>
            <b>{me || driverOnly ? doneToday.length : '–'}</b>
            <span>Đã giao hôm nay</span>
          </div>
          <Button
            icon={<ReloadOutlined />}
            loading={shipments.isFetching}
            onClick={() => void shipments.refetch()}
            aria-label="Nạp lại danh sách"
          />
        </div>
        <h2 className="driver-title">Đơn đang giao của tôi</h2>
        {!me && !driverOnly && (
          <p className="map-empty">
            Bấm "Chia sẻ" một lần để hệ thống biết bạn là ai, các đơn có tên người giao trùng tên
            bạn sẽ hiện ở đây.
          </p>
        )}
        {(me || driverOnly) && mine.length === 0 && (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              me
                ? `Chưa có đơn nào ghi người giao là "${me.name}"`
                : 'Chưa có đơn nào được gán cho bạn'
            }
          />
        )}
        {mine.map(orderCard)}
        {doneToday.length > 0 && (
          <details className="driver-done">
            <summary>Đã giao hôm nay ({doneToday.length})</summary>
            {doneToday.map((s) => (
              <div key={s.id} className="driver-done-row">
                <span>
                  <b>{s.voucherNo}</b> · {s.customerName || 'Khách lẻ'}
                </span>
                <small>
                  {s.deliveredAt ? dayjs(s.deliveredAt).format('HH:mm') : ''}
                  {s.shippedAt && s.deliveredAt
                    ? ` · mất ${fmtSpan(s.shippedAt, s.deliveredAt)}`
                    : ''}
                </small>
              </div>
            ))}
          </details>
        )}
      </div>
      {finishing && (
        <ConfirmDeliveryModal
          ids={[finishing.id]}
          status="delivered"
          deliverer={finishing.deliverer}
          lockDeliverer={driverOnly}
          onClose={() => setFinishing(null)}
        />
      )}
    </div>
  );
}
