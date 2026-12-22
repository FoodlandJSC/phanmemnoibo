import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { client, createApp, createUser, resetDatabase } from './helpers';

let app: NestFastifyApplication;
beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN');
  await createUser('ban@example.com', 'Foodland@123', 'SALES');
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

describe('hệ thống tài khoản', () => {
  const acc = (over: Record<string, unknown> = {}) => ({ code: '1561', name: 'Giá mua hàng hóa', parentId: '156', isActive: true, description: '', nature: 'debit', tracking: {}, ...over });

  it('có sẵn hệ thống tài khoản mẫu; thêm, sửa, ngừng theo dõi; cha phải có thật, không vòng', async () => {
    const api = await login();
    const list = (await api.get('/accounts')).body as { code: string; parentId: string | null }[];
    expect(list.length).toBeGreaterThan(100);
    expect(list.find((a) => a.code === '1111')!.parentId).toBe('111');

    const created = await api.post('/accounts', acc({ code: '15611', name: 'Mới', parentId: '1561' }));
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ id: '15611', parentId: '1561', nature: 'debit' });
    expect((await api.post('/accounts', acc({ code: '15611' }))).status).toBe(409);
    expect((await api.post('/accounts', acc({ code: '9999', parentId: 'KHONGCO' }))).status).toBe(400);
    expect((await api.put('/accounts/156', acc({ code: '156', name: 'Hàng hóa', parentId: '15611' }))).body.message).toBe('Không thể đặt tài khoản vào chính nó hoặc tài khoản con của nó.');
    expect((await api.put('/accounts/15611/active', { isActive: false })).status).toBe(204);
    expect((await api.put('/accounts/15611', acc({ code: '15612', name: 'Mới', parentId: '1561' }))).status).toBe(200);
    expect((await api.del('/accounts/1561')).status).toBe(409); // còn tài khoản con (15612)
    expect((await api.del('/accounts/15612')).status).toBe(204);
  });

  it('tài khoản đang được kho dùng thì không xóa, không đổi số', async () => {
    const api = await login();
    expect((await api.post('/warehouses', { code: 'K1', name: 'Kho 1', inventoryAccount: '1561' })).status).toBe(201);
    expect((await api.del('/accounts/1561')).status).toBe(409);
    expect((await api.put('/accounts/1561', acc({ code: '1561A' }))).status).toBe(400);
  });

  it('người không có quyền danh mục kế toán không sửa được', async () => {
    const ban = await login('ban@example.com');
    expect((await ban.get('/accounts')).status).toBe(200);
    expect((await ban.post('/accounts', acc({ code: '77777' }))).status).toBe(403);
  });
});

describe('kho', () => {
  it('thêm, sửa, ngừng theo dõi, xóa; kiểm tra mã trùng và tài khoản kho', async () => {
    const api = await login();
    const w = (over: Record<string, unknown> = {}) => ({ code: 'K2', name: 'Kho 2', inventoryAccount: '156', address: 'Hà Nội', isActive: true, ...over });
    const created = await api.post('/warehouses', w());
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ code: 'K2', inventoryAccount: '156', address: 'Hà Nội' });
    expect((await api.post('/warehouses', w({ code: 'k2' }))).status).toBe(409);
    expect((await api.post('/warehouses', w({ code: 'K3', inventoryAccount: '000' }))).status).toBe(400);
    expect((await api.put(`/warehouses/${created.body.id}`, w({ name: 'Kho hai' }))).body.name).toBe('Kho hai');
    expect((await api.put(`/warehouses/${created.body.id}/active`, { isActive: false })).status).toBe(204);
    expect(((await api.get('/warehouses')).body as { id: string; isActive: boolean }[]).find((x) => x.id === created.body.id)!.isActive).toBe(false);
    expect((await api.del(`/warehouses/${created.body.id}`)).status).toBe(204);
  });
});

