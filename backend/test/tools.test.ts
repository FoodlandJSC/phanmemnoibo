import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { client, createApp, createUser, resetDatabase } from './helpers';

let app: NestFastifyApplication;
beforeAll(async () => {
  await resetDatabase();
  await createUser('admin@example.com', 'Foodland@123', 'ADMIN');
  app = await createApp();
  const api = await login();
  await api.post('/catalog/departments', { code: 'BH', name: 'Bán hàng', parentId: null, description: '', isActive: true });
});
afterAll(async () => {
  await app?.close();
});
async function login() {
  const api = client(app);
  expect((await api.login('admin@example.com', 'Foodland@123')).status).toBe(204);
  return api;
}
const tool = (over: Record<string, unknown> = {}) => ({
  voucherNo: 'GTCC00219', recordDate: '2026-10-05', code: 'CC01', name: 'Kệ', typeId: null, groupName: '', reason: '', unit: 'cái', quantity: 4, unitPrice: 300_000, amount: 1_200_000, periods: 4, periodAmount: 300_000,
  pendingAccount: '242', stopAllocation: false, usages: [{ id: 'u', departmentCode: 'BH', departmentName: 'Bán hàng', quantity: 4 }],
  allocations: [{ id: 'a', objectCode: 'BH', objectName: 'Bán hàng', rate: 100, expenseAccount: '6421', expenseItem: '' }], descriptions: [], sources: [], isOpening: false, openingAllocated: 0, openingRemainingPeriods: 0, ...over,
});
async function allocate(api: Awaited<ReturnType<typeof login>>, month: number, date: string) {
  const no = (await api.get('/tool-allocations/next-no')).body.no as string;
  const proposal = (await api.get(`/tool-allocations/propose?month=${month}&year=2026`)).body as { items: Record<string, unknown>[]; distributions: unknown[] };
  return api.post('/tool-allocations', { voucherNo: no, month, year: 2026, description: `Phân bổ tháng ${month}`, postingDate: date, voucherDate: date, referenceNote: '', ...proposal });
}

describe('công cụ dụng cụ', () => {
  it('loại CCDC, ghi tăng, số kế tiếp, trùng mã, đầu kỳ, hàng loạt', async () => {
    const api = await login();
    expect((await api.post('/catalog/tool-types', { code: 'KE', name: 'Kệ, giá', parentId: null, description: '', isActive: true })).status).toBe(201);
    expect((await api.get('/tools/next-no')).body.no).toBe('GTCC00219');
    const made = await api.post('/tools', tool({ typeId: 'KE' }));
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({ voucherNo: 'GTCC00219', code: 'CC01', typeId: 'KE', pendingAccount: '242' });
    expect((await api.post('/tools', tool({ voucherNo: 'GTCC00220' }))).status).toBe(409);
    expect((await api.del('/catalog/tool-types/KE')).status).toBe(409);
    const opening = { code: 'DK1', voucherNo: 'OPN', isOpening: true, openingAllocated: 1_200_000, openingRemainingPeriods: 0 };
    expect((await api.post('/tools', tool(opening))).body.voucherNo).toBe('OPN');
    expect((await api.post('/tools', tool({ ...opening, code: 'DK2' }))).body.voucherNo).toBe('OPN-2');
    expect((await api.post('/tools/next-codes', { count: 2, codes: ['CCDC00003'], voucherNos: [] })).body).toEqual({ codes: ['CCDC00004', 'CCDC00005'], voucherNos: ['GTCC00220', 'GTCC00221'] });
    // Một dòng sai thì cả lô không vào.
    const bulk = await api.post('/tools/bulk', { rows: [tool({ code: 'L1', voucherNo: 'GTCC00230' }), tool({ code: 'CC01', voucherNo: 'GTCC00231' })] });
    expect(bulk.status).toBe(400);
    expect(bulk.body.message).toContain('Dòng 2');
    expect((await api.get('/tools')).body).toHaveLength(3);
    expect((await api.get('/tools/source-lines?kind=directPurchase&from=2026-01-01&to=2026-12-31')).status).toBe(200);
    expect((await api.get('/tools/source-lines?kind=otherIssue&from=2026-01-01&to=2026-12-31')).status).toBe(200);
    expect((await api.get('/tools/source-vouchers?from=2026-01-01&to=2026-12-31')).status).toBe(200);
  });

  it('phân bổ, ghi giảm, phân bổ tiếp phần giảm, kiểm kê', async () => {
    const api = await login();
    const id = ((await api.get('/tools')).body as { id: string; code: string }[]).find((t) => t.code === 'CC01')!.id;
    const first = await allocate(api, 10, '2026-10-31');
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ voucherNo: 'PBCC00059', items: [{ toolId: id, code: 'CC01', typeName: 'Kệ, giá', amountInUse: 300_000, decreasedValue: 0 }] });
    expect((await allocate(api, 10, '2026-10-31')).status).toBe(409);
    expect((await api.get('/tool-allocations/by-period?month=10&year=2026')).body.voucher.voucherNo).toBe('PBCC00059');

    const candidates = (await api.get('/tool-decreases/candidates')).body as { toolId: string; quantityInUse: number; toolRemaining: number }[];
    expect(candidates.find((c) => c.toolId === id)).toMatchObject({ quantityInUse: 4, toolRemaining: 900_000 });
    const decrease = await api.post('/tool-decreases', { voucherNo: 'GGCC00052', voucherDate: '2026-11-10', reason: 'disposal', referenceNote: '', stocktakeId: null, lines: [{ id: '', toolId: id, code: 'CC01', departmentCode: 'BH', quantity: 1 }] });
    expect(decrease.status).toBe(201);
    expect(decrease.body.lines[0]).toMatchObject({ quantityInUse: 4, remainingValue: 225_000, departmentName: 'Bán hàng' });
    expect((await api.del(`/tools/${id}`)).status).toBe(409);

    const second = await allocate(api, 11, '2026-11-30');
    expect(second.body.items[0]).toMatchObject({ amountInUse: 225_000, decreasedValue: 225_000 });
    // Phần ghi giảm đã vào phân bổ thì không sửa, xóa được phiếu ghi giảm.
    expect((await api.del(`/tool-decreases/${decrease.body.id}`)).status).toBe(409);
    expect((await api.del(`/tool-allocations/${second.body.id}`)).status).toBe(204);

    const lines = (await api.get('/tool-stocktakes/propose?countDate=2026-11-30')).body as { code: string; bookQuantity: number }[];
    expect(lines.find((l) => l.code === 'CC01')!.bookQuantity).toBe(3);
    const count = await api.post('/tool-stocktakes', { voucherNo: 'KKCC00001', voucherDate: '2026-11-30', voucherTime: '17:00:00', countDate: '2026-11-30', purpose: 'Cuối tháng', referenceNote: '', members: [], conclusion: '', handled: false, lines: lines.map((l) => ({ ...l, action: 'none' })) });
    expect(count.status).toBe(201);
    expect(count.body.lines).toHaveLength(lines.length);
    expect((await api.del(`/tool-stocktakes/${count.body.id}`)).status).toBe(204);
    expect((await api.del(`/tool-decreases/${decrease.body.id}`)).status).toBe(204);
  });
});
