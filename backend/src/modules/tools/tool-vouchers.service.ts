import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import {
  costItemTotal, costJournal, decreaseValueOf, toolDecreasedQuantity, toolQuantityLeft, toolRemaining, toolRemainingPeriods, toolUnabsorbedDecrease,
  type CostAllocationItem, type CostAllocationVoucher, type CostDistribution, type Tool, type ToolDecreaseCandidate, type ToolDecreaseVoucher, type ToolStocktake, type ToolStocktakeLine,
} from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, notFound } from '@/common/errors';
import { nextNumber } from '@/common/numbering';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { replaceGl, deleteGl } from '../inventory/gl';
import { isoDate, str } from './tools.service';
import { departmentNames, loadAllocations, loadDecreases, loadTools, lockTools, type Conn, type Trx } from './tools.data';

const id = z.string().regex(/^\d+$/, 'Công cụ dụng cụ không hợp lệ.');

export const allocationVoucherSchema = z.object({
  voucherNo: z.string().trim().min(1, 'Nhập số chứng từ.').max(50),
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2200),
  description: str(500),
  postingDate: isoDate,
  voucherDate: isoDate,
  referenceNote: str(500),
  items: z.array(z.object({ toolId: id, code: str(50), pendingAccount: str(20), amountInUse: z.number().min(0).default(0), decreasedValue: z.number().min(0).default(0) })),
  distributions: z.array(z.object({ id: str(), toolId: id, objectCode: str(50), objectName: str(), rate: z.number().min(0).max(100), expenseAccount: str(20), expenseItem: str(50), statCode: str(50) })),
});
export type AllocationVoucherBody = z.infer<typeof allocationVoucherSchema>;

export const decreaseSchema = z.object({
  voucherNo: z.string().trim().min(1, 'Nhập số chứng từ.').max(50),
  voucherDate: isoDate,
  reason: z.enum(['disposal', 'stocktake', 'other']),
  referenceNote: str(500),
  stocktakeId: id.nullable().default(null),
  lines: z.array(z.object({ id: str(), toolId: id, code: str(50), departmentCode: str(50), quantity: z.number() })).min(1, 'Chưa có CCDC nào để ghi giảm.'),
});
export type DecreaseBody = z.infer<typeof decreaseSchema>;

export const toolStocktakeSchema = z.object({
  voucherNo: z.string().trim().min(1, 'Nhập số chứng từ.').max(50),
  voucherDate: isoDate,
  voucherTime: z.string().regex(/^(\d{2}:\d{2}(:\d{2})?)?$/).default(''),
  countDate: isoDate,
  purpose: str(500),
  referenceNote: str(500),
  members: z.array(z.object({ id: str(), name: str(), title: str(), representative: str() })).default([]),
  conclusion: str(500),
  handled: z.boolean().default(false),
  lines: z.array(z.object({
    id: str(), toolId: id, code: str(50), departmentCode: str(50), departmentName: str(), unit: str(50), bookQuantity: z.number().min(0), counted: z.number().min(0, 'Số lượng kiểm kê không được âm.'),
    bad: z.number().min(0).default(0), action: z.enum(['none', 'decrease', 'repair']).default('none'), handledQuantity: z.number().min(0).default(0), note: str(500),
  })).min(1, 'Không có CCDC nào để kiểm kê.'),
});
export type ToolStocktakeBody = z.infer<typeof toolStocktakeSchema>;

const endOfMonth = (month: number, year: number) => `${year}-${String(month).padStart(2, '0')}-${String(new Date(Date.UTC(year, month, 0)).getUTCDate()).padStart(2, '0')}`;

/** Số lượng đang dùng của CCDC ở từng đơn vị (chưa khai đơn vị thì cả số lượng còn lại, đơn vị trống). */
function usageOf(tool: Tool, decreases: ToolDecreaseVoucher[], until?: string) {
  const usages = tool.usages.length ? tool.usages : [{ departmentCode: '', departmentName: '', quantity: tool.quantity }];
  const counted = until ? decreases.filter((v) => v.voucherDate <= until) : decreases;
  return usages.map((u) => ({ departmentCode: u.departmentCode, departmentName: u.departmentName, quantity: u.quantity - toolDecreasedQuantity(tool.id, counted, u.departmentCode) }));
}