describe('vật tư hàng hóa', () => {
  const item = (over: Record<string, unknown> = {}) => ({
    code: 'VT00001', name: 'Thịt bò', type: 'goods', unit: 'kg', categoryCodes: [], warehouseCode: 'K1', inventoryAccount: '1561', revenueAccount: '5111',
    expenseAccount: '632', purchasePrice: 100_000, salePrice1: 150_000, salePrice2: 140_000, vatRate: 8, minStock: 5, ...over,
  });

  it('thêm vật tư đủ giá, đơn vị chuyển đổi, bậc chiết khấu; đọc lại đúng', async () => {
    const api = await login();
    for (const name of ['kg', 'thùng', 'USD-túi']) await api.post('/catalog/units', { name, description: '', isActive: true });
    await api.post('/catalog/item-categories', { code: 'NH1', name: 'Thịt', parentId: null, isActive: true });
    const created = await api.post('/items', item({
      categoryCodes: ['NH1'],
      unitConversions: [{ unit: 'thùng', rate: 10, operator: '*', salePrice1: 1_400_000, salePrice2: 0, salePrice3: 0, fixedSalePrice: 0 }],
      otherPurchasePrices: [{ currencyCode: 'USD', unit: 'kg', price: 5 }],
      hasDiscount: true,
      discountTiers: [{ fromQuantity: 10, toQuantity: 49, rate: 2 }],
      specCodes: [{ index: 1, enabled: true, label: 'Lô', allowDuplicate: false }],
      trackSpec: true,
      origin: 'Úc',
      image: 'data:image/png;base64,AAAA',
    }));
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      code: 'VT00001', unit: 'kg', warehouseCode: 'K1', purchasePrice: 100_000, salePrice1: 150_000, salePrice2: 140_000, vatRate: 8, origin: 'Úc', hasDiscount: true,
      categoryCodes: ['NH1'], trackSpec: true, hasImage: true, minStock: 5,
    });
    expect(created.body.unitConversions).toEqual([expect.objectContaining({ unit: 'thùng', rate: 10, operator: '*', salePrice1: 1_400_000 })]);
    expect(created.body.discountTiers).toEqual([expect.objectContaining({ fromQuantity: 10, toQuantity: 49, rate: 2 })]);
    expect(created.body.otherPurchasePrices).toEqual([expect.objectContaining({ currencyCode: 'USD', unit: 'kg', price: 5 })]);
    const row = ((await api.get('/items')).body as Record<string, unknown>[])[0]!;
    expect(row).toMatchObject({ code: 'VT00001', stockQuantity: 0, lastPurchase: null });
    expect((await api.get('/items/next-code')).body.code).toBe('VT00002');
    // Ảnh tải riêng; lưu mà không gửi ảnh thì giữ nguyên, gửi rỗng thì xóa.
    const image = async () => (await api.get(`/items/${created.body.id}/image`)).body.image;
    expect(await image()).toBe('data:image/png;base64,AAAA');
    const withoutImage = item({ code: 'VT00001' });
    expect((await api.put(`/items/${created.body.id}`, { ...withoutImage, categoryCodes: ['NH1'] })).body.hasImage).toBe(true);
    expect(await image()).toBe('data:image/png;base64,AAAA');
    expect((await api.put(`/items/${created.body.id}`, { ...withoutImage, categoryCodes: ['NH1'], image: '' })).body.hasImage).toBe(false);
  });

  it('kiểm tra mã trùng, đơn vị chuyển đổi, tài khoản, nhóm, kho', async () => {
    const api = await login();
    expect((await api.post('/items', item())).status).toBe(409);
    expect((await api.post('/items', item({ code: 'V2', unitConversions: [{ unit: 'kg', rate: 1 }] }))).body.message).toBe('Đơn vị chuyển đổi phải khác đơn vị tính chính.');
    expect((await api.post('/items', item({ code: 'V3', unitConversions: [{ unit: 'thùng', rate: 0 }] }))).body.message).toBe('Tỷ lệ chuyển đổi phải lớn hơn 0.');
    expect((await api.post('/items', item({ code: 'V4', unit: 'không-có' }))).body.message).toContain('Đơn vị tính không còn tồn tại');
    expect((await api.post('/items', item({ code: 'V5', revenueAccount: '0000' }))).body.message).toContain('Tài khoản không có');
    expect((await api.post('/items', item({ code: 'V6', categoryCodes: ['XX'] }))).body.message).toContain('Nhóm vật tư không còn');
    expect((await api.post('/items', item({ code: 'V7', warehouseCode: 'KHONG' }))).status).toBe(400);
  });

  it('sửa bỏ đơn vị chuyển đổi; đơn vị đang dùng không xóa/đổi tên; nhóm có vật tư không xóa; xóa vật tư', async () => {
    const api = await login();
    const list = (await api.get('/items')).body as { id: string }[];
    const id = list[0]!.id;
    expect((await api.del('/catalog/units/kg')).status).toBe(409);
    expect((await api.del('/catalog/item-categories/NH1')).status).toBe(409);
    const edited = await api.put(`/items/${id}`, item({ salePrice1: 160_000, unitConversions: [], otherPurchasePrices: [], categoryCodes: [] }));
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({ salePrice1: 160_000, unitConversions: [], otherPurchasePrices: [] });
    expect((await api.del('/catalog/item-categories/NH1')).status).toBe(204);
    expect((await api.del(`/items/${id}`)).status).toBe(204);
    expect((await api.del('/catalog/units/kg')).status).toBe(204);
  });

  it('thêm nhóm kèm thành viên là vật tư', async () => {
    const api = await login();
    await api.post('/catalog/units', { name: 'cái', description: '', isActive: true });
    const a = (await api.post('/items', item({ code: 'M1', unit: 'cái' }))).body;
    expect((await api.post('/catalog/item-categories', { code: 'NH2', name: 'Nhóm 2', parentId: null, isActive: true, memberIds: [a.id] })).status).toBe(201);
    expect(((await api.get('/items')).body as { code: string; categoryCodes: string[] }[]).find((i) => i.code === 'M1')!.categoryCodes).toContain('NH2');
  });
});
