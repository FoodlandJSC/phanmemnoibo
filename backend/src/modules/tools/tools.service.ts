import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { z } from 'zod';
import {
  cashDocLabel, toolAllocated, toolDecreasedQuantity,
  type CashKind, type CashMethod, type Tool, type ToolSourceKind, type ToolSourceLine, type ToolSourceVoucher,
} from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, notFound } from '@/common/errors';
import { nextNumber } from '@/common/numbering';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { loadAllocations, loadDecreases, loadTools, lockTools, type Trx } from './tools.data';

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không đúng định dạng.');
export const str = (max = 255) => z.string().trim().max(max).default('');
const money = z.number().min(0).max(1e15).default(0);

const usageSchema = z.object({ id: str(), departmentCode: str(50), departmentName: str(), quantity: z.number().min(0) });
const allocationSchema = z.object({ id: str(), objectCode: str(50), objectName: str(), rate: z.number().min(0).max(100), expenseAccount: str(20), expenseItem: str(50) });
const sourceSchema = z.object({ id: str(), voucherDate: str(10), voucherNo: str(50), description: str(500), debitAccount: str(20), creditAccount: str(20), amount: z.number().default(0) });

const toolShape = {
  voucherNo: z.string().trim().min(1, 'Nhập số chứng từ ghi tăng.').max(50),
  recordDate: isoDate,
  code: z.string().trim().min(1, 'Nhập mã công cụ dụng cụ.').max(50),
  name: z.string().trim().min(1, 'Nhập tên công cụ dụng cụ.').max(255),
  typeId: z.string().nullable().default(null),
  groupName: str(255),
  reason: str(500),
  unit: str(50),
  quantity: z.number().gt(0, 'Số lượng phải lớn hơn 0.').max(1e12),
  unitPrice: money,
  amount: money,
  periods: z.number().int().min(1, 'Số kỳ phân bổ phải từ 1 trở lên.').max(1200),
  periodAmount: money,
  pendingAccount: str(20),
  usages: z.array(usageSchema).default([]),
  allocations: z.array(allocationSchema).default([]),
  sources: z.array(sourceSchema).default([]),
};
export const toolSchema = z.object({
  ...toolShape,
  stopAllocation: z.boolean().default(false),
  descriptions: z.array(z.object({ id: str(), description: str(500), serialNo: str(100) })).default([]),
  isOpening: z.boolean().default(false),
  openingAllocated: money,
  openingRemainingPeriods: z.number().int().min(0).default(0),
});
export type ToolBody = z.infer<typeof toolSchema>;
export const bulkSchema = z.object({ rows: z.array(z.object({ id: str(), ...toolShape })).min(1, 'Chưa có CCDC nào để ghi tăng.').max(500) });
export const nextCodesSchema = z.object({ count: z.number().int().min(0).max(500), codes: z.array(z.string()).default([]), voucherNos: z.array(z.string()).default([]) });

/** Số lớn nhất dạng PREFIX + chữ số trong danh sách. */
const maxOf = (prefix: string, values: string[]) => values.reduce((max, v) => (v.startsWith(prefix) && /^\d+$/.test(v.slice(prefix.length)) ? Math.max(max, Number(v.slice(prefix.length))) : max), 0);

