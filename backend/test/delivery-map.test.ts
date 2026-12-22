import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { candidatesOf, cleanAddress, sameProvince } from '../src/modules/delivery/geocode.service';
import { client, createApp, createUser, resetDatabase } from './helpers';

let app: NestFastifyApplication;
beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN');
  app = await createApp();
});
afterAll(async () => {
  await app?.close();
});
async function login() {
  const api = client(app);
  expect((await api.login('admin@example.com', 'Foodland@123')).status).toBe(204);
  return api;
}

describe('địa chỉ gửi đi tra tọa độ', () => {
  it('bỏ số điện thoại, ghi chú trong ngoặc, người liên hệ', () => {
    const cleaned = cleanAddress('Đặng Cầu, Thành Phố Hưng Yên ( Gửi xe ngõ 286 Nguyễn Xiển -sdt 0983622579/0982657178 trước 12h)');
    expect(cleaned).toBe('Đặng Cầu, Thành Phố Hưng Yên');
    expect(cleanAddress('Số 5 Lê Lợi, Hà Nội, LH: Ms Trang 0969945927')).toBe('Số 5 Lê Lợi, Hà Nội');
    expect(cleanAddress('12 Trần Phú 0912345678')).not.toMatch(/\d{8}/);
  });

  it('thử từ đầy đủ đến thô, cuối cùng chỉ còn tỉnh', () => {
    const list = candidatesOf('35 Ngõ 12, Phường Trúc Bạch, Quận Ba Đình, Hà Nội');
    expect(list.map((c) => c.precision)).toEqual(['exact', 'area', 'area', 'province']);
    expect(list[0]!.text).toBe('35 Ngõ 12, Phường Trúc Bạch, Quận Ba Đình, Hà Nội');
    expect(list[1]!.text).toBe('Phường Trúc Bạch, Quận Ba Đình, Hà Nội');
    expect(list.at(-1)!.text).toBe('Hà Nội');
    expect(candidatesOf('')).toEqual([]);
  });
});

describe('kết quả tra phải đúng tỉnh ghi trong địa chỉ', () => {
  it('so tên tỉnh bỏ qua tiền tố và dấu', () => {
    expect(sameProvince('Hà Nội', 'Phố Chợ Đầm, Hai Bà Trưng, Hà Nội, Việt Nam')).toBe(true);
    expect(sameProvince('TP. Hồ Chí Minh', '1 Lê Lợi, Quận 1, Thành phố Hồ Chí Minh, Việt Nam')).toBe(true);
    expect(sameProvince('Hải Dương', 'Chợ Đầm, Quận 1, Thành phố Hồ Chí Minh, Việt Nam')).toBe(false);
  });
});

describe('bản đồ giao hàng', () => {
  it('tra tọa độ tắt khi kiểm thử: không gửi gì ra ngoài, đơn không có vị trí', async () => {
    const api = await login();
    const res = await api.post('/delivery/geo', { items: [{ id: '1', address: '12 Lê Lợi, Hà Nội' }] });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ points: {}, pending: 0, disabled: true });
    expect((await api.post('/delivery/geo', { items: [{ id: 'abc', address: 'x' }] })).status).toBe(400);
  });

  it('người giao gửi vị trí, bản đồ thấy vị trí mới nhất; tọa độ sai bị từ chối', async () => {
    const api = await login();
    expect((await api.post('/delivery/location', { latitude: 21.0285, longitude: 105.8542, accuracy: 12 })).status).toBe(204);
    expect((await api.post('/delivery/location', { latitude: 21.03, longitude: 105.86, accuracy: null })).status).toBe(204);
    const drivers = (await api.get('/delivery/drivers')).body as { name: string; latitude: number; accuracy: number | null }[];
    expect(drivers).toHaveLength(1);
    expect(drivers[0]).toMatchObject({ latitude: 21.03, accuracy: null, vehicle: 'motorbike' });
    // Chọn ô tô thì nhớ; lần gửi sau không nói phương tiện thì giữ nguyên.
    expect((await api.post('/delivery/location', { vehicle: 'car', latitude: 21.04, longitude: 105.86 })).status).toBe(204);
    expect((await api.post('/delivery/location', { latitude: 21.05, longitude: 105.86 })).status).toBe(204);
    expect(((await api.get('/delivery/drivers')).body as { vehicle: string }[])[0]?.vehicle).toBe('car');
    expect((await api.post('/delivery/location', { vehicle: 'tau', latitude: 21, longitude: 105 })).status).toBe(400);
    expect((await api.post('/delivery/location', { latitude: 200, longitude: 105 })).status).toBe(400);
  });
});
