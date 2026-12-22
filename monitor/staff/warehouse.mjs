// Công việc của thủ kho và người giao ảo: lấy hàng cho đơn mới lập, đưa lên xe, chạy tới từng khách (gửi vị trí về bản đồ), giao xong.
import { chance, pick, today } from './util.mjs';

/** Kho xuất phát của người giao ảo (tạm đặt giữa Hà Nội). */
const DEPOT = { latitude: 21.0285, longitude: 105.8542 };
const PICK_PER_ROUND = 6;
const TRIP_ORDERS = 3;
const SEND_EVERY_MS = 15_000;

const pad = (n) => String(n).padStart(2, '0');
const clock = () => {
  const d = new Date();
  return `${today()}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Khoảng cách gần đúng giữa hai điểm, km. */
function km(a, b) {
  const R = 6371;
  const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export class WarehouseStaff {
  constructor(worker) {
    this.w = worker;
    this.position = { ...DEPOT };
  }

  async prepare() {
    const w = this.w;
    this.userId = (await w.get('Xem tài khoản đang dùng', '/auth/session')).data.userId;
    // Gửi một vị trí đầu tiên để hệ thống biết tên người giao (tên hiển thị trên bản đồ và ghi vào đơn).
    await this.send(this.position);
    const me = (await w.get('Xem người giao đang chia sẻ vị trí', '/delivery/drivers')).data.find((d) => d.userId === this.userId);
    this.name = me?.name ?? 'Người giao ảo';
  }

  send(position) {
    return this.w.post('Gửi vị trí người giao', '/delivery/location', { ...position, accuracy: 8 + Math.round(Math.random() * 12) });
  }

  async step() {
    const w = this.w;
    await w.think('Xem đơn mới cần lấy hàng', 10, 30);
    const all = (await w.get('Xem đơn đi giao', '/delivery/shipments')).data;
    // Chỉ lo đơn lập trong ngày; đơn nhập từ MISA cũ để nguyên.
    const fresh = all.filter((s) => s.voucherDate >= today());

    const toPick = fresh.filter((s) => s.status === 'pending' && s.issued).slice(0, PICK_PER_ROUND);
    for (const s of toPick) {
      await w.think(`Lấy hàng đơn ${s.voucherNo}`, 60, 240);
      await w.post('Kho đã lấy hàng', '/delivery/confirm', { ids: [s.id], status: 'ready', at: clock() });
      w.count('Đơn đã lấy hàng');
      w.note(`Kho đã lấy hàng đơn ${s.voucherNo}`);
    }

    const waiting = fresh.filter((s) => s.status === 'ready' || toPick.some((p) => p.id === s.id)).slice(0, TRIP_ORDERS);
    if (!waiting.length) return;
    await w.think(`Xếp ${waiting.length} đơn lên xe`, 60, 180);
    for (const s of waiting) await w.post('Bắt đầu giao', '/delivery/confirm', { ids: [s.id], status: 'shipping', at: clock(), deliverer: this.name, vehicle: chance(0.3) ? 'car' : 'motorbike' });
    w.note(`${this.name} lên xe giao ${waiting.length} đơn: ${waiting.map((s) => s.voucherNo).join(', ')}`);

    const geo = (await w.post('Tra vị trí các đơn', '/delivery/geo', { items: waiting.filter((s) => s.address).map((s) => ({ id: s.id, address: s.address })) })).data;
    // Địa chỉ mới được tra nền, mỗi địa chỉ khoảng một giây: chờ một lúc cho bản đồ có điểm đến.
    let points = geo.points;
    for (let i = 0; i < 8 && geo.pending > 0; i++) {
      await w.sleep(w.scaled(6000));
      const again = (await w.post('Tra vị trí các đơn', '/delivery/geo', { items: waiting.filter((s) => s.address).map((s) => ({ id: s.id, address: s.address })) })).data;
      points = again.points;
      if (again.pending === 0) break;
    }

    for (const s of waiting) {
      const target = points[s.id];
      await w.think(`Đang giao đơn ${s.voucherNo}`, 1, 2);
      if (target) await this.drive(target, s);
      else await w.sleep(w.scaled((3 + Math.random() * 6) * 60_000));
      await w.think(`Giao hàng cho khách ${s.customerName}`, 60, 180);
      await w.post('Giao xong', '/delivery/confirm', { ids: [s.id], status: 'delivered', at: clock(), deliverer: this.name, note: chance(0.2) ? 'Khách nhận đủ hàng' : '' });
      w.count('Đơn đã giao');
      w.note(`Giao xong đơn ${s.voucherNo} cho ${s.customerName}`);
    }
    // Về kho.
    this.position = { ...DEPOT };
    await this.send(this.position);
  }

  /** Chạy từ vị trí hiện tại tới điểm giao, cứ 15 giây gửi một vị trí. Đường dài vẫn chỉ mất 5 đến 12 phút để dễ theo dõi. */
  async drive(target, s) {
    const w = this.w;
    const from = this.position;
    const minutes = Math.min(12, Math.max(5, km(from, target) / 4));
    const steps = Math.max(2, Math.round((minutes * 60_000) / SEND_EVERY_MS));
    for (let i = 1; i <= steps; i++) {
      w.setTask('working', `Đang chạy tới khách đơn ${s.voucherNo} (${i}/${steps})`);
      await w.sleep(w.scaled(SEND_EVERY_MS));
      const t = i / steps;
      // Nhích ngang một chút cho đường đi không thẳng tuyệt đối.
      const wobble = (Math.random() - 0.5) * 0.0015;
      this.position = { latitude: from.latitude + (target.latitude - from.latitude) * t + wobble, longitude: from.longitude + (target.longitude - from.longitude) * t + wobble };
      await this.send(this.position);
    }
    this.position = { latitude: target.latitude, longitude: target.longitude };
    await this.send(this.position);
  }
}
