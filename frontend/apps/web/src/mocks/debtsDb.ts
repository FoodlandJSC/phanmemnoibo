import {
  computeSalesReturnTotals,
  computeReturnTotals,
  computeSalesTotals,
  computeVoucherTotals,
  returnNumberOf,
  salesNumberOf,
  salesReturnNumberOf,
  type DebtDoc,
  type DebtKind,
  type DebtRow,
  type AccountObject,
} from '@foodland/shared';
import { accountObjectsDb } from './accountObjectsDb';
import { cashStore } from './cashStore';
import { clone, delay } from './delay';
import { debtOffsetStore } from './debtOffsetStore';
import { openingStore, partnerOpeningDocs } from './openingStore';
import { purchaseReturnStore } from './purchaseReturnStore';
import { purchaseStore } from './purchaseStore';
import { salesReturnStore } from './salesReturnStore';
import { salesStore } from './salesStore';

/**
 * Mô phỏng truy vấn công nợ của backend (`v_receivable_outstanding`, `v_payable_outstanding`).
 * Nợ phát sinh từ chứng từ **chưa thu (chưa thanh toán) tiền**; hàng trả lại **giảm trừ công nợ** trừ vào đúng
 * hóa đơn nếu gắn được với hóa đơn đó, không thì thành "thu trước, giảm trừ khác" của khách (nhà cung cấp).
 * Chưa có phiếu thu, phiếu chi nên chưa có số đã thu, đã trả.
 */
const blank = { invoiceDate: null, invoiceNo: '', dueDate: null } as const;

interface Sources {
  invoices: Map<string, DebtDoc & { partnerId: string }>;
  others: (DebtDoc & { partnerId: string })[];
}

/**
 * Phiếu thu (chi) lập ở Quỹ: phần trừ vào hóa đơn (`settlements`) giảm nợ của hóa đơn đó; phần dòng hạch toán
 * ghi vào TK công nợ (131 hoặc 331) mà không gắn hóa đơn nào là "thu (trả) trước" của đối tượng.
 */
function applyCash(
  kind: 'receipt' | 'payment',
  docKind: 'salesVoucher' | 'purchaseVoucher',
  account: '131' | '331',
  invoices: Sources['invoices'],
  asOf: string,
): Sources['others'] {
  const others: Sources['others'] = [];
  for (const v of cashStore.vouchers) {
    if (v.kind !== kind || v.postingDate > asOf) continue;
    const toPartner = new Map<string, number>();
    for (const line of v.lines) {
      const mine = kind === 'receipt' ? line.creditAccount === account : line.debitAccount === account;
      const partnerId = line.partnerId ?? v.partnerId;
      if (mine && partnerId) toPartner.set(partnerId, (toPartner.get(partnerId) ?? 0) + line.amount);
    }
    let applied = 0;
    for (const s of v.settlements) {
      if (s.docKind !== docKind && s.docKind !== 'opening') continue;
      const doc = invoices.get(s.docId);
      if (!doc) continue;
      const value = s.amount + s.discount;
      doc.settled += value;
      doc.outstanding -= value;
      doc.balance -= value;
      applied += s.amount;
    }
    for (const [partnerId, total] of toPartner) {
      const rest = total - applied;
      applied = 0;
      if (rest <= 0) continue;
      others.push({
        ...blank,
        id: `${v.id}:${partnerId}`,
        partnerId,
        docKind: 'cashVoucher',
        docId: v.id,
        postingDate: v.postingDate,
        voucherDate: v.voucherDate,
        voucherNo: v.voucherNo,
        description: v.reasonText,
        amount: 0,
        settled: 0,
        outstanding: 0,
        other: rest,
        balance: -rest,
        status: 'normal',
      });
    }
  }
  return others;
}

/**
 * Số dư đầu kỳ của TK 131 (331): khoản còn phải thu (trả) thu được như một hóa đơn; thu (trả) trước là giảm trừ.
 */
function applyOpening(kind: 'customer' | 'vendor', invoices: Sources['invoices'], others: Sources['others'], asOf: string) {
  for (const row of openingStore.partners) {
    if (row.kind !== kind || !row.accountNo.startsWith(kind === 'customer' ? '131' : '331')) continue;
    for (const doc of partnerOpeningDocs(row)) {
      if (doc.date > asOf) continue;
      const base = {
        partnerId: row.partnerId,
        docKind: 'opening' as const,
        docId: doc.id,
        postingDate: doc.date,
        voucherDate: doc.date,
        voucherNo: doc.docNo,
        invoiceNo: doc.invoiceNo,
        invoiceDate: doc.invoiceDate,
        dueDate: doc.dueDate,
        status: 'normal' as const,
        description: 'Số dư đầu kỳ',
        employeeId: doc.employeeId,
      };
      if (doc.owed > 0) {
        invoices.set(doc.id, { ...base, id: doc.id, amount: doc.amount, settled: doc.amount - doc.owed, outstanding: doc.owed, other: 0, balance: doc.owed });
      }
      if (doc.prepaid > 0) {
        others.push({ ...base, id: `${doc.id}-prepaid`, amount: 0, settled: 0, outstanding: 0, other: doc.prepaid, balance: -doc.prepaid });
      }
    }
  }
}

