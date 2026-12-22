import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { guessProvince, regionOfProvince } from '@foodland/shared';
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

const customer = (over: Record<string, unknown> = {}) => ({ code: 'KH001', name: 'Khách A', isCustomer: true, ...over });

describe('tỉnh và vùng miền của khách hàng', () => {
  it('đoán tỉnh từ địa chỉ, suy ra vùng miền', () => {
    expect(guessProvince('Số 91 Phố Chùa Láng - Cầu Giấy - Hà Nội')).toBe('Hà Nội');
    expect(guessProvince('Ngã ba đường 188-Thị Trấn Mạo Khê-Đông Triều- Quảng Ninh')).toBe('Quảng Ninh');
    expect(guessProvince('Phường Phú Thọ, Quận 11, TP. HCM')).toBe('Hồ Chí Minh');
    expect(guessProvince('30 Võ Nguyên Giáp - tp Nam Định - HN')).toBe('Nam Định');
    expect(guessProvince('63/7 Quang Trung - Nha Trang')).toBe('Khánh Hòa');
    expect(guessProvince('Số 5 phố ABC')).toBeNull();
    expect(regionOfProvince('TP HCM')).toBe('Miền Nam');
    expect(regionOfProvince('Quảng Ninh')).toBe('Miền Bắc');
    expect(regionOfProvince('Đà Nẵng')).toBe('Miền Trung');
  });

  it('thêm khách hàng bắt buộc có tỉnh; không chọn thì lấy từ địa chỉ; không có cả hai thì báo lỗi', async () => {
    const api = client(app);
    await api.login('admin@example.com', 'Foodland@123');
    const none = await api.post('/objects', customer({ address: 'Số 5 phố ABC' }));
    expect(none.status).toBe(400);
    expect(none.body.message).toContain('Tỉnh/TP');

    const fromAddress = await api.post('/objects', customer({ address: '12 Hoàng Hoa Thám, Ba Đình, Hà Nội' }));
    expect(fromAddress.status).toBe(201);
    expect(fromAddress.body).toMatchObject({ province: 'Hà Nội', region: 'Miền Bắc' });

    const typed = await api.post('/objects', customer({ code: 'KH002', province: 'TP HCM' }));
    expect(typed.status).toBe(201);
    expect(typed.body).toMatchObject({ province: 'Hồ Chí Minh', region: 'Miền Nam' });

    const keepRegion = await api.post('/objects', customer({ code: 'KH003', province: 'Hà Nội', region: 'Miền Nam' }));
    expect(keepRegion.body.region).toBe('Miền Nam');
  });

  it('nhà cung cấp không bắt buộc tỉnh', async () => {
    const api = client(app);
    await api.login('admin@example.com', 'Foodland@123');
    const vendor = await api.post('/objects', { code: 'NCC001', name: 'NCC', isVendor: true });
    expect(vendor.status).toBe(201);
  });
});
