import { sql, type Transaction } from 'kysely';
import type { DB } from '@/db/schema';

type Trx = Transaction<DB>;

export interface GlEntry {
  refLineId?: string | null;
  debitAccount: string;
  creditAccount: string;
  amountOc: number;
  amount: number;
  description?: string | null;
  accountObjectId?: string | null;
  employeeId?: string | null;
  itemId?: string | null;
  expenseItem?: string | null;
  department?: string | null;
  project?: string | null;
  costObject?: string | null;
  debitFundId?: string | null;
  creditFundId?: string | null;
}

export interface GlDoc {
  refType: string;
  refId: string;
  postingDate: string;
  docDate: string;
  docNo: string;
  currencyCode: string;
}

/** Ghi lại bút toán của một chứng từ: xóa cũ rồi ghi mới trong cùng giao dịch. Dòng số tiền 0 bị bỏ qua. */
export async function replaceGl(trx: Trx, doc: GlDoc, entries: GlEntry[]) {
  await trx.deleteFrom('generalLedger').where('refType', '=', doc.refType).where('refId', '=', doc.refId).execute();
  const rows = entries.filter((e) => e.amount !== 0 || e.amountOc !== 0);
  if (rows.length === 0) return;
  await trx
    .insertInto('generalLedger')
    .values(
      rows.map((e) => ({
        refType: doc.refType,
        refId: doc.refId,
        refLineId: e.refLineId ?? null,
        postingDate: doc.postingDate,
        docDate: doc.docDate,
        docNo: doc.docNo,
        description: e.description ?? null,
        debitAccount: e.debitAccount,
        creditAccount: e.creditAccount,
        amountOc: e.amountOc,
        amount: e.amount,
        currencyCode: doc.currencyCode,
        accountObjectId: e.accountObjectId ?? null,
        employeeId: e.employeeId ?? null,
        itemId: e.itemId ?? null,
        expenseItem: e.expenseItem ?? null,
        department: e.department ?? null,
        project: e.project ?? null,
        costObject: e.costObject ?? null,
        debitFundId: e.debitFundId ?? null,
        creditFundId: e.creditFundId ?? null,
      })),
    )
    .execute();
}

export async function deleteGl(trx: Trx, refType: string, refId: string) {
  await sql`DELETE FROM general_ledger WHERE ref_type = ${refType} AND ref_id = ${refId}`.execute(trx);
}