/** Ghi tăng công cụ dụng cụ. */
@Injectable()
export class ToolsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  list() {
    return loadTools(this.db);
  }

  async get(id: string): Promise<Tool> {
    const found = /^\d+$/.test(id) ? (await loadTools(this.db, [id]))[0] : undefined;
    if (!found) throw notFound('Không tìm thấy công cụ dụng cụ.');
    return found;
  }

  /** [GIẢ ĐỊNH] Số tự sinh GTCC + 5 chữ số (ảnh: GTCC00219); sửa tay được. */
  nextNo() {
    return nextNumber(this.db, 'GTCC', 5, 218, [{ table: 'tool', column: 'doc_no' }]);
  }

  async nextCodes({ count, codes, voucherNos }: z.infer<typeof nextCodesSchema>) {
    const rows = await this.db.selectFrom('tool').select(['toolCode', 'docNo']).execute();
    let code = maxOf('CCDC', [...rows.map((r) => r.toolCode), ...codes]);
    let no = Math.max(218, maxOf('GTCC', [...rows.map((r) => r.docNo), ...voucherNos]));
    const out = { codes: [] as string[], voucherNos: [] as string[] };
    for (let i = 0; i < count; i += 1) {
      out.codes.push(`CCDC${String(++code).padStart(5, '0')}`);
      out.voucherNos.push(`GTCC${String(++no).padStart(5, '0')}`);
    }
    return out;
  }

  /** Kiểm tra một CCDC và chuẩn hóa; `doc_no` của CCDC đầu kỳ được thêm hậu tố khi trùng (cột này là duy nhất). */
  private async prepare(trx: Trx, input: ToolBody, id: string | null) {
    const others = (await loadTools(trx)).filter((t) => t.id !== id);
    const lower = (v: string) => v.toLocaleLowerCase('vi');
    let docNo = input.voucherNo;
    if (input.isOpening) {
      for (let n = 2; others.some((t) => lower(t.voucherNo) === lower(docNo)); n += 1) docNo = `${input.voucherNo.slice(0, 44)}-${n}`;
    } else if (others.some((t) => lower(t.voucherNo) === lower(docNo))) throw conflict(`Số chứng từ "${docNo}" đã tồn tại.`);
    if (others.some((t) => lower(t.code) === lower(input.code))) throw conflict(`Mã CCDC "${input.code}" đã tồn tại.`);
    if (id) {
      const spread = toolAllocated({ id, isOpening: false, openingAllocated: 0 }, await loadAllocations(trx));
      const opening = input.isOpening ? input.openingAllocated : 0;
      if (spread > 0 && input.amount < spread + opening) throw badRequest('Thành tiền không được nhỏ hơn giá trị đã phân bổ.');
      if (input.quantity < toolDecreasedQuantity(id, await loadDecreases(trx))) throw badRequest('Số lượng không được nhỏ hơn số lượng đã ghi giảm.');
    }
    if (input.isOpening) {
      if (input.openingAllocated > input.amount) throw badRequest('Giá trị đã phân bổ phải từ 0 đến thành tiền.');
      if (input.openingRemainingPeriods > input.periods) throw badRequest('Số kỳ phân bổ còn lại phải từ 0 đến số kỳ phân bổ.');
    }
    // [GIẢ ĐỊNH] Đã khai đơn vị sử dụng thì tổng số lượng phải bằng số lượng ghi tăng; tỷ lệ phân bổ phải đủ 100%.
    if (input.usages.length > 0 && input.usages.reduce((s, u) => s + u.quantity, 0) !== input.quantity) throw badRequest('Tổng số lượng ở "Đơn vị sử dụng" phải bằng số lượng ghi tăng.');
    if (input.allocations.length > 0 && Math.round(input.allocations.reduce((s, a) => s + a.rate, 0)) !== 100) throw badRequest('Tổng tỷ lệ phân bổ phải bằng 100%.');
    if (input.pendingAccount && !(await trx.selectFrom('account').select('accountNo').where('accountNo', '=', input.pendingAccount).executeTakeFirst())) {
      throw badRequest(`Không có tài khoản ${input.pendingAccount} trong hệ thống tài khoản.`);
    }
    return {
      docNo, recordDate: input.recordDate, toolCode: input.code, toolName: input.name, toolType: input.typeId || null, groupName: input.groupName || null, reason: input.reason || null, unit: input.unit,
      quantity: input.quantity, unitPrice: input.unitPrice, amount: input.amount, periods: input.periods, periodAmount: input.periodAmount, pendingAccount: input.pendingAccount || null,
      stopAllocation: input.stopAllocation, isOpening: input.isOpening, openingAllocated: input.isOpening ? input.openingAllocated : 0, openingRemainingPeriods: input.isOpening ? input.openingRemainingPeriods : null,
      usages: JSON.stringify(input.usages), allocations: JSON.stringify(input.allocations), descriptions: JSON.stringify(input.descriptions), sources: JSON.stringify(input.sources),
    };
  }

  private async insert(trx: Trx, input: ToolBody, actor: Actor) {
    const values = await this.prepare(trx, input, null);
    const { toolId } = await trx.insertInto('tool').values({ ...values, createdBy: actor.user.id }).returning('toolId').executeTakeFirstOrThrow();
    await this.audit.record(auditActorOf(actor), { object: 'Công cụ dụng cụ', action: 'add', reference: `Mã CCDC: ${input.code}` }, trx);
    return toolId;
  }

  async create(input: ToolBody, actor: Actor): Promise<Tool> {
    const id = await this.db.transaction().execute(async (trx) => {
      await lockTools(trx);
      return this.insert(trx, input, actor);
    });
    return this.get(id);
  }

  /** Ghi tăng hàng loạt: lưu cả lô hoặc không lưu gì; thông báo lỗi ghi rõ dòng thứ mấy. */
  async createMany(rows: z.infer<typeof bulkSchema>['rows'], actor: Actor): Promise<Tool[]> {
    const ids = await this.db.transaction().execute(async (trx) => {
      await lockTools(trx);
      const made: string[] = [];
      for (const [i, row] of rows.entries()) {
        try {
          made.push(await this.insert(trx, { ...row, stopAllocation: false, descriptions: [], isOpening: false, openingAllocated: 0, openingRemainingPeriods: 0 }, actor));
        } catch (error) {
          throw badRequest(`Dòng ${i + 1}: ${error instanceof Error ? error.message : 'không hợp lệ.'}`);
        }
      }
      return made;
    });
    return loadTools(this.db, ids);
  }

  async update(id: string, input: ToolBody, actor: Actor): Promise<Tool> {
    await this.get(id);
    await this.db.transaction().execute(async (trx) => {
      await lockTools(trx);
      const values = await this.prepare(trx, input, id);
      await trx.updateTable('tool').set({ ...values, modifiedBy: actor.user.id, modifiedAt: new Date() }).where('toolId', '=', id).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Công cụ dụng cụ', action: 'edit', reference: `Mã CCDC: ${input.code}` }, trx);
    });
    return this.get(id);
  }

  async remove(id: string, actor: Actor) {
    const tool = await this.get(id);
    await this.db.transaction().execute(async (trx) => {
      await lockTools(trx);
      const allocated = (await loadAllocations(trx)).find((v) => v.items.some((i) => i.toolId === id));
      if (allocated) throw conflict(`CCDC đã có trong chứng từ phân bổ ${allocated.voucherNo}, xóa chứng từ đó trước.`);
      const decreased = (await loadDecreases(trx)).find((v) => v.lines.some((l) => l.toolId === id));
      if (decreased) throw conflict(`CCDC đã có trong chứng từ ghi giảm ${decreased.voucherNo}, xóa chứng từ đó trước.`);
      const counted = await trx.selectFrom('stocktakeLine as l').innerJoin('stocktake as s', 's.stocktakeId', 'l.stocktakeId').select('s.docNo').where('l.toolId', '=', id).executeTakeFirst();
      if (counted) throw conflict(`CCDC đã có trong phiếu kiểm kê ${counted.docNo}, xóa phiếu đó trước.`);
      await trx.deleteFrom('tool').where('toolId', '=', id).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Công cụ dụng cụ', action: 'delete', reference: `Mã CCDC: ${tool.code}` }, trx);
    });
  }

  /** Dòng hàng chọn làm CCDC: từ phiếu xuất kho khác hoặc chứng từ mua hàng không qua kho. */
  async sourceLines(kind: ToolSourceKind, from: string, to: string): Promise<ToolSourceLine[]> {
    const query = kind === 'otherIssue'
      ? sql`SELECT l.line_id AS id, i.item_code, COALESCE(l.item_name, i.item_name) AS item_name, d.posting_date, d.doc_date, d.doc_no, l.debit_account, l.credit_account, l.unit, l.quantity, l.unit_cost AS unit_price, l.cost_amount AS amount
              FROM stock_issue d JOIN stock_issue_line l ON l.stock_issue_id = d.stock_issue_id JOIN item i ON i.item_id = l.item_id
             WHERE d.issue_type = 4 AND d.posting_date BETWEEN ${from} AND ${to} ORDER BY d.posting_date DESC, d.doc_no DESC, l.sort_order`
      : sql`SELECT l.line_id AS id, i.item_code, COALESCE(l.item_name, i.item_name) AS item_name, d.posting_date, d.doc_date, COALESCE(d.voucher_no, d.doc_no) AS doc_no, l.debit_account, l.credit_account, l.unit, l.quantity, l.unit_price_oc AS unit_price, l.amount
              FROM purchase_voucher d JOIN purchase_voucher_line l ON l.purchase_voucher_id = d.purchase_voucher_id JOIN item i ON i.item_id = l.item_id
             WHERE NOT d.is_stock_in AND d.posting_date BETWEEN ${from} AND ${to} ORDER BY d.posting_date DESC, 6 DESC, l.sort_order`;
    const result = await query.execute(this.db.withoutPlugins());
    return (result.rows as Record<string, any>[]).map((r) => ({
      id: `${kind}:${r.id}`, itemCode: r.item_code, itemName: r.item_name ?? '', postingDate: r.posting_date, voucherDate: r.doc_date, voucherNo: r.doc_no ?? '',
      debitAccount: r.debit_account ?? '', creditAccount: r.credit_account ?? '', unit: r.unit ?? '', quantity: Number(r.quantity ?? 0), unitPrice: Number(r.unit_price ?? 0), amount: Number(r.amount ?? 0),
    }));
  }

  /** Dòng chứng từ chi phí để chọn làm "Nguồn gốc hình thành": chứng từ mua hàng và phiếu chi. */
  async sourceVouchers(from: string, to: string): Promise<ToolSourceVoucher[]> {
    const result = await sql`
      SELECT 'pv' AS source, l.line_id AS id, CASE WHEN d.is_stock_in THEN 'Mua hàng nhập kho' ELSE 'Mua hàng không qua kho' END AS type_name, NULL AS doc_type, d.posting_date, d.doc_date, COALESCE(d.voucher_no, d.doc_no) AS doc_no,
             COALESCE(NULLIF(d.description, ''), l.item_name) AS description, l.debit_account, l.credit_account, l.amount
        FROM purchase_voucher d JOIN purchase_voucher_line l ON l.purchase_voucher_id = d.purchase_voucher_id WHERE d.posting_date BETWEEN ${from} AND ${to}
      UNION ALL
      SELECT 'cv', l.line_id, NULL, d.doc_type, d.posting_date, d.doc_date, d.doc_no, l.description, l.debit_account, l.credit_account, l.amount
        FROM cash_voucher d JOIN cash_voucher_line l ON l.cash_voucher_id = d.cash_voucher_id WHERE d.doc_type IN ('CASH_PAYMENT', 'BANK_PAYMENT') AND d.posting_date BETWEEN ${from} AND ${to}
      ORDER BY posting_date DESC, doc_no DESC`.execute(this.db.withoutPlugins());
    return (result.rows as Record<string, any>[]).map((r) => {
      const method: CashMethod = r.doc_type === 'BANK_PAYMENT' ? 'bank' : 'cash';
      return {
        id: `${r.source}:${r.id}`, typeName: r.type_name ?? cashDocLabel('payment' as CashKind, method, null), postingDate: r.posting_date, voucherDate: r.doc_date, voucherNo: r.doc_no ?? '',
        description: r.description ?? '', debitAccount: r.debit_account ?? '', creditAccount: r.credit_account ?? '', amount: Number(r.amount ?? 0),
      };
    });
  }
}
