import { computeTotals, returnNumberOf, salesNumberOf, salesReturnNumberOf, STOCK_RECEIPT_NAME, type ReferenceDoc } from '@foodland/shared';
import { clone, delay } from './delay';
import { purchaseReturnStore } from './purchaseReturnStore';
import { purchaseStore } from './purchaseStore';
import { quotationStore } from './quotationStore';
import { receiptStore } from './receiptStore';
import { salesReturnStore } from './salesReturnStore';
import { salesStore } from './salesStore';

/** Mọi chứng từ chọn được ở hộp "Chọn chứng từ tham chiếu" (tương ứng `v_voucher_list`). */
export const referenceDb = {
  async list(): Promise<ReferenceDoc[]> {
    await delay(80);
    const orders = purchaseStore.orders.map((o) => ({
      id: o.id,
      typeName: 'Đơn mua hàng',
      postingDate: o.orderDate,
      voucherDate: o.orderDate,
      voucherNo: o.orderNo,
      invoiceNo: '',
      objectName: o.supplierName,
      description: o.description || `Đơn mua ${computeTotals(o.lines).payableAmount}`,
    }));
    const purchases = purchaseStore.vouchers.map((v) => ({
      id: v.id,
      typeName: 'Chứng từ mua hàng',
      postingDate: v.postingDate,
      voucherDate: v.voucherDate,
      voucherNo: v.voucherNo,
      invoiceNo: v.invoiceNo,
      objectName: v.supplierName,
      description: v.description,
    }));
    const receipts = receiptStore.receipts.map((r) => ({
      id: r.id,
      typeName: STOCK_RECEIPT_NAME[r.type],
      postingDate: r.postingDate,
      voucherDate: r.voucherDate,
      voucherNo: r.receiptNo,
      invoiceNo: '',
      objectName: r.objectName,
      description: r.description,
    }));
    const sales = salesStore.vouchers.map((v) => ({
      id: v.id,
      typeName: 'Chứng từ bán hàng',
      postingDate: v.postingDate,
      voucherDate: v.voucherDate,
      voucherNo: salesNumberOf(v),
      invoiceNo: v.invoiceNo,
      objectName: v.customerName,
      description: v.description,
    }));
    const quotes = quotationStore.quotes.map((q) => ({
      id: q.id,
      typeName: 'Báo giá',
      postingDate: q.quoteDate,
      voucherDate: q.quoteDate,
      voucherNo: q.quoteNo,
      invoiceNo: '',
      objectName: q.customerName,
      description: q.note,
    }));
    const salesReturns = salesReturnStore.returns.map((r) => ({
      id: r.id,
      typeName: 'Hàng bán bị trả lại',
      postingDate: r.postingDate,
      voucherDate: r.voucherDate,
      voucherNo: salesReturnNumberOf(r),
      invoiceNo: r.invoiceNo,
      objectName: r.customerName,
      description: r.description,
    }));
    const returns = purchaseReturnStore.returns.map((r) => ({
      id: r.id,
      typeName: 'Trả lại hàng mua',
      postingDate: r.postingDate,
      voucherDate: r.voucherDate,
      voucherNo: returnNumberOf(r),
      invoiceNo: r.invoiceNo,
      objectName: r.supplierName,
      description: r.isStockOut ? r.issueReason : r.description,
    }));
    return clone(
      [...orders, ...purchases, ...receipts, ...sales, ...returns, ...quotes, ...salesReturns].sort((a, b) => b.postingDate.localeCompare(a.postingDate)),
    );
  },
};
