import {
  type DebtDoc,
  type DebtKind,
  type DebtNetting,
  type DebtNettingLine,
  type DebtOffset,
  type DebtOffsetLine,
  type ID,
  type ISODate,
  type OffsetCandidates,
  type OffsetPartnerRow,
  type OffsetPreview,
} from '@foodland/shared';
import { cashStore } from './cashStore';
import { clone, delay } from './delay';
import { debtOffsetStore } from './debtOffsetStore';
import { debtsDb } from './debtsDb';
import { nextNumber } from './numbering';

export interface AmountOf {
  docId: ID;
  amount: number;
}

const oldestFirst = (a: DebtDoc, b: DebtDoc) => a.voucherDate.localeCompare(b.voucherDate) || a.voucherNo.localeCompare(b.voucherNo);
const total = (list: { amount: number }[]) => list.reduce((sum, x) => sum + x.amount, 0);

const candidatesOf = (docs: DebtDoc[]): OffsetCandidates => ({
  payments: docs.filter((d) => d.other > 0).sort(oldestFirst),
  debts: docs.filter((d) => d.outstanding > 0).sort(oldestFirst),
});

/** Ghép lần lượt chứng từ thanh toán cũ nhất với chứng từ công nợ cũ nhất cho tới khi hết số đối trừ. */
function pair(payments: { doc: DebtDoc; amount: number }[], debts: { doc: DebtDoc; amount: number }[]): DebtOffsetLine[] {
  const lines: DebtOffsetLine[] = [];
  const left = debts.map((d) => ({ ...d }));
  let index = 0;
  for (const payment of payments) {
    let rest = payment.amount;
    while (rest > 0 && index < left.length) {
      const debt = left[index]!;
      const part = Math.min(rest, debt.amount);
      if (part > 0) {
        lines.push({
          id: `${payment.doc.id}>${debt.doc.id}`,
          paymentDocId: payment.doc.id,
          paymentKind: payment.doc.docKind,
          paymentDate: payment.doc.voucherDate,
          paymentNo: payment.doc.voucherNo,
          debtDocId: debt.doc.id,
          debtKind: debt.doc.docKind,
          debtDate: debt.doc.voucherDate,
          debtNo: debt.doc.voucherNo,
          invoiceNo: debt.doc.invoiceNo,
          amount: part,
        });
        debt.amount -= part;
        rest -= part;
      }
      if (debt.amount <= 0) index++;
    }
  }
  return lines;
}

/** Số đối trừ tự động: chia cho chứng từ cũ trước, bằng nhỏ hơn của tổng thanh toán và tổng công nợ. */
function autoAmounts(candidates: OffsetCandidates) {
  const target = Math.min(
    candidates.payments.reduce((sum, d) => sum + d.other, 0),
    candidates.debts.reduce((sum, d) => sum + d.outstanding, 0),
  );
  const take = (docs: DebtDoc[], remain: (d: DebtDoc) => number) => {
    let left = target;
    return docs.flatMap((doc) => {
      const part = Math.min(remain(doc), left);
      left -= part;
      return part > 0 ? [{ doc, amount: part }] : [];
    });
  };
  return { payments: take(candidates.payments, (d) => d.other), debts: take(candidates.debts, (d) => d.outstanding) };
}