/**
 * Mức phân bổ một kỳ: bằng số phân bổ hàng kỳ theo tỷ lệ số lượng còn dùng; kỳ cuối (hoặc còn ít hơn) lấy hết phần còn lại `[GIẢ ĐỊNH]`.
 */
function dueAmount(tool: Tool, vouchers: CostAllocationVoucher[], decreases: ToolDecreaseVoucher[]): number {
  const remaining = toolRemaining(tool, vouchers, decreases);
  const left = toolQuantityLeft(tool, decreases);
  if (remaining <= 0 || left <= 0) return 0;
  if (toolRemainingPeriods(tool, vouchers) <= 1) return remaining;
  return Math.min(Math.round((tool.periodAmount * left) / tool.quantity), remaining);
}

/** Chia theo "Thiết lập phân bổ" của CCDC; chưa thiết lập thì theo đơn vị sử dụng, TK chi phí 6423 `[GIẢ ĐỊNH]`. */
function defaultDistribution(tool: Tool): CostDistribution[] {
  const row = (n: number, objectCode: string, objectName: string, rate: number, expenseAccount: string, expenseItem: string): CostDistribution => ({ id: `${tool.id}-${n}`, toolId: tool.id, objectCode, objectName, rate, expenseAccount, expenseItem, statCode: '' });
  if (tool.allocations.length > 0) return tool.allocations.map((a, n) => row(n, a.objectCode, a.objectName, a.rate, a.expenseAccount, a.expenseItem));
  if (tool.usages.length === 0) return [row(0, '', '', 100, '6423', '')];
  const rates = tool.usages.map((u) => Math.round((u.quantity / tool.quantity) * 10000) / 100);
  rates[rates.length - 1] = Math.round((100 - rates.slice(0, -1).reduce((s, r) => s + r, 0)) * 100) / 100;
  return tool.usages.map((u, n) => row(n, u.departmentCode, u.departmentName, rates[n]!, '6423', ''));
}

/** Số chứng từ không được trùng (không phân biệt hoa thường). */
const assertNewNo = async (db: Conn, table: 'toolAllocationVoucher' | 'toolDecrease', docNo: string, exceptId: string | null) => {
  const rows = table === 'toolAllocationVoucher'
    ? await db.selectFrom('toolAllocationVoucher').select(['voucherId as id', 'docNo']).execute()
    : await db.selectFrom('toolDecrease').select(['decreaseId as id', 'docNo']).execute();
  if (rows.some((r) => r.id !== exceptId && r.docNo.toLocaleLowerCase('vi') === docNo.toLocaleLowerCase('vi'))) throw conflict(`Số chứng từ "${docNo}" đã tồn tại.`);
};

