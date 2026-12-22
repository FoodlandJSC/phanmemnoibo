import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import { z } from 'zod';
import { levelOf, STOCK_RECEIPT_NAME, type DocLink, type DocLinkKind, type FunctionKey, type ReferenceDoc } from '@foodland/shared';
import { CurrentActor, type Actor } from '@/common/auth-context';
import { notFound } from '@/common/errors';
import { ownDocsOf } from '@/common/ownership';
import { ZodPipe } from '@/common/zod.pipe';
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
    // Tổ bán chỉ chọn được chứng từ bán (và phiếu kho sinh từ bán hàng) do mình lập.
    const owner = ownDocsOf(actor);
    const mine = owner ? sql`WHERE d.created_by = ${owner}` : sql``;
    const mineReceipt = owner ? sql`AND (d.sales_return_id IS NULL OR EXISTS (SELECT 1 FROM sales_return s WHERE s.sales_return_id = d.sales_return_id AND s.created_by = ${owner}))` : sql``;
    const mineIssue = owner ? sql`WHERE d.sales_voucher_id IS NULL OR EXISTS (SELECT 1 FROM sales_voucher s WHERE s.sales_voucher_id = d.sales_voucher_id AND s.created_by = ${owner})` : sql``;
    const sources: { fn: FunctionKey[]; query: RawBuilder<unknown> }[] = [
      { fn: ['purchaseOrders'], query: sql`SELECT 'po:' || d.purchase_order_id AS id, 'Đơn mua hàng' AS type_name, d.order_date AS posting_date, d.order_date AS voucher_date, d.order_no AS voucher_no, NULL AS invoice_no, COALESCE(d.vendor_name, o.object_name) AS object_name, d.description FROM purchase_order d LEFT JOIN account_object o USING (account_object_id)` },
      { fn: ['purchaseVouchers'], query: sql`SELECT 'pv:' || d.purchase_voucher_id, 'Chứng từ mua hàng', d.posting_date, d.doc_date, COALESCE(d.voucher_no, d.doc_no), i.invoice_no, COALESCE(d.vendor_name, o.object_name), d.description FROM purchase_voucher d LEFT JOIN account_object o USING (account_object_id) LEFT JOIN invoice i ON i.invoice_id = d.purchase_invoice_id` },
      { fn: ['purchaseReturns'], query: sql`SELECT 'pr:' || d.purchase_return_id, 'Trả lại hàng mua', d.posting_date, d.doc_date, COALESCE((SELECT i.doc_no FROM stock_issue i WHERE i.purchase_return_id = d.purchase_return_id LIMIT 1), d.doc_no), NULL, COALESCE(d.vendor_name, o.object_name), d.description FROM purchase_return d LEFT JOIN account_object o USING (account_object_id)` },
      { fn: ['quotations'], query: sql`SELECT 'bg:' || d.quotation_id, 'Báo giá', d.quotation_date, d.quotation_date, d.quotation_no, NULL, COALESCE(d.customer_name, o.object_name), d.description FROM quotation d LEFT JOIN account_object o USING (account_object_id) ${mine}` },
      { fn: ['salesOrders'], query: sql`SELECT 'so:' || d.sales_order_id, 'Đơn đặt hàng', d.order_date, d.order_date, d.order_no, NULL, COALESCE(d.customer_name, o.object_name), d.description FROM sales_order d LEFT JOIN account_object o USING (account_object_id) ${mine}` },
      { fn: ['salesVouchers'], query: sql`SELECT 'sv:' || d.sales_voucher_id, 'Chứng từ bán hàng', d.posting_date, d.doc_date, COALESCE(d.doc_no, d.voucher_no), i.invoice_no, COALESCE(d.customer_name, o.object_name), d.description FROM sales_voucher d LEFT JOIN account_object o USING (account_object_id) LEFT JOIN invoice i ON i.invoice_id = d.invoice_id ${mine}` },
      { fn: ['salesReturns'], query: sql`SELECT 'sr:' || d.sales_return_id, 'Hàng bán bị trả lại', d.posting_date, d.doc_date, COALESCE(d.doc_no, (SELECT r.doc_no FROM stock_receipt r WHERE r.sales_return_id = d.sales_return_id LIMIT 1)), NULL, COALESCE(d.customer_name, o.object_name), d.description FROM sales_return d LEFT JOIN account_object o USING (account_object_id) ${mine}` },
      { fn: ['stockVouchers', 'stock'], query: sql`SELECT 'rc:' || d.stock_receipt_id, CASE d.receipt_type WHEN 2 THEN ${STOCK_RECEIPT_NAME.production} WHEN 3 THEN ${STOCK_RECEIPT_NAME.salesReturn} ELSE ${STOCK_RECEIPT_NAME.other} END, d.posting_date, d.doc_date, d.doc_no, NULL, COALESCE(d.object_name, o.object_name), d.description FROM stock_receipt d LEFT JOIN account_object o USING (account_object_id) WHERE d.receipt_type IN (2, 3, 5) ${mineReceipt}` },
      { fn: ['stockVouchers', 'stock'], query: sql`SELECT 'is:' || d.stock_issue_id, 'Xuất kho', d.posting_date, d.doc_date, d.doc_no, NULL, o.object_name, d.description FROM stock_issue d LEFT JOIN account_object o USING (account_object_id) ${mineIssue}` },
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

  /**
   * Các chứng từ liên quan tới một chứng từ, tính từ liên kết thật trong CSDL (đơn ↔ báo giá, chứng từ bán ↔ đơn, phiếu xuất,
   * phiếu thu, hóa đơn, trả lại...). Chỉ trả loại chứng từ người dùng được xem; tổ bán chỉ thấy chứng từ bán do mình lập.
   */
  async links(kind: DocLinkKind, id: string, actor: Actor): Promise<DocLink[]> {
    const owner = ownDocsOf(actor);
    const run = async (query: RawBuilder<unknown>) => (await query.execute(this.db.withoutPlugins())).rows as Record<string, unknown>[];
    /** Mọi truy vấn liên kết trả 6 cột theo thứ tự này; đặt tên cột ở đây để khỏi phải đặt bí danh từng câu. */
    const link = (query: RawBuilder<unknown>) => run(sql`SELECT * FROM (${query}) AS t(kind, id, type_name, no, date, cash)`);
    const SALES_OWN: Partial<Record<DocLinkKind, { table: string; column: string }>> = {
      quotation: { table: 'quotation', column: 'quotation_id' },
      salesOrder: { table: 'sales_order', column: 'sales_order_id' },
      salesVoucher: { table: 'sales_voucher', column: 'sales_voucher_id' },
      salesReturn: { table: 'sales_return', column: 'sales_return_id' },
    };
    const base = SALES_OWN[kind];
    if (owner && base) {
      const mine = await run(sql`SELECT 1 FROM ${sql.id(base.table)} WHERE ${sql.id(base.column)} = ${id} AND created_by = ${owner}`);
      if (mine.length === 0) throw notFound('Không tìm thấy chứng từ.');
    }
    const found = new Map<string, DocLink>();
    const add = (rows: Record<string, unknown>[]) => {
      for (const r of rows) {
        if (r.id === null || r.no === null || r.no === '') continue;
        const link: DocLink = { kind: r.kind as DocLinkKind, id: String(r.id), typeName: String(r.type_name), no: String(r.no), date: r.date ? String(r.date).slice(0, 10) : null, ...(r.cash ? { cash: r.cash as DocLink['cash'] } : {}) };
        found.set(`${link.kind}:${link.id}:${link.typeName}`, link);
      }
    };
    const ids = (rows: Record<string, unknown>[]) => rows.map((r) => String(r.id));
    const none = '0';
    const arr = (list: string[]) => (list.length ? list : [none]);

    // Chứng từ bán nằm trong tập `vouchers` (id) → đơn, báo giá, phiếu xuất, phiếu thu, hóa đơn, trả lại.
    const aroundSalesVouchers = async (vouchers: string[]) => {
      if (vouchers.length === 0) return;
      const v = arr(vouchers);
      const mineV = owner ? sql`AND v.created_by = ${owner}` : sql``;
      add(await link(sql`SELECT DISTINCT 'salesVoucher' AS kind, v.sales_voucher_id::text AS id, 'Chứng từ bán hàng' AS type_name, COALESCE(v.doc_no, v.voucher_no) AS no, v.doc_date AS date, NULL::jsonb AS cash FROM sales_voucher v WHERE v.sales_voucher_id = ANY(${v}::bigint[]) ${mineV}`));
      add(await link(sql`SELECT DISTINCT 'salesOrder', o.sales_order_id::text, 'Đơn đặt hàng', o.order_no, o.order_date, NULL::jsonb FROM sales_voucher_line l JOIN sales_voucher v ON v.sales_voucher_id = l.sales_voucher_id JOIN sales_order o ON o.sales_order_id = l.sales_order_id WHERE l.sales_voucher_id = ANY(${v}::bigint[]) ${mineV}`));
      add(await link(sql`SELECT DISTINCT 'quotation', q.quotation_id::text, 'Báo giá', q.quotation_no, q.quotation_date, NULL::jsonb FROM sales_voucher_line l JOIN sales_voucher v ON v.sales_voucher_id = l.sales_voucher_id JOIN sales_order o ON o.sales_order_id = l.sales_order_id JOIN quotation q ON q.quotation_id = o.quotation_id WHERE l.sales_voucher_id = ANY(${v}::bigint[]) ${mineV}`));
      add(await link(sql`SELECT DISTINCT 'stockSales', v.sales_voucher_id::text, 'Phiếu xuất kho', si.doc_no, si.doc_date, NULL::jsonb FROM stock_issue si JOIN sales_voucher v ON v.sales_voucher_id = si.sales_voucher_id WHERE si.sales_voucher_id = ANY(${v}::bigint[]) ${mineV}`));
      add(await link(sql`SELECT DISTINCT 'cashVoucher', c.cash_voucher_id::text, CASE c.doc_type WHEN 'CASH_RECEIPT' THEN 'Phiếu thu' WHEN 'BANK_RECEIPT' THEN 'Thu tiền gửi' ELSE 'Phiếu thu' END, c.doc_no, c.doc_date,
        jsonb_build_object('kind', 'receipt', 'method', CASE WHEN c.doc_type = 'BANK_RECEIPT' THEN 'bank' ELSE 'cash' END) FROM cash_voucher_line cl JOIN cash_voucher c ON c.cash_voucher_id = cl.cash_voucher_id JOIN sales_voucher v ON v.sales_voucher_id = cl.settle_sales_voucher_id WHERE cl.settle_sales_voucher_id = ANY(${v}::bigint[]) ${mineV}`));
      add(await link(sql`SELECT DISTINCT 'invoice', i.invoice_id::text, 'Hóa đơn', i.invoice_no, i.invoice_date, NULL::jsonb FROM sales_voucher v JOIN invoice i ON i.invoice_id = v.invoice_id WHERE v.sales_voucher_id = ANY(${v}::bigint[]) ${mineV}`));
      add(await link(sql`SELECT DISTINCT 'salesReturn', r.sales_return_id::text, 'Hàng bán bị trả lại', COALESCE(r.doc_no, (SELECT x.doc_no FROM stock_receipt x WHERE x.sales_return_id = r.sales_return_id LIMIT 1)), r.doc_date, NULL::jsonb FROM sales_return r
        WHERE (r.sales_voucher_id = ANY(${v}::bigint[]) OR r.sales_return_id IN (SELECT rl.sales_return_id FROM sales_return_line rl JOIN sales_voucher_line vl ON vl.line_id = rl.sales_voucher_line_id WHERE vl.sales_voucher_id = ANY(${v}::bigint[]))) ${owner ? sql`AND r.created_by = ${owner}` : sql``}`));
    };
    const purchaseVouchersOfOrders = (orders: string[]) => run(sql`SELECT DISTINCT purchase_voucher_id::text AS id FROM purchase_voucher_line WHERE purchase_order_id = ANY(${arr(orders)}::bigint[])`);
    const aroundPurchaseVouchers = async (vouchers: string[]) => {
      if (vouchers.length === 0) return;
      const v = arr(vouchers);
      add(await link(sql`SELECT DISTINCT 'purchaseVoucher' AS kind, v.purchase_voucher_id::text AS id, 'Chứng từ mua hàng' AS type_name, COALESCE(v.voucher_no, v.doc_no) AS no, v.doc_date AS date, NULL::jsonb AS cash FROM purchase_voucher v WHERE v.purchase_voucher_id = ANY(${v}::bigint[])`));
      add(await link(sql`SELECT DISTINCT 'purchaseOrder', o.purchase_order_id::text, 'Đơn mua hàng', o.order_no, o.order_date, NULL::jsonb FROM purchase_voucher_line l JOIN purchase_order o ON o.purchase_order_id = l.purchase_order_id WHERE l.purchase_voucher_id = ANY(${v}::bigint[])`));
      add(await link(sql`SELECT DISTINCT 'salesOrder', o.sales_order_id::text, 'Đơn đặt hàng (bán)', o.order_no, o.order_date, NULL::jsonb FROM purchase_voucher_line l JOIN sales_order o ON o.sales_order_id = l.sales_order_id WHERE l.purchase_voucher_id = ANY(${v}::bigint[]) ${owner ? sql`AND o.created_by = ${owner}` : sql``}`));
      add(await link(sql`SELECT DISTINCT 'cashVoucher', c.cash_voucher_id::text, CASE c.doc_type WHEN 'CASH_PAYMENT' THEN 'Phiếu chi' WHEN 'BANK_PAYMENT' THEN 'Chi tiền gửi' ELSE 'Phiếu chi' END, c.doc_no, c.doc_date,
        jsonb_build_object('kind', 'payment', 'method', CASE WHEN c.doc_type = 'BANK_PAYMENT' THEN 'bank' ELSE 'cash' END) FROM cash_voucher_line cl JOIN cash_voucher c ON c.cash_voucher_id = cl.cash_voucher_id WHERE cl.settle_purchase_voucher_id = ANY(${v}::bigint[])`));
      add(await link(sql`SELECT DISTINCT 'invoice', i.invoice_id::text, 'Hóa đơn mua', i.invoice_no, i.invoice_date, NULL::jsonb FROM purchase_voucher v JOIN invoice i ON i.invoice_id = v.purchase_invoice_id WHERE v.purchase_voucher_id = ANY(${v}::bigint[])`));
      add(await link(sql`SELECT DISTINCT 'purchaseReturn', r.purchase_return_id::text, 'Trả lại hàng mua', COALESCE((SELECT i.doc_no FROM stock_issue i WHERE i.purchase_return_id = r.purchase_return_id LIMIT 1), r.doc_no), r.doc_date, NULL::jsonb FROM purchase_return r
        WHERE r.purchase_voucher_id = ANY(${v}::bigint[]) OR r.purchase_return_id IN (SELECT rl.purchase_return_id FROM purchase_return_line rl JOIN purchase_voucher_line vl ON vl.line_id = rl.purchase_voucher_line_id WHERE vl.purchase_voucher_id = ANY(${v}::bigint[]))`));
    };

    switch (kind) {
      case 'quotation': {
        add(await link(sql`SELECT 'salesOrder' AS kind, o.sales_order_id::text AS id, 'Đơn đặt hàng' AS type_name, o.order_no AS no, o.order_date AS date, NULL::jsonb AS cash FROM sales_order o WHERE o.quotation_id = ${id} ${owner ? sql`AND o.created_by = ${owner}` : sql``}`));
        await aroundSalesVouchers(ids(await run(sql`SELECT DISTINCT l.sales_voucher_id::text AS id FROM sales_voucher_line l JOIN sales_order o ON o.sales_order_id = l.sales_order_id WHERE o.quotation_id = ${id}`)));
        break;
      }
      case 'salesOrder': {
        add(await link(sql`SELECT 'quotation' AS kind, q.quotation_id::text AS id, 'Báo giá' AS type_name, q.quotation_no AS no, q.quotation_date AS date, NULL::jsonb AS cash FROM sales_order o JOIN quotation q ON q.quotation_id = o.quotation_id WHERE o.sales_order_id = ${id}`));
        await aroundSalesVouchers(ids(await run(sql`SELECT DISTINCT sales_voucher_id::text AS id FROM sales_voucher_line WHERE sales_order_id = ${id}`)));
        const pv = await run(sql`SELECT DISTINCT purchase_voucher_id::text AS id FROM purchase_voucher_line WHERE sales_order_id = ${id}`);
        await aroundPurchaseVouchers(ids(pv));
        break;
      }
      case 'salesVoucher': {
        await aroundSalesVouchers([id]);
        break;
      }
      case 'salesReturn': {
        const vouchers = ids(await run(sql`SELECT r.sales_voucher_id::text AS id FROM sales_return r WHERE r.sales_return_id = ${id} AND r.sales_voucher_id IS NOT NULL
          UNION SELECT vl.sales_voucher_id::text FROM sales_return_line rl JOIN sales_voucher_line vl ON vl.line_id = rl.sales_voucher_line_id WHERE rl.sales_return_id = ${id}`));
        await aroundSalesVouchers(vouchers);
        add(await link(sql`SELECT 'salesReturn' AS kind, r.sales_return_id::text AS id, 'Phiếu nhập kho (hàng trả lại)' AS type_name, x.doc_no AS no, x.doc_date AS date, NULL::jsonb AS cash FROM stock_receipt x JOIN sales_return r ON r.sales_return_id = x.sales_return_id WHERE x.sales_return_id = ${id}`));
        add(await link(sql`SELECT 'invoice' AS kind, i.invoice_id::text AS id, 'Hóa đơn trả lại' AS type_name, i.invoice_no AS no, i.invoice_date AS date, NULL::jsonb AS cash FROM sales_return r JOIN invoice i ON i.invoice_id IN (r.sales_invoice_id, r.return_invoice_id) WHERE r.sales_return_id = ${id}`));
        break;
      }
      case 'purchaseOrder': {
        await aroundPurchaseVouchers(ids(await purchaseVouchersOfOrders([id])));
        add(await link(sql`SELECT DISTINCT 'purchaseReturn' AS kind, r.purchase_return_id::text AS id, 'Trả lại hàng mua' AS type_name, r.doc_no AS no, r.doc_date AS date, NULL::jsonb AS cash FROM purchase_return_line rl JOIN purchase_return r ON r.purchase_return_id = rl.purchase_return_id WHERE rl.purchase_order_id = ${id}`));
        break;
      }
      case 'purchaseVoucher': {
        await aroundPurchaseVouchers([id]);
        add(await link(sql`SELECT 'purchaseVoucher' AS kind, v.purchase_voucher_id::text AS id, 'Phiếu nhập kho' AS type_name, sr.doc_no AS no, sr.doc_date AS date, NULL::jsonb AS cash FROM stock_receipt sr JOIN purchase_voucher v ON v.purchase_voucher_id = sr.purchase_voucher_id WHERE sr.purchase_voucher_id = ${id}`));
        break;
      }
      case 'purchaseReturn': {
        const vouchers = ids(await run(sql`SELECT r.purchase_voucher_id::text AS id FROM purchase_return r WHERE r.purchase_return_id = ${id} AND r.purchase_voucher_id IS NOT NULL
          UNION SELECT vl.purchase_voucher_id::text FROM purchase_return_line rl JOIN purchase_voucher_line vl ON vl.line_id = rl.purchase_voucher_line_id WHERE rl.purchase_return_id = ${id}`));
        await aroundPurchaseVouchers(vouchers);
        add(await link(sql`SELECT 'purchaseReturn' AS kind, r.purchase_return_id::text AS id, 'Phiếu xuất kho (trả lại)' AS type_name, i.doc_no AS no, i.doc_date AS date, NULL::jsonb AS cash FROM stock_issue i JOIN purchase_return r ON r.purchase_return_id = i.purchase_return_id WHERE i.purchase_return_id = ${id}`));
        break;
      }
      case 'cashVoucher': {
        await aroundSalesVouchers(ids(await run(sql`SELECT DISTINCT settle_sales_voucher_id::text AS id FROM cash_voucher_line WHERE cash_voucher_id = ${id} AND settle_sales_voucher_id IS NOT NULL`)));
        await aroundPurchaseVouchers(ids(await run(sql`SELECT DISTINCT settle_purchase_voucher_id::text AS id FROM cash_voucher_line WHERE cash_voucher_id = ${id} AND settle_purchase_voucher_id IS NOT NULL`)));
        add(await link(sql`SELECT DISTINCT 'salesOrder' AS kind, o.sales_order_id::text AS id, 'Đơn đặt hàng' AS type_name, o.order_no AS no, o.order_date AS date, NULL::jsonb AS cash FROM cash_voucher_line cl JOIN sales_order o ON o.sales_order_id = cl.sales_order_id WHERE cl.cash_voucher_id = ${id} ${owner ? sql`AND o.created_by = ${owner}` : sql``}`));
        add(await link(sql`SELECT DISTINCT 'purchaseOrder' AS kind, o.purchase_order_id::text AS id, 'Đơn mua hàng' AS type_name, o.order_no AS no, o.order_date AS date, NULL::jsonb AS cash FROM cash_voucher_line cl JOIN purchase_order o ON o.purchase_order_id = cl.purchase_order_id WHERE cl.cash_voucher_id = ${id}`));
        break;
      }
      case 'stockSales': {
        await aroundSalesVouchers([id]);
        break;
      }
      case 'stockReceipt': {
        await aroundPurchaseVouchers(ids(await run(sql`SELECT purchase_voucher_id::text AS id FROM stock_receipt WHERE stock_receipt_id = ${id} AND purchase_voucher_id IS NOT NULL`)));
        const returns = ids(await run(sql`SELECT sales_return_id::text AS id FROM stock_receipt WHERE stock_receipt_id = ${id} AND sales_return_id IS NOT NULL`));
        for (const r of returns) add(await link(sql`SELECT 'salesReturn' AS kind, r.sales_return_id::text AS id, 'Hàng bán bị trả lại' AS type_name, COALESCE(r.doc_no, '') AS no, r.doc_date AS date, NULL::jsonb AS cash FROM sales_return r WHERE r.sales_return_id = ${r} ${owner ? sql`AND r.created_by = ${owner}` : sql``}`));
        break;
      }
      case 'stockIssue': {
        await aroundSalesVouchers(ids(await run(sql`SELECT sales_voucher_id::text AS id FROM stock_issue WHERE stock_issue_id = ${id} AND sales_voucher_id IS NOT NULL`)));
        add(await link(sql`SELECT 'purchaseReturn' AS kind, r.purchase_return_id::text AS id, 'Trả lại hàng mua' AS type_name, r.doc_no AS no, r.doc_date AS date, NULL::jsonb AS cash FROM stock_issue i JOIN purchase_return r ON r.purchase_return_id = i.purchase_return_id WHERE i.stock_issue_id = ${id}`));
        break;
      }
    }
    // Không tự liệt kê chính chứng từ đang xem.
    const OWN_SLIPS = new Set(['Phiếu nhập kho', 'Phiếu nhập kho (hàng trả lại)', 'Phiếu xuất kho (trả lại)']);
    for (const [key, l] of found) if (l.kind === kind && l.id === id && !OWN_SLIPS.has(l.typeName)) found.delete(key);
    // Bỏ loại chứng từ người dùng không có quyền xem.
    const FUNCTIONS: Record<DocLinkKind, FunctionKey[]> = {
      quotation: ['quotations'], salesOrder: ['salesOrders'], salesVoucher: ['salesVouchers'], salesReturn: ['salesReturns'], stockSales: ['salesVouchers'],
      purchaseOrder: ['purchaseOrders'], purchaseVoucher: ['purchaseVouchers'], purchaseReturn: ['purchaseReturns'], cashVoucher: ['cash', 'bank'],
      stockReceipt: ['stockVouchers', 'stock'], stockIssue: ['stockVouchers', 'stock'], invoice: ['salesVouchers', 'purchaseVouchers', 'salesReturns', 'purchaseReturns'],
    };
    const ORDER: DocLinkKind[] = ['quotation', 'salesOrder', 'salesVoucher', 'stockSales', 'cashVoucher', 'invoice', 'salesReturn', 'purchaseOrder', 'purchaseVoucher', 'purchaseReturn', 'stockReceipt', 'stockIssue'];
    return [...found.values()]
      .filter((l) => FUNCTIONS[l.kind].some((fn) => levelOf(actor.role, fn) !== 'none'))
      .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || (b.date ?? '').localeCompare(a.date ?? ''));
  }
}

const KINDS = ['quotation', 'salesOrder', 'salesVoucher', 'salesReturn', 'stockSales', 'purchaseOrder', 'purchaseVoucher', 'purchaseReturn', 'cashVoucher', 'stockReceipt', 'stockIssue'] as const;
const linksQuery = new ZodPipe(z.object({ kind: z.enum(KINDS), id: z.string().regex(/^\d+$/) }));

@Controller('references')
class ReferencesController {
  constructor(private readonly references: ReferencesService) {}
  @Get() list(@CurrentActor() actor: Actor) { return this.references.list(actor); }
  @Get('links') links(@Query(linksQuery) q: { kind: DocLinkKind; id: string }, @CurrentActor() actor: Actor) { return this.references.links(q.kind, q.id, actor); }
}

@Module({ controllers: [ReferencesController], providers: [ReferencesService] })
export class ReferencesModule {}
