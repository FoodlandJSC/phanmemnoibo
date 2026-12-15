import { Controller, Get, Injectable, Module } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import { levelOf, STOCK_RECEIPT_NAME, type FunctionKey, type ReferenceDoc } from '@foodland/shared';
import { CurrentActor, type Actor } from '@/common/auth-context';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';

interface Row {
  id: string;
  type_name: string;
  posting_date: string;
  voucher_date: string;
  voucher_no: string | null;
  invoice_no: string | null;
  object_name: string | null;
  description: string | null;
}

/** Mọi chứng từ chọn được ở hộp "Chọn chứng từ tham chiếu". Người dùng chỉ thấy loại chứng từ mình được xem. */
@Injectable()
export class ReferencesService {
  constructor(@InjectDb() private readonly db: Db) {}

  async list(actor: Actor): Promise<ReferenceDoc[]> {
    const sources: { fn: FunctionKey[]; query: RawBuilder<unknown> }[] = [
      { fn: ['purchaseOrders'], query: sql`SELECT 'po:' || d.purchase_order_id AS id, 'Đơn mua hàng' AS type_name, d.order_date AS posting_date, d.order_date AS voucher_date, d.order_no AS voucher_no, NULL AS invoice_no, COALESCE(d.vendor_name, o.object_name) AS object_name, d.description FROM purchase_order d LEFT JOIN account_object o USING (account_object_id)` },
      { fn: ['purchaseVouchers'], query: sql`SELECT 'pv:' || d.purchase_voucher_id, 'Chứng từ mua hàng', d.posting_date, d.doc_date, COALESCE(d.voucher_no, d.doc_no), i.invoice_no, COALESCE(d.vendor_name, o.object_name), d.description FROM purchase_voucher d LEFT JOIN account_object o USING (account_object_id) LEFT JOIN invoice i ON i.invoice_id = d.purchase_invoice_id` },
      { fn: ['purchaseReturns'], query: sql`SELECT 'pr:' || d.purchase_return_id, 'Trả lại hàng mua', d.posting_date, d.doc_date, COALESCE((SELECT i.doc_no FROM stock_issue i WHERE i.purchase_return_id = d.purchase_return_id LIMIT 1), d.doc_no), NULL, COALESCE(d.vendor_name, o.object_name), d.description FROM purchase_return d LEFT JOIN account_object o USING (account_object_id)` },
      { fn: ['quotations'], query: sql`SELECT 'bg:' || d.quotation_id, 'Báo giá', d.quotation_date, d.quotation_date, d.quotation_no, NULL, COALESCE(d.customer_name, o.object_name), d.description FROM quotation d LEFT JOIN account_object o USING (account_object_id)` },
      { fn: ['salesOrders'], query: sql`SELECT 'so:' || d.sales_order_id, 'Đơn đặt hàng', d.order_date, d.order_date, d.order_no, NULL, COALESCE(d.customer_name, o.object_name), d.description FROM sales_order d LEFT JOIN account_object o USING (account_object_id)` },
      { fn: ['salesVouchers'], query: sql`SELECT 'sv:' || d.sales_voucher_id, 'Chứng từ bán hàng', d.posting_date, d.doc_date, COALESCE(d.doc_no, d.voucher_no), i.invoice_no, COALESCE(d.customer_name, o.object_name), d.description FROM sales_voucher d LEFT JOIN account_object o USING (account_object_id) LEFT JOIN invoice i ON i.invoice_id = d.invoice_id` },
      { fn: ['salesReturns'], query: sql`SELECT 'sr:' || d.sales_return_id, 'Hàng bán bị trả lại', d.posting_date, d.doc_date, COALESCE(d.doc_no, (SELECT r.doc_no FROM stock_receipt r WHERE r.sales_return_id = d.sales_return_id LIMIT 1)), NULL, COALESCE(d.customer_name, o.object_name), d.description FROM sales_return d LEFT JOIN account_object o USING (account_object_id)` },
      { fn: ['stockVouchers', 'stock'], query: sql`SELECT 'rc:' || d.stock_receipt_id, CASE d.receipt_type WHEN 2 THEN ${STOCK_RECEIPT_NAME.production} WHEN 3 THEN ${STOCK_RECEIPT_NAME.salesReturn} ELSE ${STOCK_RECEIPT_NAME.other} END, d.posting_date, d.doc_date, d.doc_no, NULL, COALESCE(d.object_name, o.object_name), d.description FROM stock_receipt d LEFT JOIN account_object o USING (account_object_id) WHERE d.receipt_type IN (2, 3, 5)` },
      { fn: ['stockVouchers', 'stock'], query: sql`SELECT 'is:' || d.stock_issue_id, 'Xuất kho', d.posting_date, d.doc_date, d.doc_no, NULL, o.object_name, d.description FROM stock_issue d LEFT JOIN account_object o USING (account_object_id)` },
      { fn: ['cash', 'bank'], query: sql`SELECT 'cv:' || d.cash_voucher_id, CASE d.doc_type WHEN 'CASH_RECEIPT' THEN 'Phiếu thu' WHEN 'CASH_PAYMENT' THEN 'Phiếu chi' WHEN 'BANK_RECEIPT' THEN 'Thu tiền gửi' WHEN 'BANK_PAYMENT' THEN 'Chi tiền gửi' ELSE 'Chuyển tiền nội bộ' END, d.posting_date, d.doc_date, d.doc_no, NULL, COALESCE(d.object_name, o.object_name), d.description FROM cash_voucher d LEFT JOIN account_object o USING (account_object_id)` },
    ];
    const allowed = sources.filter((s) => s.fn.some((fn) => levelOf(actor.role, fn) !== 'none'));
    if (allowed.length === 0) return [];
    // [GIẢ ĐỊNH] Giới hạn 2000 chứng từ mới nhất cho hộp chọn.
    const result = await sql<Row>`SELECT * FROM (${sql.join(allowed.map((s) => s.query), sql` UNION ALL `)}) v WHERE v.voucher_no IS NOT NULL ORDER BY posting_date DESC, voucher_no DESC LIMIT 2000`.execute(this.db.withoutPlugins());
    return result.rows.map((r) => ({
      id: r.id, typeName: r.type_name, postingDate: r.posting_date, voucherDate: r.voucher_date, voucherNo: r.voucher_no!, invoiceNo: r.invoice_no ?? '', objectName: r.object_name ?? '', description: r.description ?? '',
    }));
  }
}

@Controller('references')
class ReferencesController {
  constructor(private readonly references: ReferencesService) {}
  @Get() list(@CurrentActor() actor: Actor) { return this.references.list(actor); }
}

@Module({ controllers: [ReferencesController], providers: [ReferencesService] })
export class ReferencesModule {}