/** Phân bổ chi phí, ghi giảm và kiểm kê công cụ dụng cụ. */
@Injectable()
export class ToolVouchersService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  private write<T>(work: (trx: Trx) => Promise<T>) {
    return this.db.transaction().execute(async (trx) => {
      await lockTools(trx);
      return work(trx);
    });
  }

  /* ---------- Phân bổ chi phí ---------- */

  allocations() {
    return loadAllocations(this.db);
  }

  async allocation(voucherId: string, db: Conn = this.db): Promise<CostAllocationVoucher> {
    const found = /^\d+$/.test(voucherId) ? (await loadAllocations(db, voucherId))[0] : undefined;
    if (!found) throw notFound('Không tìm thấy chứng từ phân bổ.');
    return found;
  }

  /** Chứng từ đã có của một tháng, để mở thay vì lập trùng. */
  async findByPeriod(month: number, year: number) {
    return (await loadAllocations(this.db)).find((v) => v.month === month && v.year === year) ?? null;
  }

  /** Đề xuất cho tháng: mọi CCDC đã ghi tăng đến cuối tháng, còn giá trị và không "Ngừng phân bổ". */
  async propose(month: number, year: number): Promise<{ items: CostAllocationItem[]; distributions: CostDistribution[] }> {
    const until = endOfMonth(month, year);
    const [tools, vouchers, allDecreases, types] = await Promise.all([
      loadTools(this.db),
      loadAllocations(this.db),
      loadDecreases(this.db),
      this.db.selectFrom('catalogEntry').select(['code', 'name']).where('kind', '=', 'TOOL_TYPE').execute(),
    ]);
    const decreases = allDecreases.filter((v) => v.voucherDate <= until);
    const chosen = tools
      .filter((t) => t.recordDate <= until)
      .map((tool) => ({ tool, amount: tool.stopAllocation ? 0 : dueAmount(tool, vouchers, decreases), decreased: toolUnabsorbedDecrease(tool.id, vouchers, decreases) }))
      .filter((x) => x.amount + x.decreased > 0)
      .sort((a, b) => a.tool.code.localeCompare(b.tool.code));
    return {
      items: chosen.map(({ tool, amount, decreased }) => ({ toolId: tool.id, code: tool.code, name: tool.name, typeName: types.find((t) => t.code === tool.typeId)?.name ?? '', pendingAccount: tool.pendingAccount, amountInUse: amount, decreasedValue: decreased })),
      distributions: chosen.flatMap(({ tool }) => defaultDistribution(tool)),
    };
  }

  /** [GIẢ ĐỊNH] Số tự sinh PBCC + 5 chữ số (ảnh: PBCC00059). */
  allocationNextNo() {
    return nextNumber(this.db, 'PBCC', 5, 58, [{ table: 'tool_allocation_voucher', column: 'doc_no' }]);
  }

  saveAllocation(voucherId: string | null, input: AllocationVoucherBody, actor: Actor): Promise<CostAllocationVoucher> {
    return this.write(async (trx) => {
      if (voucherId) await this.allocation(voucherId, trx);
      await assertNewNo(trx, 'toolAllocationVoucher', input.voucherNo, voucherId);
      const others = (await loadAllocations(trx)).filter((v) => v.id !== voucherId);
      const existing = others.find((v) => v.month === input.month && v.year === input.year);
      if (existing) throw conflict(`Tháng ${input.month}/${input.year} đã phân bổ ở chứng từ ${existing.voucherNo}.`);
      if (input.postingDate < input.voucherDate) throw badRequest('Ngày hạch toán không được trước ngày chứng từ.');
      if (!input.items.some((i) => costItemTotal(i) > 0)) throw badRequest('Không có CCDC nào có số tiền phân bổ.');
      const tools = await loadTools(trx);
      for (const item of input.items) {
        const tool = tools.find((t) => t.id === item.toolId);
        if (!tool) throw badRequest(`Không còn CCDC ${item.code}.`);
        const total = costItemTotal(item);
        if (total > toolRemaining(tool, others)) throw badRequest(`CCDC ${tool.code}: số phân bổ vượt giá trị còn lại.`);
        if (total === 0) continue;
        const rows = input.distributions.filter((d) => d.toolId === item.toolId);
        if (rows.length === 0) throw badRequest(`CCDC ${tool.code} chưa được phân bổ cho đối tượng nào.`);
        if (rows.some((d) => !d.objectCode || !d.expenseAccount)) throw badRequest(`CCDC ${tool.code}: chọn đối tượng phân bổ và TK chi phí.`);
        if (Math.abs(rows.reduce((s, d) => s + d.rate, 0) - 100) > 0.01) throw badRequest(`CCDC ${tool.code}: tổng tỷ lệ phân bổ phải bằng 100%.`);
        if (!item.pendingAccount) throw badRequest(`CCDC ${tool.code} chưa có TK chờ phân bổ.`);
      }
      const accounts = [...new Set([...input.items.map((i) => i.pendingAccount), ...input.distributions.map((d) => d.expenseAccount)].filter(Boolean))];
      const known = await trx.selectFrom('account').select('accountNo').where('accountNo', 'in', accounts.length ? accounts : ['']).execute();
      const missing = accounts.filter((a) => !known.some((k) => k.accountNo === a));
      if (missing.length) throw badRequest(`Không có tài khoản ${missing.join(', ')} trong hệ thống tài khoản.`);

      const values = {
        docNo: input.voucherNo, periodMonth: input.month, periodYear: input.year, description: input.description || null, postingDate: input.postingDate, docDate: input.voucherDate,
        referenceNote: input.referenceNote || null, distributions: JSON.stringify(input.distributions), isPosted: true, postedAt: new Date(),
      };
      let savedId = voucherId;
      if (savedId) {
        await trx.updateTable('toolAllocationVoucher').set({ ...values, modifiedBy: actor.user.id, modifiedAt: new Date() }).where('voucherId', '=', savedId).execute();
        await trx.deleteFrom('toolAllocationItem').where('voucherId', '=', savedId).execute();
      } else {
        savedId = (await trx.insertInto('toolAllocationVoucher').values({ ...values, createdBy: actor.user.id }).returning('voucherId').executeTakeFirstOrThrow()).voucherId;
      }
      await trx.insertInto('toolAllocationItem').values(input.items.map((i) => ({ voucherId: savedId!, toolId: i.toolId, pendingAccount: i.pendingAccount || null, amountInUse: i.amountInUse, decreasedValue: i.decreasedValue }))).execute();
      const saved = await this.allocation(savedId, trx);
      await replaceGl(trx, { refType: 'TOOL_ALLOCATION', refId: savedId, postingDate: input.postingDate, docDate: input.voucherDate, docNo: input.voucherNo, currencyCode: 'VND' },
        costJournal(saved).map((l) => ({ debitAccount: l.debitAccount, creditAccount: l.creditAccount, amountOc: l.amount, amount: l.amount, description: l.description || null, department: l.departmentCode || null, expenseItem: l.expenseItem || null })));
      await this.audit.record(auditActorOf(actor), { object: 'Phân bổ chi phí CCDC', action: voucherId ? 'edit' : 'add', reference: `Số: ${input.voucherNo}` }, trx);
      return saved;
    });
  }

  removeAllocation(voucherId: string, actor: Actor) {
    return this.write(async (trx) => {
      const voucher = await this.allocation(voucherId, trx);
      await deleteGl(trx, 'TOOL_ALLOCATION', voucherId);
      await trx.deleteFrom('toolAllocationVoucher').where('voucherId', '=', voucherId).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Phân bổ chi phí CCDC', action: 'delete', reference: `Số: ${voucher.voucherNo}` }, trx);
    });
  }

  /* ---------- Ghi giảm ---------- */

  decreases() {
    return loadDecreases(this.db);
  }

  async decrease(decreaseId: string, db: Conn = this.db): Promise<ToolDecreaseVoucher> {
    const found = /^\d+$/.test(decreaseId) ? (await loadDecreases(db, decreaseId))[0] : undefined;
    if (!found) throw notFound('Không tìm thấy chứng từ ghi giảm.');
    return found;
  }

  /** [GIẢ ĐỊNH] Số tự sinh GGCC + 5 chữ số (ảnh: GGCC00052). */
  decreaseNextNo() {
    return nextNumber(this.db, 'GGCC', 5, 51, [{ table: 'tool_decrease', column: 'doc_no' }]);
  }

  /** CCDC còn dùng ở từng đơn vị. Sửa chứng từ thì không tính phần của chính nó. */
  async candidates(exceptId?: string): Promise<ToolDecreaseCandidate[]> {
    const [tools, vouchers, decreases] = await Promise.all([loadTools(this.db), loadAllocations(this.db), loadDecreases(this.db)]);
    const before = decreases.filter((v) => v.id !== exceptId);
    return tools
      .filter((t) => toolQuantityLeft(t, before) > 0)
      .sort((a, b) => a.code.localeCompare(b.code))
      .flatMap((tool) => usageOf(tool, before).filter((u) => u.quantity > 0).map((u) => ({
        toolId: tool.id, code: tool.code, name: tool.name, unit: tool.unit, departmentCode: u.departmentCode, departmentName: u.departmentName, quantityInUse: u.quantity,
        toolRemaining: toolRemaining(tool, vouchers, before), toolQuantityLeft: toolQuantityLeft(tool, before),
      })));
  }

  /** Chặn sửa, xóa khi giá trị ghi giảm đã được đưa vào chứng từ phân bổ chi phí. */
  private async assertNotAbsorbed(trx: Trx, voucher: ToolDecreaseVoucher) {
    const toolIds = new Set(voucher.lines.map((l) => l.toolId));
    const used = (await loadAllocations(trx)).find((c) => c.items.some((i) => toolIds.has(i.toolId) && i.decreasedValue > 0));
    if (used) throw conflict(`Giá trị ghi giảm đã được đưa vào chứng từ phân bổ ${used.voucherNo}, xóa hoặc sửa chứng từ đó trước.`);
  }

  saveDecrease(decreaseId: string | null, input: DecreaseBody, actor: Actor): Promise<ToolDecreaseVoucher> {
    return this.write(async (trx) => {
      if (decreaseId) await this.assertNotAbsorbed(trx, await this.decrease(decreaseId, trx));
      await assertNewNo(trx, 'toolDecrease', input.voucherNo, decreaseId);
      if (input.stocktakeId && input.reason !== 'stocktake') throw badRequest('Ghi giảm sinh từ kiểm kê phải có lý do "Phát hiện thiếu khi kiểm kê".');
      const tools = await loadTools(trx);
      const vouchers = await loadAllocations(trx);
      const before = (await loadDecreases(trx)).filter((v) => v.id !== decreaseId);
      const left = new Map<string, { remaining: number; quantity: number }>();
      // Dòng sau tính trên phần còn lại sau dòng trước.
      const lines = input.lines.map((line) => {
        const tool = tools.find((t) => t.id === line.toolId);
        if (!tool) throw badRequest(`Không còn CCDC ${line.code}.`);
        if (input.voucherDate < tool.recordDate) throw badRequest(`CCDC ${tool.code}: ngày chứng từ trước ngày ghi tăng.`);
        if (!(line.quantity > 0)) throw badRequest(`CCDC ${tool.code}: số lượng ghi giảm phải lớn hơn 0.`);
        const usage = usageOf(tool, before).find((u) => u.departmentCode === line.departmentCode);
        if (!usage) throw badRequest(`CCDC ${tool.code} không dùng ở đơn vị ${line.departmentCode || '(chưa khai)'}.`);
        if (input.lines.filter((l) => l.toolId === tool.id && l.departmentCode === line.departmentCode).length > 1) throw badRequest(`CCDC ${tool.code} bị lặp ở cùng một đơn vị.`);
        if (line.quantity > usage.quantity) throw badRequest(`CCDC ${tool.code}: ghi giảm ${line.quantity} nhưng đơn vị chỉ còn dùng ${usage.quantity}.`);
        const state = left.get(tool.id) ?? { remaining: toolRemaining(tool, vouchers, before), quantity: toolQuantityLeft(tool, before) };
        const value = decreaseValueOf(state.remaining, state.quantity, line.quantity);
        left.set(tool.id, { remaining: state.remaining - value, quantity: state.quantity - line.quantity });
        return { toolId: tool.id, department: line.departmentCode || null, quantityInUse: usage.quantity, quantity: line.quantity, remainingValue: value };
      });
      const values = { docNo: input.voucherNo, docDate: input.voucherDate, reason: input.reason.toUpperCase(), referenceNote: input.referenceNote || null, stocktakeId: input.stocktakeId };
      let savedId = decreaseId;
      if (savedId) {
        await trx.updateTable('toolDecrease').set({ ...values, modifiedBy: actor.user.id, modifiedAt: new Date() }).where('decreaseId', '=', savedId).execute();
        await trx.deleteFrom('toolDecreaseLine').where('decreaseId', '=', savedId).execute();
      } else {
        savedId = (await trx.insertInto('toolDecrease').values({ ...values, createdBy: actor.user.id }).returning('decreaseId').executeTakeFirstOrThrow()).decreaseId;
      }
      await trx.insertInto('toolDecreaseLine').values(lines.map((l) => ({ decreaseId: savedId!, ...l }))).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Ghi giảm CCDC', action: decreaseId ? 'edit' : 'add', reference: `Số: ${input.voucherNo}` }, trx);
      return this.decrease(savedId, trx);
    });
  }

  removeDecrease(decreaseId: string, actor: Actor) {
    return this.write(async (trx) => {
      const voucher = await this.decrease(decreaseId, trx);
      await this.assertNotAbsorbed(trx, voucher);
      await trx.deleteFrom('toolDecrease').where('decreaseId', '=', decreaseId).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Ghi giảm CCDC', action: 'delete', reference: `Số: ${voucher.voucherNo}` }, trx);
    });
  }

  /* ---------- Kiểm kê ---------- */

  async stocktakes(db: Conn = this.db, stocktakeId?: string): Promise<ToolStocktake[]> {
    let q = db.selectFrom('stocktake').selectAll().where('kind', '=', 'TOOL');
    if (stocktakeId) q = q.where('stocktakeId', '=', stocktakeId);
    const rows = await q.orderBy('countDate', 'desc').orderBy('docNo', 'desc').execute();
    if (rows.length === 0) return [];
    const lines = await db.selectFrom('stocktakeLine as l').innerJoin('tool as t', 't.toolId', 'l.toolId')
      .select(['l.lineId', 'l.stocktakeId', 'l.toolId', 'l.department', 'l.unit', 'l.bookQuantity', 'l.countedQuantity', 'l.poorQuantity', 'l.action', 'l.handledQuantity', 'l.note', 't.toolCode', 't.toolName', 't.usages'])
      .where('l.stocktakeId', 'in', rows.map((r) => r.stocktakeId)).orderBy('l.sortOrder').execute();
    const departments = await departmentNames(db);
    return rows.map((r) => ({
      id: r.stocktakeId, voucherNo: r.docNo, voucherDate: r.countDate, voucherTime: r.countTime ?? '', countDate: r.countToDate, purpose: r.purpose ?? '', referenceNote: r.referenceNote ?? '',
      members: (r.members ?? []) as unknown as ToolStocktake['members'], conclusion: r.conclusion ?? '', handled: r.isResolved,
      lines: lines.filter((l) => l.stocktakeId === r.stocktakeId).map((l): ToolStocktakeLine => {
        const code = l.department ?? '';
        const used = ((l.usages ?? []) as unknown as Tool['usages']).find((u) => u.departmentCode === code);
        return {
          id: l.lineId, toolId: l.toolId!, code: l.toolCode, name: l.toolName, departmentCode: code, departmentName: used?.departmentName || departments.get(code) || '', unit: l.unit,
          bookQuantity: l.bookQuantity, counted: l.countedQuantity, bad: l.poorQuantity, action: (l.action ?? 'NONE').toLowerCase() as ToolStocktakeLine['action'], handledQuantity: l.handledQuantity, note: l.note ?? '',
        };
      }),
    }));
  }

  async stocktake(stocktakeId: string, db: Conn = this.db): Promise<ToolStocktake> {
    const found = /^\d+$/.test(stocktakeId) ? (await this.stocktakes(db, stocktakeId))[0] : undefined;
    if (!found) throw notFound('Không tìm thấy phiếu kiểm kê.');
    return found;
  }

  /** [GIẢ ĐỊNH] Số tự sinh KKCC + 5 chữ số (ảnh: KKCC00001). */
  stocktakeNextNo() {
    return nextNumber(this.db, 'KKCC', 5, 0, [{ table: 'stocktake', column: 'doc_no' }]);
  }

  /** Dòng đề xuất khi mở phiếu mới: số kiểm kê mặc định bằng số trên sổ. */
  async proposeStocktake(countDate: string): Promise<ToolStocktakeLine[]> {
    const [tools, decreases] = await Promise.all([loadTools(this.db), loadDecreases(this.db)]);
    return tools
      .filter((t) => t.recordDate <= countDate)
      .sort((a, b) => a.code.localeCompare(b.code))
      .flatMap((tool) => usageOf(tool, decreases, countDate).filter((u) => u.quantity > 0).map((u): ToolStocktakeLine => ({
        id: `${tool.id}-${u.departmentCode}`, toolId: tool.id, code: tool.code, name: tool.name, departmentCode: u.departmentCode, departmentName: u.departmentName, unit: tool.unit,
        bookQuantity: u.quantity, counted: u.quantity, bad: 0, action: 'none', handledQuantity: 0, note: '',
      })));
  }

  saveStocktake(stocktakeId: string | null, input: ToolStocktakeBody, actor: Actor): Promise<ToolStocktake> {
    return this.write(async (trx) => {
      if (stocktakeId) await this.stocktake(stocktakeId, trx);
      let q = trx.selectFrom('stocktake').select('stocktakeId').where('kind', '=', 'TOOL').where((eb) => eb(eb.fn('lower', ['docNo']), '=', input.voucherNo.toLowerCase()));
      if (stocktakeId) q = q.where('stocktakeId', '<>', stocktakeId);
      if (await q.executeTakeFirst()) throw conflict(`Số chứng từ "${input.voucherNo}" đã tồn tại.`);
      if (input.voucherDate < input.countDate) throw badRequest('Ngày lập không được trước ngày "Kiểm kê đến ngày".');
      for (const line of input.lines) {
        const label = `${line.code} (${line.departmentName || 'chưa khai đơn vị'})`;
        if (line.bad > line.counted) throw badRequest(`${label}: số lượng hỏng phải từ 0 đến số kiểm kê.`);
        if (line.handledQuantity > line.bookQuantity) throw badRequest(`${label}: số lượng xử lý phải từ 0 đến số trên sổ.`);
        if (line.action !== 'none' && !(line.handledQuantity > 0)) throw badRequest(`${label}: nhập số lượng xử lý cho kiến nghị.`);
      }
      const values = {
        kind: 'TOOL', docNo: input.voucherNo, countDate: input.voucherDate, countTime: input.voucherTime || null, countToDate: input.countDate, purpose: input.purpose || null,
        referenceNote: input.referenceNote || null, members: JSON.stringify(input.members), conclusion: input.conclusion || null, isResolved: input.handled,
      };
      let savedId = stocktakeId;
      if (savedId) {
        await trx.updateTable('stocktake').set({ ...values, modifiedBy: actor.user.id, modifiedAt: new Date() }).where('stocktakeId', '=', savedId).execute();
        await trx.deleteFrom('stocktakeLine').where('stocktakeId', '=', savedId).execute();
      } else {
        savedId = (await trx.insertInto('stocktake').values({ ...values, createdBy: actor.user.id }).returning('stocktakeId').executeTakeFirstOrThrow()).stocktakeId;
      }
      await trx.insertInto('stocktakeLine').values(input.lines.map((l, i) => ({
        stocktakeId: savedId!, sortOrder: i + 1, toolId: l.toolId, department: l.departmentCode || null, unit: l.unit, bookQuantity: l.bookQuantity, countedQuantity: l.counted,
        goodQuantity: l.counted - l.bad, poorQuantity: l.bad, lostQuantity: 0, action: l.action.toUpperCase(), handledQuantity: l.handledQuantity, note: l.note || null,
      }))).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Kiểm kê CCDC', action: stocktakeId ? 'edit' : 'add', reference: `Số: ${input.voucherNo}` }, trx);
      return this.stocktake(savedId, trx);
    });
  }

  removeStocktake(stocktakeId: string, actor: Actor) {
    return this.write(async (trx) => {
      const found = await this.stocktake(stocktakeId, trx);
      const used = (await loadDecreases(trx)).find((v) => v.stocktakeId === stocktakeId);
      if (used) throw conflict(`Phiếu kiểm kê đã sinh chứng từ ghi giảm ${used.voucherNo}, xóa chứng từ đó trước.`);
      await trx.deleteFrom('stocktake').where('stocktakeId', '=', stocktakeId).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Kiểm kê CCDC', action: 'delete', reference: `Số: ${found.voucherNo}` }, trx);
    });
  }
}
