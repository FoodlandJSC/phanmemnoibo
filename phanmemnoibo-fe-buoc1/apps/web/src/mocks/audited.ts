/**
 * Bản có ghi nhật ký truy cập của các lớp giả lập chứng từ: Thêm, Sửa (kèm nội dung thay đổi), Xóa.
 * Backend sẽ tự ghi nhật ký, nên phần này bỏ đi khi thay mock.
 */
import { returnNumberOf, salesNumberOf, salesReturnNumberOf, type AuditAction } from '@foodland/shared';
import { describeChanges } from './auditDiff';
import { addAudit } from './auditStore';
import { bankTransfersDb as rawBankTransfersDb } from './bankTransfersDb';
import { cashDb as rawCashDb } from './cashDb';
import { purchaseOrdersDb as rawPurchaseOrdersDb } from './purchaseOrdersDb';
import { purchaseReturnsDb as rawPurchaseReturnsDb } from './purchaseReturnsDb';
import { purchaseVouchersDb as rawPurchaseVouchersDb } from './purchaseVouchersDb';
import { quotationsDb as rawQuotationsDb } from './quotationsDb';
import { salesOrdersDb as rawSalesOrdersDb } from './salesOrdersDb';
import { salesReturnsDb as rawSalesReturnsDb } from './salesReturnsDb';
import { salesVouchersDb as rawSalesVouchersDb } from './salesVouchersDb';
import { stockIssuesDb as rawStockIssuesDb } from './stockIssuesDb';
import { stockTransfersDb as rawStockTransfersDb } from './stockTransfersDb';
import { stockVouchersDb as rawStockVouchersDb } from './stockVouchersDb';

interface CrudDb {
  get(id: string): Promise<object>;
  create(input: never): Promise<object>;
  update(id: string, input: never): Promise<object>;
  remove(id: string): Promise<void>;
}

type RecordOf<Db extends CrudDb> = Awaited<ReturnType<Db['get']>>;

interface Spec<R> {
  object: (record: R) => string;
  reference: (record: R) => string;
}

type Method = (...args: unknown[]) => Promise<unknown>;

/** `alsoCreates`: các hàm khác của lớp cũng tạo chứng từ (hộp thu tiền, nộp thuế...). */
function withAudit<Db extends CrudDb>(db: Db, spec: Spec<RecordOf<Db>>, alsoCreates: (keyof Db & string)[] = []): Db {
  const log = (action: AuditAction, record: unknown, detail = '') => {
    const doc = record as RecordOf<Db>;
    addAudit({ object: spec.object(doc), action, reference: spec.reference(doc), detail });
  };
  const source = db as unknown as Record<string, Method>;
  const creator = (name: string): Method =>
    async function (this: unknown, ...args: unknown[]) {
      const record = await source[name]!.apply(db, args);
      log('add', record);
      return record;
    };
  return {
    ...db,
    ...Object.fromEntries(['create', ...alsoCreates].map((name) => [name, creator(name)])),
    async update(id: string, input: unknown) {
      const before = structuredClone(await source.get!.call(db, id)) as object;
      const record = (await source.update!.call(db, id, input)) as object;
      log('edit', record, describeChanges(before, record));
      return record;
    },
    async remove(id: string) {
      const record = await source.get!.call(db, id);
      await source.remove!.call(db, id);
      log('delete', record);
    },
  } as Db;
}

const refs = (...pairs: [label: string, value: string | null | undefined][]) =>
  pairs.filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`).join('\n');

export const purchaseOrdersDb = withAudit(rawPurchaseOrdersDb, {
  object: () => 'Đơn mua hàng',
  reference: (o) => refs(['Số đơn hàng', o.orderNo]),
});

export const purchaseVouchersDb = withAudit(rawPurchaseVouchersDb, {
  object: (v) => `Chứng từ mua hàng ${v.isPaid ? 'thanh toán ngay' : 'chưa thanh toán'}`,
  reference: (v) => refs(['Số chứng từ', v.voucherNo], ['Số hóa đơn', v.invoiceNo]),
});

export const purchaseReturnsDb = withAudit(rawPurchaseReturnsDb, {
  object: () => 'Trả lại hàng mua',
  reference: (r) => refs(['Số chứng từ', returnNumberOf(r)], ['Số hóa đơn', r.invoiceNo]),
});

export const quotationsDb = withAudit(rawQuotationsDb, {
  object: () => 'Báo giá',
  reference: (q) => refs(['Số báo giá', q.quoteNo]),
});

export const salesOrdersDb = withAudit(rawSalesOrdersDb, {
  object: () => 'Đơn đặt hàng',
  reference: (o) => refs(['Số đơn hàng', o.orderNo]),
});

export const salesVouchersDb = withAudit(rawSalesVouchersDb, {
  object: (v) => `Chứng từ bán hàng ${v.isPaid ? 'thu tiền ngay' : 'chưa thu tiền'}`,
  reference: (v) => refs(['Số chứng từ', salesNumberOf(v)], ['Số phiếu xuất', v.isIssueStock ? v.issueNo : '']),
});

export const salesReturnsDb = withAudit(rawSalesReturnsDb, {
  object: () => 'Trả lại hàng bán',
  reference: (r) => refs(['Số chứng từ', salesReturnNumberOf(r)], ['Số hóa đơn', r.invoiceNo]),
});

export const stockVouchersDb = withAudit(rawStockVouchersDb, {
  object: () => 'Phiếu nhập kho',
  reference: (v) => refs(['Số chứng từ', v.receiptNo]),
});

export const stockIssuesDb = withAudit(rawStockIssuesDb, {
  object: () => 'Phiếu xuất kho',
  reference: (d) => refs(['Số chứng từ', d.issueNo]),
});

export const stockTransfersDb = withAudit(rawStockTransfersDb, {
  object: () => 'Chuyển kho',
  reference: (t) => refs(['Số chứng từ', t.transferNo]),
});

export const cashDb = withAudit(
  rawCashDb,
  {
    object: (v) => `${v.kind === 'receipt' ? 'Phiếu thu' : 'Phiếu chi'}${v.method === 'bank' ? ' tiền gửi' : ''}`,
    reference: (v) => refs(['Số chứng từ', v.voucherNo]),
  },
  // settleBatch gọi lại settle nên mỗi phiếu thu được ghi một dòng.
  ['settle', 'payLiabilities'],
);

export const bankTransfersDb = withAudit(rawBankTransfersDb, {
  object: () => 'Chuyển tiền nội bộ',
  reference: (t) => refs(['Số chứng từ', t.transferNo]),
});
