import { sql, type Transaction } from 'kysely';
import type { Db } from '@/db/client';
import type { DB } from '@/db/schema';
import { badRequest, conflict } from '@/common/errors';

type Trx = Transaction<DB>;
type Conn = Db | Trx;

export interface UnitInfo {
  mainUnit: string;
  /** Hệ số quy đổi từ đơn vị `unit` sang đơn vị chính. */
  rate: number;
  operator: '*' | '/';
}

/** Quy đổi số lượng sang đơn vị chính (ĐVC) của hàng. Chưa khai báo ĐVT phụ thì coi như 1:1. */
export async function unitInfo(db: Conn, itemIds: string[]) {
  const ids = [...new Set(itemIds)];
  const items = ids.length ? await db.selectFrom('item').select(['itemId', 'mainUnit']).where('itemId', 'in', ids).execute() : [];
  const conv = ids.length ? await db.selectFrom('itemUnitConversion').selectAll().where('itemId', 'in', ids).execute() : [];
  const main = new Map(items.map((i) => [i.itemId, i.mainUnit]));
  return (itemId: string, unit: string): UnitInfo => {
    const mainUnit = main.get(itemId) ?? unit;
    const c = unit === mainUnit ? undefined : conv.find((x) => x.itemId === itemId && x.unit === unit);
    return { mainUnit, rate: c?.conversionRate ?? 1, operator: (c?.operator as '*' | '/') ?? '*' };
  };
}

export const toMain = (quantity: number, info: UnitInfo) => Math.round((info.operator === '/' ? quantity / info.rate : quantity * info.rate) * 10000) / 10000;
const round4 = (n: number) => Math.round(n * 10000) / 10000;
export const unitCostOf = (amount: number, quantity: number) => (quantity ? round4(amount / quantity) : 0);
export { round4 };

export interface ReceiptLineIn {
  itemId: string;
  itemName: string;
  warehouseId: string;
  debitAccount: string;
  creditAccount?: string | null;
  specCode?: string | null;
  unit: string;
  quantity: number;
  /** Giá trị nhập kho của dòng (đã gồm thuế, phí). */
  amount: number;
  /** Thuế GTGT nằm trong `amount`; sổ cái ghi giá vốn theo `amount - vatAmount`. */
  vatAmount?: number;
  lotNo?: string | null;
  expiryDate?: string | null;
  purchaseVoucherLineId?: string | null;
  salesReturnLineId?: string | null;
  transferIssueLineId?: string | null;
  expenseItem?: string | null;
  department?: string | null;
  costObject?: string | null;
  project?: string | null;
  productionOrderNo?: string | null;
  statCode?: string | null;
  note?: string | null;
}

export interface ReceiptHeaderIn {
  receiptType: 0 | 1 | 2 | 3 | 4 | 5;
  docNo: string;
  postingDate: string;
  docDate: string;
  accountObjectId?: string | null;
  objectName?: string | null;
  delivererName?: string | null;
  description?: string | null;
  employeeId?: string | null;
  referenceNote?: string | null;
  attachmentCount?: number | null;
  purchaseVoucherId?: string | null;
  productionOrderNo?: string | null;
  salesReturnId?: string | null;
  transferIssueId?: string | null;
  createdBy?: string | null;
  /** Sửa phiếu: ghi lại đúng id cũ, vì id này là mã của chứng từ ở giao diện. */
  stockReceiptId?: string | null;
}

