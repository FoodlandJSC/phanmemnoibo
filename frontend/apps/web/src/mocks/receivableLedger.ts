/**
 * Sổ chi tiết TK 131 theo từng bút toán, dựng từ chứng từ. Cùng nguồn và cùng quy tắc với `debtsDb` để số trên
 * báo cáo khớp trang Công nợ: chứng từ bán chưa thu tiền, hàng bán trả lại giảm trừ công nợ, phiếu thu (Quỹ, Ngân
 * hàng) ghi Có 131 và số dư đầu kỳ.
 */
import { salesNumberOf, salesReturnNumberOf, type ID, type ISODate } from '@foodland/shared';
import { cashStore } from './cashStore';
import { debtOffsetStore } from './debtOffsetStore';
import { sortEntries, type Entry } from './debtReportParts';
import { openingStore, partnerOpeningDocs } from './openingStore';
import { salesReturnStore } from './salesReturnStore';
import { salesStore } from './salesStore';


/** Mọi bút toán đến hết ngày `to`, xếp theo ngày rồi số chứng từ. */
export function receivableEntries(to: ISODate): Entry[] {
  const entries: Entry[] = [];

  for (const row of openingStore.partners) {
    if (row.kind !== 'customer' || !row.accountNo.startsWith('131')) continue;
    for (const doc of partnerOpeningDocs(row)) {
      if (doc.date > to || (doc.owed <= 0 && doc.prepaid <= 0)) continue;
      entries.push({
        id: `op-${doc.id}`,
        partnerId: row.partnerId,
        postingDate: doc.date,
        voucherDate: doc.date,
        voucherNo: doc.docNo,
        docKind: 'opening',
        docId: doc.id,
        category: 'opening',
        description: 'Số dư đầu kỳ',
        general: '',
        account: '',
        debit: Math.max(doc.owed, 0),
        credit: Math.max(doc.prepaid, 0),
        employeeId: doc.employeeId,
      });
    }
  }

  const customerOfVoucher = new Map<ID, ID>();
  for (const v of salesStore.vouchers) {
    customerOfVoucher.set(v.id, v.customerId);
    if (v.isPaid || v.postingDate > to) continue;
    const base = {
      partnerId: v.customerId,
      postingDate: v.postingDate,
      voucherDate: v.voucherDate,
      voucherNo: salesNumberOf(v),
      docKind: 'salesVoucher' as const,
      docId: v.id,
      general: v.description,
      employeeId: v.salesPersonId,
    };
    for (const line of v.lines) {
      entries.push({
        ...base,
        id: line.id,
        category: 'goods',
        description: line.itemName,
        account: line.revenueAccount,
        debit: line.amount,
        credit: 0,
        itemName: line.itemName,
        unit: line.unit,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
      });
      if (line.discountAmount) {
        entries.push({ ...base, id: `${line.id}-ck`, category: 'discount', description: `Chiết khấu - ${line.itemName}`, account: line.discountAccount || '5211', debit: 0, credit: line.discountAmount });
      }
      if (line.vatAmount) {
        entries.push({ ...base, id: `${line.id}-vat`, category: 'vat', description: `Thuế GTGT - ${line.itemName}`, account: line.vatAccount || '33311', debit: line.vatAmount, credit: 0 });
      }
    }
  }

  for (const r of salesReturnStore.returns) {
    if (r.settlement !== 'offsetDebt' || r.postingDate > to) continue;
    for (const line of r.lines) {
      entries.push({
        id: `ret-${line.id}`,
        partnerId: r.customerId,
        postingDate: r.postingDate,
        voucherDate: r.voucherDate,
        voucherNo: salesReturnNumberOf(r),
        docKind: 'salesReturn',
        docId: r.id,
        category: 'return',
        description: `Hàng bán trả lại - ${line.itemName}`,
        general: '',
        account: line.returnAccount || '5212',
        debit: 0,
        credit: line.amount - line.discountAmount + line.vatAmount,
        employeeId: r.salesPersonId,
        itemName: line.itemName,
        unit: line.unit,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
      });
    }
  }

  for (const v of cashStore.vouchers) {
    if (v.kind !== 'receipt' || v.postingDate > to) continue;
    const base = { postingDate: v.postingDate, voucherDate: v.voucherDate, voucherNo: v.voucherNo, docKind: 'cashVoucher' as const, docId: v.id, general: v.reasonText, employeeId: null };
    for (const line of v.lines) {
      const customerId = line.partnerId ?? v.partnerId;
      if (line.creditAccount !== '131' || !customerId) continue;
      entries.push({ ...base, id: `${v.id}-${line.id}`, partnerId: customerId, category: 'cash', description: line.description || v.reasonText, account: line.debitAccount, debit: 0, credit: line.amount });
    }
    // Chiết khấu thanh toán nằm ở phần đối trừ hóa đơn, không phải dòng hạch toán của phiếu thu.
    for (const s of v.settlements) {
      if (!s.discount) continue;
      const customerId = customerOfVoucher.get(s.docId) ?? v.partnerId;
      if (!customerId) continue;
      entries.push({ ...base, id: `${v.id}-ck-${s.docId}`, partnerId: customerId, category: 'paymentDiscount', description: 'Chiết khấu thanh toán', account: '635', debit: 0, credit: s.discount });
    }
  }

  // Bù trừ công nợ giảm phải thu như một khoản đã thu.
  for (const n of debtOffsetStore.nettings) {
    if (n.date > to) continue;
    entries.push({
      id: `${n.id}-131`,
      partnerId: n.partnerId,
      postingDate: n.date,
      voucherDate: n.date,
      voucherNo: n.voucherNo,
      docKind: 'netting',
      docId: n.id,
      category: 'cash',
      description: n.description,
      general: n.description,
      account: '331',
      debit: 0,
      credit: n.amount,
      employeeId: null,
    });
  }

  return sortEntries(entries);
}
