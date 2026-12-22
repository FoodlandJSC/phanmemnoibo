/**
 * Đối trừ sau khi nạp. MISA của công ty gần như không đối trừ tiền thu, chi vào từng hóa đơn (bảng đối trừ chỉ có vài
 * chục dòng), nên nếu giữ nguyên thì màn hình Công nợ hiện cả số đã mua bán lẫn số đã trả đều "còn treo". [GIẢ ĐỊNH]
 * Trừ theo thứ tự cũ nhất trước, bằng chính chức năng Đối trừ chứng từ của phần mềm (bỏ đối trừ được trên giao diện).
 * Số dư từng đối tượng không đổi.
 */
import type { Kysely } from 'kysely';
import type { DebtDoc, DebtKind } from '@foodland/shared';
import type { DB } from '@/db/schema';
import { DebtsService } from '@/modules/ledger/debts.service';

const byDate = (a: DebtDoc, b: DebtDoc) => a.voucherDate.localeCompare(b.voucherDate) || a.voucherNo.localeCompare(b.voucherNo);
const cents = (n: number) => Math.round(n * 100);

export async function offsetOldestFirst(db: Kysely<DB>, userId: string, asOf: string) {
  const result: Record<DebtKind, { lines: number; amount: number }> = { receivable: { lines: 0, amount: 0 }, payable: { lines: 0, amount: 0 } };
  for (const kind of ['receivable', 'payable'] as const) {
    const rows = await new DebtsService(db).list(kind, asOf);
    await db.transaction().execute(async (trx) => {
      for (const row of rows) {
        const debts = row.docs.filter((d) => d.outstanding > 0).sort(byDate).map((doc) => ({ doc, left: cents(doc.outstanding) }));
        const payments = row.docs.filter((d) => d.other > 0).sort(byDate).map((doc) => ({ doc, left: cents(doc.other) }));
        // Mỗi ngày đối trừ (ngày của chứng từ đến sau trong cặp) một phiếu, để xem công nợ theo ngày cũ vẫn đúng.
        const perDate = new Map<string, { payment: DebtDoc; debt: DebtDoc; amount: number }[]>();
        for (let p = 0, d = 0; p < payments.length && d < debts.length; ) {
          const payment = payments[p]!;
          const debt = debts[d]!;
          const part = Math.min(payment.left, debt.left);
          const date = payment.doc.voucherDate > debt.doc.voucherDate ? payment.doc.voucherDate : debt.doc.voucherDate;
          const group = perDate.get(date) ?? [];
          group.push({ payment: payment.doc, debt: debt.doc, amount: part / 100 });
          perDate.set(date, group);
          payment.left -= part;
          debt.left -= part;
          if (payment.left <= 0) p++;
          if (debt.left <= 0) d++;
        }
        for (const [date, lines] of perDate) {
          const offset = await trx.insertInto('debtOffset').values({ kind: kind === 'receivable' ? 'RECEIVABLE' : 'PAYABLE', accountObjectId: row.partnerId, offsetDate: date, createdBy: userId }).returning('offsetId').executeTakeFirstOrThrow();
          await trx.insertInto('debtOffsetLine').values(lines.map(({ payment, debt, amount }) => ({
            offsetId: offset.offsetId,
            paymentDocId: payment.id, paymentKind: payment.docKind, paymentDate: payment.voucherDate, paymentNo: payment.voucherNo,
            debtDocId: debt.id, debtKind: debt.docKind, debtDate: debt.voucherDate, debtNo: debt.voucherNo, invoiceNo: debt.invoiceNo,
            amount,
          }))).execute();
          result[kind].lines += lines.length;
          result[kind].amount += lines.reduce((s, l) => s + l.amount, 0);
        }
      }
    });
  }
  return result;
}