/**
 * Đối trừ chứng từ: phần "thu (trả) trước, giảm trừ khác" trừ vào hóa đơn còn nợ của cùng đối tượng. Số còn phải thu
 * (trả) của đối tượng không đổi; chỉ hóa đơn bớt nợ và dòng giảm trừ bớt số chưa đối trừ.
 */
function applyOffsets(kind: DebtKind, invoices: Sources['invoices'], others: Sources['others'], asOf: string) {
  for (const offset of debtOffsetStore.offsets) {
    if (offset.kind !== kind || offset.offsetDate > asOf) continue;
    for (const line of offset.lines) {
      const doc = invoices.get(line.debtDocId);
      const payment = others.find((o) => o.id === line.paymentDocId);
      if (!doc || !payment) continue;
      doc.settled += line.amount;
      doc.outstanding -= line.amount;
      doc.balance -= line.amount;
      doc.offsetDone = (doc.offsetDone ?? 0) + line.amount;
      payment.other -= line.amount;
      payment.balance += line.amount;
      payment.offsetDone = (payment.offsetDone ?? 0) + line.amount;
    }
  }
  // Dòng giảm trừ đã đối trừ hết thì không còn trong danh sách công nợ.
  for (let i = others.length - 1; i >= 0; i--) if (others[i]!.other <= 0 && others[i]!.offsetDone) others.splice(i, 1);
}

/** Bù trừ công nợ: số bù trừ giảm nợ hóa đơn phải thu và hóa đơn phải trả của cùng đối tượng. */
function applyNettings(kind: DebtKind, invoices: Sources['invoices'], asOf: string) {
  for (const netting of debtOffsetStore.nettings) {
    if (netting.date > asOf) continue;
    for (const line of kind === 'receivable' ? netting.receivables : netting.payables) {
      const doc = invoices.get(line.docId);
      if (!doc) continue;
      doc.settled += line.amount;
      doc.outstanding -= line.amount;
      doc.balance -= line.amount;
    }
  }
}

function receivableSources(asOf: string): Sources {
  const invoices: Sources['invoices'] = new Map();
  const lineVoucher = new Map<string, string>();
  for (const v of salesStore.vouchers) {
    v.lines.forEach((l) => lineVoucher.set(l.id, v.id));
    if (v.isPaid || v.postingDate > asOf) continue;
    const amount = computeSalesTotals(v.lines).payableAmount;
    invoices.set(v.id, {
      id: v.id,
      partnerId: v.customerId,
      docKind: 'salesVoucher',
      docId: v.id,
      postingDate: v.postingDate,
      voucherDate: v.voucherDate,
      voucherNo: salesNumberOf(v),
      invoiceDate: v.invoiceNo ? v.invoiceDate : null,
      invoiceNo: v.invoiceNo,
      dueDate: v.dueDate,
      amount,
      settled: 0,
      outstanding: amount,
      other: 0,
      balance: amount,
      status: 'normal',
      description: v.description,
      paymentTerm: v.paymentTerm ?? '',
      employeeId: v.salesPersonId,
    });
  }
  const others: Sources['others'] = [];
  applyOpening('customer', invoices, others, asOf);
  others.push(...applyCash('receipt', 'salesVoucher', '131', invoices, asOf));
  for (const r of salesReturnStore.returns) {
    if (r.settlement !== 'offsetDebt' || r.postingDate > asOf) continue;
    const total = computeSalesReturnTotals(r.lines).payableAmount;
    // Mỗi dòng trả lại trừ vào hóa đơn gốc nếu hóa đơn đó còn nợ; phần còn lại là giảm trừ khác.
    let applied = 0;
    for (const line of r.lines) {
      const doc = invoices.get(lineVoucher.get(line.salesVoucherLineId ?? '') ?? '');
      if (!doc) continue;
      const value = line.amount - line.discountAmount + line.vatAmount;
      doc.settled += value;
      doc.outstanding -= value;
      doc.balance -= value;
      applied += value;
    }
    if (total - applied !== 0) {
      others.push({
        ...blank,
        id: r.id,
        partnerId: r.customerId,
        docKind: 'salesReturn',
        docId: r.id,
        postingDate: r.postingDate,
        voucherDate: r.voucherDate,
        voucherNo: salesReturnNumberOf(r),
        amount: 0,
        settled: 0,
        outstanding: 0,
        other: total - applied,
        balance: -(total - applied),
        status: 'normal',
      });
    }
  }
  applyOffsets('receivable', invoices, others, asOf);
  applyNettings('receivable', invoices, asOf);
  return { invoices, others };
}

