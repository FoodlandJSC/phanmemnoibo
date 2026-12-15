import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { ImportResult } from '@foodland/shared';
import { client, createApp, createUser, resetDatabase } from './helpers';

let app: NestFastifyApplication;
beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN');
  await createUser('kho@example.com', 'Foodland@123', 'WAREHOUSE');
  app = await createApp();
});
afterAll(async () => {
  await app?.close();
});
async function login(email = 'admin@example.com') {
  const api = client(app);
  expect((await api.login(email, 'Foodland@123')).status).toBe(204);
  return api;
}
type Api = Awaited<ReturnType<typeof login>>;

const rows = (...values: Record<string, string | number>[]) => values.map((v, i) => ({ row: i + 3, values: v }));
const run = async (api: Api, entity: string, data: Record<string, string | number>[], over: Record<string, unknown> = {}) => {
  const response = await api.post(`/import/${entity}`, { rows: rows(...data), updateExisting: false, dryRun: false, ...over });
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return response.body as ImportResult;
};
const list = async <T>(api: Api, path: string) => (await api.get(path)).body as T[];

type Obj = { code: string; name: string; phone: string; address: string; description: string; isCustomer: boolean; isVendor: boolean; groupCodes: string[]; isActive: boolean };

describe('nhập khách hàng, nhà cung cấp', () => {
  const file: Record<string, string | number>[] = [
    { code: '0934414060', name: 'Nhà hàng thử', address: 'Số 1', groups: 'N02 Nhà hàng Á Âu; Chợ truyền thống', phone: '0888.856.638- Bảo Anh QL: 0983.134.998 - Chị Hồng 0165 9575 999' },
    { code: 'KH-B', name: 'Khách B', groups: 'chợ truyền thống', inactive: 'TRUE' },
    { code: '', name: 'Thiếu mã' },
  ];

  it('xem trước không ghi gì; ghi thật thì thêm, tạo nhóm, báo dòng lỗi', async () => {
    const api = await login();
    const before = (await list(api, '/objects')).length;
    const preview = await run(api, 'customers', file, { dryRun: true });
    expect(preview).toMatchObject({ created: 2, updated: 0, skipped: 0 });
    expect(preview.errors).toEqual([{ row: 5, code: '', message: 'Chưa có mã.' }]);
    expect(preview.newRefs).toEqual([{ label: 'Nhóm khách hàng, nhà cung cấp', names: ['N02 Nhà hàng Á Âu', 'Chợ truyền thống'] }]);
    expect((await list(api, '/objects')).length).toBe(before);

    const done = await run(api, 'customers', file);
    expect(done).toMatchObject({ created: 2, newRefs: preview.newRefs });
    const objects = await list<Obj>(api, '/objects');
    const a = objects.find((o) => o.code === '0934414060')!;
    expect(a).toMatchObject({ isCustomer: true, isVendor: false, groupCodes: ['N02 Nhà hàng Á Âu', 'Chợ truyền thống'] });
    expect(a.phone.length).toBeLessThanOrEqual(50);
    expect(a.description).toContain('0165 9575 999');
    expect(objects.find((o) => o.code === 'KH-B')!.isActive).toBe(false);
  });

  it('nhập lại thì bỏ qua; chọn cập nhật thì chỉ sửa cột có dữ liệu; nhập NCC trùng mã thì thêm vai trò', async () => {
    const api = await login();
    expect(await run(api, 'customers', file.slice(0, 2))).toMatchObject({ created: 0, skipped: 2 });
    expect(await run(api, 'customers', [{ code: 'kh-b', address: 'Số 2' }], { updateExisting: true })).toMatchObject({ updated: 1, errors: [] });
    const vendors = await run(api, 'vendors', [{ code: 'KH-B', name: 'Tên khác', address: 'Số 3' }]);
    expect(vendors).toMatchObject({ updated: 1 });
    expect(vendors.warnings[0]!.message).toContain('thêm vai trò nhà cung cấp');
    const b = (await list<Obj>(api, '/objects')).find((o) => o.code === 'KH-B')!;
    expect(b).toMatchObject({ name: 'Khách B', address: 'Số 2', isCustomer: true, isVendor: true });
  });

  it('không có quyền thì không nhập được', async () => {
    const api = await login('kho@example.com');
    expect((await api.post('/import/customers', { rows: [], dryRun: true })).status).toBe(403);
  });
});

type Item = { id: string; code: string; name: string; unit: string; categoryCodes: string[]; warehouseCode: string; salePrice1: number; vatRate: number | null; revenueAccount: string; unitConversions: { unit: string; rate: number; salePrice1: number }[] };

