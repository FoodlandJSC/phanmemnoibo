import { sql, type Transaction } from 'kysely';
import type { CostAllocationVoucher, Tool, ToolDecreaseReason, ToolDecreaseVoucher } from '@foodland/shared';
import type { Db } from '@/db/client';
import type { DB } from '@/db/schema';

export type Trx = Transaction<DB>;
export type Conn = Db | Trx;

/** Khóa chung cho mọi thay đổi CCDC, để hai người không cùng phân bổ hay ghi giảm một phần giá trị. */
export const lockTools = (trx: Trx) => sql`SELECT pg_advisory_xact_lock(hashtext('foodland:tools'))`.execute(trx);

const list = <T>(value: unknown) => (value ?? []) as T[];

export async function loadTools(db: Conn, ids?: string[]): Promise<Tool[]> {
  let q = db.selectFrom('tool').selectAll();
  if (ids) q = q.where('toolId', 'in', ids.length ? ids : ['0']);
  const rows = await q.orderBy('recordDate', 'desc').orderBy('docNo', 'desc').execute();
  return rows.map((r) => ({
    id: r.toolId, voucherNo: r.docNo, recordDate: r.recordDate, code: r.toolCode, name: r.toolName, typeId: r.toolType, groupName: r.groupName ?? '', reason: r.reason ?? '', unit: r.unit,
    quantity: r.quantity, unitPrice: r.unitPrice, amount: r.amount, periods: r.periods, periodAmount: r.periodAmount, pendingAccount: r.pendingAccount ?? '', stopAllocation: r.stopAllocation,
    usages: list<Tool['usages'][number]>(r.usages), allocations: list<Tool['allocations'][number]>(r.allocations), descriptions: list<Tool['descriptions'][number]>(r.descriptions), sources: list<Tool['sources'][number]>(r.sources),
    isOpening: r.isOpening, openingAllocated: r.openingAllocated, openingRemainingPeriods: r.openingRemainingPeriods ?? 0,
  }));
}

export async function loadAllocations(db: Conn, id?: string): Promise<CostAllocationVoucher[]> {
  let q = db.selectFrom('toolAllocationVoucher').selectAll();
  if (id) q = q.where('voucherId', '=', id);
  const rows = await q.orderBy('postingDate', 'desc').orderBy('docNo', 'desc').execute();
  if (rows.length === 0) return [];
  const items = await db
    .selectFrom('toolAllocationItem as i')
    .innerJoin('tool as t', 't.toolId', 'i.toolId')
    .leftJoin('catalogEntry as c', (join) => join.onRef('c.code', '=', 't.toolType').on('c.kind', '=', 'TOOL_TYPE'))
    .select(['i.voucherId', 'i.toolId', 'i.pendingAccount', 'i.amountInUse', 'i.decreasedValue', 't.toolCode', 't.toolName', 'c.name as typeName'])
    .where('i.voucherId', 'in', rows.map((r) => r.voucherId))
    .orderBy('t.toolCode')
    .execute();
  return rows.map((r) => ({
    id: r.voucherId, voucherNo: r.docNo, month: r.periodMonth, year: r.periodYear, description: r.description ?? '', postingDate: r.postingDate, voucherDate: r.docDate, referenceNote: r.referenceNote ?? '',
    items: items.filter((i) => i.voucherId === r.voucherId).map((i) => ({ toolId: i.toolId, code: i.toolCode, name: i.toolName, typeName: i.typeName ?? '', pendingAccount: i.pendingAccount ?? '', amountInUse: i.amountInUse, decreasedValue: i.decreasedValue })),
    distributions: list<CostAllocationVoucher['distributions'][number]>(r.distributions),
  }));
}

export async function departmentNames(db: Conn) {
  const rows = await db.selectFrom('catalogEntry').select(['code', 'name']).where('kind', '=', 'DEPARTMENT').execute();
  return new Map(rows.map((r) => [r.code, r.name]));
}

export async function loadDecreases(db: Conn, id?: string): Promise<ToolDecreaseVoucher[]> {
  let q = db.selectFrom('toolDecrease').selectAll();
  if (id) q = q.where('decreaseId', '=', id);
  const rows = await q.orderBy('docDate', 'desc').orderBy('docNo', 'desc').execute();
  if (rows.length === 0) return [];
  const lines = await db
    .selectFrom('toolDecreaseLine as l')
    .innerJoin('tool as t', 't.toolId', 'l.toolId')
    .select(['l.lineId', 'l.decreaseId', 'l.toolId', 'l.department', 'l.quantityInUse', 'l.quantity', 'l.remainingValue', 't.toolCode', 't.toolName', 't.usages'])
    .where('l.decreaseId', 'in', rows.map((r) => r.decreaseId))
    .orderBy('l.lineId')
    .execute();
  const departments = await departmentNames(db);
  return rows.map((r) => ({
    id: r.decreaseId, voucherNo: r.docNo, voucherDate: r.docDate, reason: r.reason.toLowerCase() as ToolDecreaseReason, referenceNote: r.referenceNote ?? '', stocktakeId: r.stocktakeId,
    lines: lines.filter((l) => l.decreaseId === r.decreaseId).map((l) => {
      const code = l.department ?? '';
      const used = list<Tool['usages'][number]>(l.usages).find((u) => u.departmentCode === code);
      return { id: l.lineId, toolId: l.toolId, code: l.toolCode, name: l.toolName, departmentCode: code, departmentName: used?.departmentName || departments.get(code) || '', quantityInUse: l.quantityInUse, quantity: l.quantity, remainingValue: l.remainingValue };
    }),
  }));
}
