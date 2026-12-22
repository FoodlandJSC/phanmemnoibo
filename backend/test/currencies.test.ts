import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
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
const reading = { prefix: '', name: 'đô la Mỹ', separator: 'phẩy', subUnit: 'cent', ratio: 100, suffix: 'chẵn' };
const cur = (over: Record<string, unknown> = {}) => ({
  code: 'XYZ', name: 'Đồng thử', operator: '*', cashAccount: '', bankAccount: '', readingVi: reading, readingEn: reading,
  denominations: [{ value: 100, note: '' }],
  rates: [{ buy: 24000, sell: 24300, effectiveDate: '2026-12-01', note: '' }],
  isActive: true, ...over,
});

describe('loại tiền và tỷ giá', () => {
  it('thêm, đọc, sửa tỷ giá, ngừng theo dõi, xóa; kiểm tra dữ liệu', async () => {
    const api = await login();
    expect((await api.post('/currencies', cur({ code: 'us' }))).status).toBe(400);
    expect((await api.post('/currencies', cur({ rates: [{ buy: 0, sell: 1, effectiveDate: '2026-12-01', note: '' }] }))).status).toBe(400);
    expect((await api.post('/currencies', cur({ cashAccount: '99999' }))).status).toBe(400);

    const created = await api.post('/currencies', cur());
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ id: 'XYZ', code: 'XYZ', operator: '*', isActive: true });
    expect(created.body.rates).toHaveLength(1);
    expect(created.body.rates[0]).toMatchObject({ buy: 24000, sell: 24300, effectiveDate: '2026-12-01' });
    expect((await api.post('/currencies', cur())).status).toBe(409);

    const dup = await api.put('/currencies/XYZ', cur({ rates: [{ buy: 1, sell: 1, effectiveDate: '2026-12-01' }, { buy: 2, sell: 2, effectiveDate: '2026-12-01' }] }));
    expect(dup.status).toBe(400);
    const updated = await api.put('/currencies/XYZ', cur({ rates: [{ buy: 24100, sell: 24400, effectiveDate: '2026-12-10' }, { buy: 24000, sell: 24300, effectiveDate: '2026-12-01' }] }));
    expect(updated.status).toBe(200);
    expect(updated.body.rates.map((r: { effectiveDate: string }) => r.effectiveDate)).toEqual(['2026-12-10', '2026-12-01']);
    expect((await api.put('/currencies/XYZ', cur({ code: 'ABC' }))).status).toBe(400);

    expect((await api.put('/currencies/XYZ/active', { isActive: false })).status).toBe(204);
    expect(((await api.get('/currencies')).body as { code: string; isActive: boolean }[]).find((c) => c.code === 'XYZ')!.isActive).toBe(false);
    expect((await api.del('/currencies/XYZ')).status).toBe(204);
    expect((await api.del('/currencies/XYZ')).status).toBe(404);
  });

  it('VND là đồng tiền hạch toán: không xóa, không ngừng theo dõi, tỷ giá luôn 1', async () => {
    const api = await login();
    const vnd = ((await api.get('/currencies')).body as { code: string; rates: { buy: number }[] }[]).find((c) => c.code === 'VND')!;
    expect(vnd.rates[0]!.buy).toBe(1);
    expect((await api.del('/currencies/VND')).status).toBe(400);
    expect((await api.put('/currencies/VND/active', { isActive: false })).status).toBe(400);
  });
});