/** Ghi một phiếu nhập kho (đã ghi sổ) cùng các dòng; trả id phiếu và id dòng theo thứ tự. */
export async function insertReceipt(trx: Trx, header: ReceiptHeaderIn, lines: ReceiptLineIn[]) {
  const info = await unitInfo(trx, lines.map((l) => l.itemId));
  const prepared = lines.map((l) => {
    const u = info(l.itemId, l.unit);
    const mainQty = toMain(l.quantity, u);
    return { l, u, mainQty };
  });
  const totalQuantity = round4(prepared.reduce((s, p) => s + p.mainQty, 0));
  const totalAmount = lines.reduce((s, l) => s + l.amount, 0);
  const { stockReceiptId } = await trx
    .insertInto('stockReceipt')
    .values({
      ...(header.stockReceiptId ? { stockReceiptId: header.stockReceiptId } : {}),
      receiptType: header.receiptType,
      docNo: header.docNo,
      postingDate: header.postingDate,
      docDate: header.docDate,
      accountObjectId: header.accountObjectId ?? null,
      objectName: header.objectName || null,
      delivererName: header.delivererName || null,
      description: header.description || null,
      employeeId: header.employeeId ?? null,
      referenceNote: header.referenceNote || null,
      attachmentCount: header.attachmentCount ?? null,
      purchaseVoucherId: header.purchaseVoucherId ?? null,
      productionOrderNo: header.productionOrderNo || null,
      salesReturnId: header.salesReturnId ?? null,
      transferIssueId: header.transferIssueId ?? null,
      totalQuantity,
      totalAmount,
      isPosted: true,
      postedAt: new Date(),
      createdBy: header.createdBy ?? null,
    })
    .returning('stockReceiptId')
    .executeTakeFirstOrThrow();
  const lineIds: string[] = [];
  let order = 0;
  for (const { l, u, mainQty } of prepared) {
    const row = await trx
      .insertInto('stockReceiptLine')
      .values({
        stockReceiptId,
        sortOrder: ++order,
        purchaseVoucherLineId: l.purchaseVoucherLineId ?? null,
        salesReturnLineId: l.salesReturnLineId ?? null,
        transferIssueLineId: l.transferIssueLineId ?? null,
        itemId: l.itemId,
        itemName: l.itemName,
        warehouseId: l.warehouseId,
        debitAccount: l.debitAccount,
        creditAccount: l.creditAccount ?? null,
        specCode: l.specCode || null,
        unit: l.unit,
        quantity: l.quantity,
        unitCost: unitCostOf(l.amount, l.quantity),
        amount: l.amount,
        vatAmount: l.vatAmount ?? 0,
        mainUnit: u.mainUnit,
        conversionRate: u.rate,
        conversionOperator: u.operator,
        mainQuantity: mainQty,
        mainUnitCost: unitCostOf(l.amount, mainQty),
        lotNo: l.lotNo || null,
        expiryDate: l.expiryDate || null,
        expenseItem: l.expenseItem || null,
        department: l.department || null,
        costObject: l.costObject || null,
        project: l.project || null,
        productionOrderNo: l.productionOrderNo || null,
        statCode: l.statCode || null,
        note: l.note || null,
      })
      .returning('lineId')
      .executeTakeFirstOrThrow();
    lineIds.push(row.lineId);
  }
  return { stockReceiptId, lineIds };
}

/** Số lượng (ĐVC) của các dòng phiếu nhập đã bị trừ bởi phiếu xuất. > 0 nghĩa là hàng nhập đã được xuất. */
export async function receiptUsed(db: Conn, where: { purchaseVoucherId?: string; salesReturnId?: string; stockReceiptId?: string }) {
  const q = sql<{ used: string }>`
    SELECT COALESCE(SUM(a.quantity), 0)::text AS used
    FROM stock_issue_allocation a
    JOIN stock_receipt_line srl ON srl.line_id = a.stock_receipt_line_id
    JOIN stock_receipt sr ON sr.stock_receipt_id = srl.stock_receipt_id
    WHERE ${where.purchaseVoucherId ? sql`sr.purchase_voucher_id = ${where.purchaseVoucherId}` : where.salesReturnId ? sql`sr.sales_return_id = ${where.salesReturnId}` : sql`sr.stock_receipt_id = ${where.stockReceiptId}`}`;
  return Number((await q.execute(db.withoutPlugins())).rows[0]?.used ?? 0);
}

export async function assertReceiptNotUsed(db: Conn, where: { purchaseVoucherId?: string; salesReturnId?: string; stockReceiptId?: string }, message = 'Hàng nhập theo chứng từ này đã được xuất, không sửa hoặc xóa được.') {
  if ((await receiptUsed(db, where)) > 0) throw conflict(message);
}

export async function deleteReceipts(trx: Trx, where: { purchaseVoucherId?: string; salesReturnId?: string; stockReceiptId?: string }) {
  let q = trx.deleteFrom('stockReceipt');
  if (where.purchaseVoucherId) q = q.where('purchaseVoucherId', '=', where.purchaseVoucherId);
  else if (where.salesReturnId) q = q.where('salesReturnId', '=', where.salesReturnId);
  else if (where.stockReceiptId) q = q.where('stockReceiptId', '=', where.stockReceiptId);
  else throw badRequest('Thiếu điều kiện xóa phiếu nhập.');
  await q.execute();
}

export interface AllocationResult {
  allocated: number;
  amount: number;
  pending: number;
}

/**
 * Xuất kho theo FIFO: trừ dần vào các lớp nhập của hàng trong kho (lô chỉ định thì chỉ lớp đó), lớp nhập cũ trước.
 * `maxDate` (ngày hạch toán của phiếu xuất) chặn lớp nhập sau ngày xuất. Phần không đủ hàng để lại "chờ hàng về".
 */