describe('nhập vật tư hàng hóa', () => {
  const file: Record<string, string | number>[] = [
    { code: '8935118326310', name: 'Siro thử', type: 'Vật tư hàng hóa', groups: 'SIRO PHA CHE', unit: 'chai', warehouse: 'AA930', inventoryAccount: '1561', salePrice1: '63.000', vatRate: '10', convUnit: 'thùng', convRate: 12, convSalePrice1: 700000 },
    { code: '', name: '', convUnit: 'lốc', convRate: 6, convOperator: 'Phép nhân' },
    { code: 'DV01', name: 'Phí giao', type: 'Dịch vụ', unit: 'lần', vatRate: 'KCT' },
    { code: 'BAD', name: 'Sai tài khoản', unit: 'gói thử', inventoryAccount: '99999' },
    { code: 'DV02', name: 'Phí bốc xếp', type: 'Dịch vụ' },
  ];

  it('tạo đơn vị, nhóm, kho còn thiếu; gộp đơn vị chuyển đổi; dòng lỗi không để lại rác', async () => {
    const api = await login();
    const done = await run(api, 'items', file);
    expect(done).toMatchObject({ created: 3, skipped: 0 });
    expect(done.warnings).toEqual([{ row: 7, code: 'DV02', message: 'Dịch vụ chưa có đơn vị tính: đặt là "Lần".' }]);
    expect(done.errors).toHaveLength(1);
    expect(done.errors[0]).toMatchObject({ row: 6, code: 'BAD' });
    // Đơn vị "gói thử" chỉ dùng ở dòng lỗi nên không được tạo.
    expect((await list<{ name: string }>(api, '/catalog/units')).map((u) => u.name)).not.toContain('gói thử');
    expect(done.newRefs.find((r) => r.label === 'Kho')!.names).toEqual(['AA930']);
    const siro = (await list<Item>(api, '/items')).find((i) => i.code === '8935118326310')!;
    expect(siro).toMatchObject({ unit: 'chai', categoryCodes: ['SIRO PHA CHE'], warehouseCode: 'AA930', salePrice1: 63000, vatRate: 10, revenueAccount: '5111' });
    expect(siro.unitConversions.map((u) => [u.unit, u.rate])).toEqual(expect.arrayContaining([['thùng', 12], ['lốc', 6]]));
  });

  it('cập nhật giá không làm mất dữ liệu khác', async () => {
    const api = await login();
    expect(await run(api, 'items', [{ code: '8935118326310', salePrice1: 65000 }], { updateExisting: true })).toMatchObject({ updated: 1, errors: [] });
    const siro = (await list<Item>(api, '/items')).find((i) => i.code === '8935118326310')!;
    expect(siro).toMatchObject({ name: 'Siro thử', salePrice1: 65000, vatRate: 10, warehouseCode: 'AA930' });
    expect(siro.unitConversions).toHaveLength(2);
  });
});

type Line = { itemCode: string; warehouseCode: string; unit: string; quantity: number; value: number; vatAmount: number; lotNo: string; expiryDate: string | null };

describe('nhập tồn kho đầu kỳ', () => {
  const extra = async (api: Api) => ({ performerId: (await list<{ id: string }>(api, '/objects'))[0]!.id, receiptDate: '2025-12-31' });
  const file: Record<string, string | number>[] = [
    { code: '', warehouse: 'AA930 (1)' },
    { code: '8935118326310', warehouse: 'AA930', quantity: 24, value: 1200000, lotNo: 'L1', expiryDate: '31/12/2027' },
    { code: '8935118326310', warehouse: 'aa930', unit: 'Thùng', quantity: 2, value: 1100000 },
    { code: '8935118326310', quantity: 0, value: -3 },
    { code: 'KHONG-CO', quantity: 1, value: 1 },
    { code: 'DV01', quantity: 1, value: 1 },
  ];

  it('thêm lô đầu kỳ, báo dòng không hợp lệ; nhập lại không nhân đôi', async () => {
    const api = await login();
    const over = await extra(api);
    const preview = await run(api, 'opening-stock', file, { ...over, dryRun: true });
    expect(preview).toMatchObject({ created: 2, skipped: 1 });
    expect(preview.errors.map((e) => e.code)).toEqual(['KHONG-CO', 'DV01']);
    expect(await list(api, '/opening/stock-lines')).toHaveLength(0);

    await run(api, 'opening-stock', file, over);
    const lines = await list<Line>(api, '/opening/stock-lines');
    expect(lines).toHaveLength(2);
    expect(lines.find((l) => l.lotNo === 'L1')).toMatchObject({ warehouseCode: 'AA930', unit: 'chai', quantity: 24, value: 1200000, vatAmount: 120000, expiryDate: '2027-12-31' });
    // Giá vốn lô gồm thuế (thuế suất 10% của mặt hàng); đối chiếu với TK kho vẫn theo giá chưa thuế.
    const lots = await list<{ lotNo: string; unitCost: number; costBeforeTax: number; costTax: number }>(api, '/stock/lots?itemCode=8935118326310');
    expect(lots.find((l) => l.lotNo === 'L1')).toMatchObject({ unitCost: 55000, costBeforeTax: 50000, costTax: 5000 });
    await api.put('/opening/accounts/1561', { debit: 2300000, credit: 0 });
    expect((await api.get('/opening/check')).body.stock).toEqual([]);
    expect(lines.find((l) => l.unit === 'thùng')).toMatchObject({ quantity: 2, value: 1100000 });

    expect(await run(api, 'opening-stock', file, over)).toMatchObject({ created: 0, updated: 0 });
    expect(await list(api, '/opening/stock-lines')).toHaveLength(2);

    const changed = await run(api, 'opening-stock', [{ code: '8935118326310', warehouse: 'AA930', quantity: 30, value: 1500000, lotNo: 'L1', expiryDate: '2027-12-31' }], { ...over, updateExisting: true });
    expect(changed).toMatchObject({ updated: 1, errors: [] });
    const after = await list<Line>(api, '/opening/stock-lines');
    expect(after).toHaveLength(2);
    expect(after.find((l) => l.lotNo === 'L1')).toMatchObject({ quantity: 30, value: 1500000, vatAmount: 150000 });

    // File đã gồm thuế thì tách thuế ra; thuế suất ghi trong file được ưu tiên.
    await run(api, 'opening-stock', [{ code: '8935118326310', warehouse: 'AA930', quantity: 1, value: 108000, lotNo: 'L2', vatRate: '8%' }], { ...over, valuesIncludeVat: true });
    expect((await list<Line>(api, '/opening/stock-lines')).find((l) => l.lotNo === 'L2')).toMatchObject({ value: 100000, vatAmount: 8000 });
  });
});