function payableSources(asOf: string): Sources {
  const invoices: Sources['invoices'] = new Map();
  const lineVoucher = new Map<string, string>();
  for (const v of purchaseStore.vouchers) {
    v.lines.forEach((l) => lineVoucher.set(l.id, v.id));
    if (v.isPaid || v.postingDate > asOf) continue;
    const amount = computeVoucherTotals(v.lines, v.shippingPayee, v.shippingFee).payableAmount;
    invoices.set(v.id, {
      id: v.id,
      partnerId: v.supplierId,
      docKind: 'purchaseVoucher',
      docId: v.id,
      postingDate: v.postingDate,
      voucherDate: v.voucherDate,
      voucherNo: v.voucherNo,
      invoiceDate: v.invoiceNo ? v.invoiceDate : null,
      invoiceNo: v.invoiceNo,
      dueDate: v.dueDate,
      amount,
      settled: 0,
      outstanding: amount,
      other: 0,
      balance: amount,
      status: 'normal',
      description: v.description,
      paymentTerm: v.paymentTerm ?? '',
      employeeId: v.buyerId,
    });
  }
  const others: Sources['others'] = [];
  applyOpening('vendor', invoices, others, asOf);
  others.push(...applyCash('payment', 'purchaseVoucher', '331', invoices, asOf));
  for (const r of purchaseReturnStore.returns) {
    if (r.settlement !== 'offsetDebt' || r.postingDate > asOf) continue;
    const total = computeReturnTotals(r.lines).payableAmount;
    let applied = 0;
    for (const line of r.lines) {
      const doc = invoices.get(lineVoucher.get(line.purchaseVoucherLineId ?? '') ?? '');
      if (!doc) continue;
      const value = line.amount + line.vatAmount;
      doc.settled += value;
      doc.outstanding -= value;
      doc.balance -= value;
      applied += value;
    }
    if (total - applied !== 0) {
      others.push({
        ...blank,
        id: r.id,
        partnerId: r.supplierId,
        docKind: 'purchaseReturn',
        docId: r.id,
        postingDate: r.postingDate,
        voucherDate: r.voucherDate,
        voucherNo: returnNumberOf(r),
        amount: 0,
        settled: 0,
        outstanding: 0,
        other: total - applied,
        balance: -(total - applied),
        status: 'normal',
      });
    }
  }
  applyOffsets('payable', invoices, others, asOf);
  applyNettings('payable', invoices, asOf);
  return { invoices, others };
}

function toRow(partner: AccountObject, docs: DebtDoc[]): DebtRow {
  const invoiceOutstanding = docs.reduce((sum, d) => sum + d.outstanding, 0);
  const other = docs.reduce((sum, d) => sum + d.other, 0);
  return {
    partnerId: partner.id,
    code: partner.code,
    name: partner.name,
    invoiceOutstanding,
    other,
    balance: invoiceOutstanding - other,
    address: partner.address,
    taxCode: partner.taxCode,
    // Tổ chức: Điện thoại. Cá nhân: ĐT di động.
    phone: partner.isOrganization ? partner.phone : partner.landline,
    mobile: partner.isOrganization ? '' : partner.phone,
    fax: partner.fax,
    email: partner.email,
    contactName: partner.contactName,
    contactMobile: partner.contactMobile,
    contactEmail: partner.contactEmail,
    province: partner.province,
    ward: partner.ward,
    groupCodes: partner.groupCodes,
    docs: docs.sort((a, b) => a.postingDate.localeCompare(b.postingDate) || a.voucherNo.localeCompare(b.voucherNo)),
  };
}

export const debtsDb = {
  /** Công nợ tính đến hết ngày `asOf`; chỉ liệt kê đối tượng còn số dư. */
  async list(kind: DebtKind, asOf: string): Promise<DebtRow[]> {
    await delay();
    const { invoices, others } = kind === 'receivable' ? receivableSources(asOf) : payableSources(asOf);
    const byPartner = new Map<string, DebtDoc[]>();
    for (const doc of [...invoices.values(), ...others]) {
      const { partnerId, ...rest } = doc;
      byPartner.set(partnerId, [...(byPartner.get(partnerId) ?? []), rest]);
    }
    const partners = await accountObjectsDb.list();
    return clone(
      [...byPartner]
        .flatMap(([id, docs]) => {
          const partner = partners.find((p) => p.id === id);
          return partner ? [toRow(partner, docs)] : [];
        })
        .filter((row) => row.balance !== 0 || row.invoiceOutstanding !== 0)
        .sort((a, b) => a.code.localeCompare(b.code)),
    );
  },
};