let counter = 0;
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${++counter}`;

function record(kind: DebtKind, partnerId: ID, date: ISODate, lines: DebtOffsetLine[]) {
  const offset: DebtOffset = { id: newId('off'), kind, partnerId, offsetDate: date, lines: lines.map((l) => ({ ...l, id: newId('ol') })) };
  debtOffsetStore.offsets.push(offset);
  return offset;
}

export const offsetDb = {
  /** Chứng từ thanh toán chưa đối trừ và chứng từ công nợ còn nợ của một đối tượng. */
  async candidates(kind: DebtKind, partnerId: ID, asOf: ISODate): Promise<OffsetCandidates> {
    const rows = await debtsDb.list(kind, asOf);
    return clone(candidatesOf(rows.find((r) => r.partnerId === partnerId)?.docs ?? []));
  },

  /** Đối tượng vừa có thanh toán chưa đối trừ vừa có công nợ còn nợ. */
  async partners(kind: DebtKind, asOf: ISODate): Promise<OffsetPartnerRow[]> {
    const rows = await debtsDb.list(kind, asOf);
    return rows
      .map((row): OffsetPartnerRow => {
        const c = candidatesOf(row.docs);
        return {
          partnerId: row.partnerId,
          code: row.code,
          name: row.name,
          groupCodes: row.groupCodes,
          taxCode: row.taxCode,
          address: row.address,
          paymentTotal: c.payments.reduce((sum, d) => sum + d.other, 0),
          debtTotal: c.debts.reduce((sum, d) => sum + d.outstanding, 0),
        };
      })
      .filter((row) => row.paymentTotal > 0 && row.debtTotal > 0);
  },

  /** Đối trừ một đối tượng theo số tiền người dùng chọn cho từng chứng từ. */
  async create(kind: DebtKind, partnerId: ID, date: ISODate, payments: AmountOf[], debts: AmountOf[]): Promise<DebtOffset> {
    await delay();
    const candidates = await this.candidates(kind, partnerId, date);
    const resolve = (list: AmountOf[], pool: DebtDoc[], remain: (d: DebtDoc) => number, label: string) =>
      list
        .filter((x) => x.amount > 0)
        .map((x) => {
          const doc = pool.find((d) => d.id === x.docId);
          if (!doc) throw new Error(`Không tìm thấy ${label} cần đối trừ.`);
          if (x.amount > remain(doc)) throw new Error(`${label} ${doc.voucherNo}: số đối trừ vượt số còn lại.`);
          return { doc, amount: x.amount };
        });
    const p = resolve(payments, candidates.payments, (d) => d.other, 'Chứng từ thanh toán');
    const d = resolve(debts, candidates.debts, (x) => x.outstanding, 'Chứng từ công nợ');
    if (!p.length || !d.length) throw new Error('Chọn chứng từ thanh toán và chứng từ công nợ cần đối trừ.');
    if (total(p) !== total(d)) throw new Error('Tổng số đối trừ của chứng từ thanh toán phải bằng tổng số đối trừ của chứng từ công nợ.');
    return clone(record(kind, partnerId, date, pair(p, d)));
  },

  /** Bước 2 của đối trừ nhiều đối tượng: tính sẵn kết quả đối trừ tự động, chưa lưu. */
  async preview(kind: DebtKind, partnerIds: ID[], date: ISODate): Promise<OffsetPreview[]> {
    const rows = await debtsDb.list(kind, date);
    return partnerIds.flatMap((id) => {
      const row = rows.find((r) => r.partnerId === id);
      if (!row) return [];
      const c = candidatesOf(row.docs);
      const auto = autoAmounts(c);
      const pairs = pair(auto.payments, auto.debts);
      return [
        {
          partnerId: id,
          code: row.code,
          name: row.name,
          paymentBefore: c.payments.reduce((sum, d) => sum + d.other, 0),
          paymentOffset: total(pairs),
          debtBefore: c.debts.reduce((sum, d) => sum + d.outstanding, 0),
          debtOffset: total(pairs),
          pairs,
        },
      ];
    });
  },

  /** Lưu kết quả của `preview`. */
  async commit(kind: DebtKind, date: ISODate, previews: OffsetPreview[]): Promise<number> {
    await delay();
    const fresh = await this.preview(kind, previews.map((p) => p.partnerId), date);
    let count = 0;
    for (const preview of fresh) {
      if (!preview.pairs.length) continue;
      record(kind, preview.partnerId, date, preview.pairs);
      count++;
    }
    return count;
  },

  /** Các cặp đã đối trừ của một đối tượng, để bỏ đối trừ. */
  async lines(kind: DebtKind, partnerId: ID): Promise<(DebtOffsetLine & { offsetId: ID; offsetDate: ISODate })[]> {
    return clone(
      debtOffsetStore.offsets
        .filter((o) => o.kind === kind && o.partnerId === partnerId)
        .flatMap((o) => o.lines.map((l) => ({ ...l, offsetId: o.id, offsetDate: o.offsetDate }))),
    );
  },

  async remove(kind: DebtKind, lineIds: ID[]): Promise<number> {
    await delay();
    const gone = new Set(lineIds);
    let count = 0;
    for (const offset of debtOffsetStore.offsets) {
      if (offset.kind !== kind) continue;
      const before = offset.lines.length;
      offset.lines = offset.lines.filter((l) => !gone.has(l.id));
      count += before - offset.lines.length;
    }
    debtOffsetStore.offsets = debtOffsetStore.offsets.filter((o) => o.lines.length > 0);
    return count;
  },

  /** Đối tượng còn nợ ở ít nhất một bên: lấy hóa đơn của cả 131 và 331. */
  async nettingPartners(asOf: ISODate): Promise<{ id: ID; code: string; name: string; receivable: number; payable: number }[]> {
    const [receivable, payable] = await Promise.all([debtsDb.list('receivable', asOf), debtsDb.list('payable', asOf)]);
    const map = new Map<ID, { id: ID; code: string; name: string; receivable: number; payable: number }>();
    for (const r of receivable) map.set(r.partnerId, { id: r.partnerId, code: r.code, name: r.name, receivable: r.invoiceOutstanding, payable: 0 });
    for (const r of payable) map.set(r.partnerId, { ...(map.get(r.partnerId) ?? { id: r.partnerId, code: r.code, name: r.name, receivable: 0 }), payable: r.invoiceOutstanding });
    return [...map.values()].sort((a, b) => a.code.localeCompare(b.code));
  },

  async nettingDocs(partnerId: ID, asOf: ISODate): Promise<{ receivables: DebtDoc[]; payables: DebtDoc[] }> {
    const [receivable, payable] = await Promise.all([this.candidates('receivable', partnerId, asOf), this.candidates('payable', partnerId, asOf)]);
    return { receivables: receivable.debts, payables: payable.debts };
  },

  async netting(args: { partnerId: ID; code: string; name: string; date: ISODate; receivables: AmountOf[]; payables: AmountOf[]; description?: string }): Promise<DebtNetting> {
    await delay();
    const docs = await this.nettingDocs(args.partnerId, args.date);
    const resolve = (list: AmountOf[], pool: DebtDoc[], label: string): DebtNettingLine[] =>
      list
        .filter((x) => x.amount > 0)
        .map((x) => {
          const doc = pool.find((d) => d.id === x.docId);
          if (!doc) throw new Error(`Không tìm thấy chứng từ ${label}.`);
          if (x.amount > doc.outstanding) throw new Error(`Chứng từ ${doc.voucherNo}: số bù trừ vượt số còn nợ.`);
          return { docId: doc.id, docKind: doc.docKind, docDate: doc.voucherDate, docNo: doc.voucherNo, invoiceNo: doc.invoiceNo, amount: x.amount };
        });
    const receivables = resolve(args.receivables, docs.receivables, 'phải thu');
    const payables = resolve(args.payables, docs.payables, 'phải trả');
    if (!receivables.length || !payables.length) throw new Error('Chọn chứng từ phải thu và chứng từ phải trả cần bù trừ.');
    if (total(receivables) !== total(payables)) throw new Error('Tổng số bù trừ của chứng từ phải thu phải bằng tổng số bù trừ của chứng từ phải trả.');
    const used = [...debtOffsetStore.nettings.map((n) => n.voucherNo), ...cashStore.vouchers.map((v) => v.voucherNo)];
    const voucher: DebtNetting = {
      id: newId('btcn'),
      voucherNo: nextNumber('BT', 5, 0, used),
      partnerId: args.partnerId,
      partnerCode: args.code,
      partnerName: args.name,
      date: args.date,
      description: args.description || `Bù trừ công nợ với ${args.name}`,
      receivables,
      payables,
      amount: total(receivables),
    };
    debtOffsetStore.nettings.push(voucher);
    return clone(voucher);
  },
};