export async function allocateFifo(trx: Trx, issueLineId: string, itemId: string, warehouseId: string, mainQuantity: number, opts: { lotNo?: string | null; layerId?: string | null; maxDate?: string } = {}): Promise<AllocationResult> {
  await sql`SELECT pg_advisory_xact_lock(hashtext('stock:' || ${itemId} || ':' || ${warehouseId}))`.execute(trx.withoutPlugins());
  const layers = await sql<{ line_id: string; remaining: string; unit_cost: string; remaining_amount: string }>`
    SELECT l.stock_receipt_line_id::text AS line_id, l.remaining_quantity::text AS remaining, l.unit_cost::text AS unit_cost, l.remaining_amount::text AS remaining_amount
    FROM v_stock_layer l
    JOIN stock_receipt sr ON sr.doc_no = l.doc_no AND sr.is_posted
    WHERE l.item_id = ${itemId} AND l.warehouse_id = ${warehouseId} AND l.remaining_quantity > 0
      ${opts.layerId ? sql`AND l.stock_receipt_line_id = ${opts.layerId}` : sql``}
      ${opts.lotNo ? sql`AND l.lot_no = ${opts.lotNo}` : sql``}
      ${opts.maxDate ? sql`AND sr.posting_date <= ${opts.maxDate}` : sql``}
    ORDER BY sr.posting_date, l.stock_receipt_line_id`.execute(trx.withoutPlugins());
  let left = mainQuantity;
  let amount = 0;
  for (const layer of layers.rows) {
    if (left <= 0) break;
    const take = Math.min(left, Number(layer.remaining));
    const cost = Number(layer.unit_cost);
    // Xuất hết lô thì lấy đúng phần tiền còn lại, không để lại vài đồng lẻ do làm tròn đơn giá.
    const part = take === Number(layer.remaining) ? Number(layer.remaining_amount) : Math.round(take * cost);
    await trx.insertInto('stockIssueAllocation').values({ stockIssueLineId: issueLineId, stockReceiptLineId: layer.line_id, quantity: take, unitCost: cost, amount: part }).execute();
    amount += part;
    left = Math.round((left - take) * 10000) / 10000;
  }
  return { allocated: Math.round((mainQuantity - left) * 10000) / 10000, amount, pending: left };
}

/*
 * Giá lô gồm thuế GTGT (dùng cho phân tích lãi lỗ, định giá bán), còn sổ cái ghi giá vốn chưa thuế vì thuế đầu vào đã ở TK 1331.
 * `share` = tỷ lệ thuế trong giá nhập của lô.
 */
export const vatShare = (vat: number, amount: number) => (amount ? vat / amount : 0);
export const vatIn = (cost: number, share: number) => Math.round(cost * share);

export interface IssueVat {
  lineId: string;
  lotId: string;
  cost: number;
  vat: number;
}

/** Giá vốn và phần thuế trong đó của từng lần trừ lô, theo dòng xuất, dòng bán hoặc số phiếu xuất. */
export async function issueVat(db: Conn, where: { issueLineId: string } | { salesVoucherLineId: string } | { salesVoucherId: string } | { issueNo: string; itemId: string }): Promise<IssueVat[]> {
  const filter =
    'issueLineId' in where
      ? sql`il.line_id = ${where.issueLineId}`
      : 'salesVoucherLineId' in where
        ? sql`il.sales_voucher_line_id = ${where.salesVoucherLineId}`
        : 'salesVoucherId' in where
          ? sql`si.sales_voucher_id = ${where.salesVoucherId}`
          : sql`lower(si.doc_no) = ${where.issueNo.toLocaleLowerCase('vi')} AND il.item_id = ${where.itemId}`;
  const rows = await sql<{ line_id: string; lot_id: string; cost: string; lot_vat: string; lot_amount: string }>`
    SELECT il.line_id::text, r.line_id::text AS lot_id, a.amount::text AS cost, r.vat_amount::text AS lot_vat, r.amount::text AS lot_amount
    FROM stock_issue_allocation a
    JOIN stock_issue_line il ON il.line_id = a.stock_issue_line_id
    JOIN stock_issue si ON si.stock_issue_id = il.stock_issue_id
    JOIN stock_receipt_line r ON r.line_id = a.stock_receipt_line_id
    WHERE ${filter}`.execute(db.withoutPlugins());
  return rows.rows.map((r) => ({ lineId: r.line_id, lotId: r.lot_id, cost: Number(r.cost), vat: vatIn(Number(r.cost), vatShare(Number(r.lot_vat), Number(r.lot_amount))) }));
}

export const totalVat = (rows: IssueVat[]) => rows.reduce((s, r) => s + r.vat, 0);
export const averageVatShare = (rows: IssueVat[]) => vatShare(totalVat(rows), rows.reduce((s, r) => s + r.cost, 0));
