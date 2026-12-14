/**
 * Sổ chi tiết TK 331 theo từng bút toán, dựng từ chứng từ. Cùng nguồn và cùng quy tắc với `debtsDb` để số trên
 * báo cáo khớp trang Công nợ: chứng từ mua chưa thanh toán, hàng mua trả lại giảm trừ công nợ, phiếu chi (Quỹ,
 * Ngân hàng) ghi Nợ 331 và số dư đầu kỳ.
 */
import { returnNumberOf, type ID, type ISODate } from '@foodland/shared';
import { cashStore } from './cashStore';
import { debtOffsetStore } from './debtOffsetStore';
import { sortEntries, type Entry } from './debtReportParts';
import { openingStore, partnerOpeningDocs } from './openingStore';
import { purchaseReturnStore } from './purchaseReturnStore';
import { purchaseStore } from './purchaseStore';

/** Mọi bút toán đến hết ngày `to`, xếp theo ngày rồi số chứng từ. */
export function payableEntries(to: ISODate): Entry[] {
  const entries: Entry[] = [];

  for (const row of openingStore.partners) {
    if (row.kind !== 'vendor' || !row.accountNo.startsWith('331')) continue;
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
        debit: Math.max(doc.prepaid, 0),
        credit: Math.max(doc.owed, 0),
        employeeId: doc.employeeId,
      });
    }
  }

  const supplierOfVoucher = new Map<ID, ID>();
  for (const v of purchaseStore.vouchers) {
    supplierOfVoucher.set(v.id, v.supplierId);
    if (v.isPaid || v.postingDate > to) continue;
    const base = {
      partnerId: v.supplierId,
      postingDate: v.postingDate,
      voucherDate: v.voucherDate,
      voucherNo: v.voucherNo,
      docKind: 'purchaseVoucher' as const,
      docId: v.id,
      general: v.description,
      employeeId: v.buyerId,
      debit: 0,
    };
    for (const line of v.lines) {
      // Chiết khấu trừ thẳng vào giá trị hàng, không ghi riêng trên TK 331.
      entries.push({
        ...base,
        id: line.id,
        category: 'goods',
        description: line.itemName,
        account: line.debitAccount,
        credit: line.amount - line.discountAmount,
        itemName: line.itemName,
        unit: line.unit,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
      });
      if (line.vatAmount) {
        entries.push({ ...base, id: `${line.id}-vat`, category: 'vat', description: `Thuế GTGT - ${line.itemName}`, account: line.vatAccount || '1331', credit: line.vatAmount });
      }
    }
    if (v.shippingPayee === 'supplier' && v.shippingFee) {
      entries.push({ ...base, id: `${v.id}-ship`, category: 'shipping', description: 'Phí vận chuyển', account: '1562', credit: v.shippingFee });
    }
  }

  for (const r of purchaseReturnStore.returns) {
    if (r.settlement !== 'offsetDebt' || r.postingDate > to) continue;
    for (const line of r.lines) {
      entries.push({
        id: `ret-${line.id}`,
        partnerId: r.supplierId,
        postingDate: r.postingDate,
        voucherDate: r.voucherDate,
        voucherNo: returnNumberOf(r),
        docKind: 'purchaseReturn',
        docId: r.id,
        category: 'return',
        description: `Hàng mua trả lại - ${line.itemName}`,
        general: r.description,
        account: line.creditAccount || '1561',
        debit: line.amount + line.vatAmount,
        credit: 0,
        employeeId: r.buyerId,
        itemName: line.itemName,
        unit: line.unit,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
      });
    }
  }

  for (const v of cashStore.vouchers) {
    if (v.kind !== 'payment' || v.postingDate > to) continue;
    const base = { postingDate: v.postingDate, voucherDate: v.voucherDate, voucherNo: v.voucherNo, docKind: 'cashVoucher' as const, docId: v.id, general: v.reasonText, employeeId: null, credit: 0 };
    for (const line of v.lines) {
      const partnerId = line.partnerId ?? v.partnerId;
      if (line.debitAccount !== '331' || !partnerId) continue;
      entries.push({ ...base, id: `${v.id}-${line.id}`, partnerId, category: 'cash', description: line.description || v.reasonText, account: line.creditAccount, debit: line.amount });
    }
    // Chiết khấu thanh toán nằm ở phần đối trừ hóa đơn, không phải dòng hạch toán của phiếu chi.
    for (const s of v.settlements) {
      if (!s.discount) continue;
      const partnerId = supplierOfVoucher.get(s.docId) ?? v.partnerId;
      if (!partnerId) continue;
      entries.push({ ...base, id: `${v.id}-ck-${s.docId}`, partnerId, category: 'paymentDiscount', description: 'Chiết khấu thanh toán', account: '515', debit: s.discount });
    }
  }

  // Bù trừ công nợ giảm phải trả như một khoản đã trả.
  for (const n of debtOffsetStore.nettings) {
    if (n.date > to) continue;
    entries.push({
      id: `${n.id}-331`,
      partnerId: n.partnerId,
      postingDate: n.date,
      voucherDate: n.date,
      voucherNo: n.voucherNo,
      docKind: 'netting',
      docId: n.id,
      category: 'cash',
      description: n.description,
      general: n.description,
      account: '131',
      debit: n.amount,
      credit: 0,
      employeeId: null,
    });
  }

  return sortEntries(entries);
}
