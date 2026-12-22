import { sql, type Transaction } from 'kysely';
import type { DB } from '@/db/schema';

type Trx = Transaction<DB>;

/**
 * Ghi giá bán, giá báo gần nhất của khách (customer_price): cái nào ghi sau thắng. Giá theo đơn vị chính để rỗng.
 * Hàng khuyến mại hoặc giá 0 không ghi.
 */
export async function rememberPrices(
  trx: Trx,
  source: 'SALE' | 'QUOTATION',
  docNo: string,
  customerId: string,
  userId: string | null,
  lines: { itemId: string; unit: string; mainUnit: string; unitPrice: number; isPromotion: boolean }[],
) {
  for (const l of lines) {
    if (l.isPromotion || !(l.unitPrice > 0)) continue;
    const unit = l.unit === l.mainUnit ? '' : l.unit;
    await sql`
      INSERT INTO customer_price (account_object_id, item_id, unit, unit_price, source, source_doc_no, updated_by, updated_at)
      VALUES (${customerId}, ${l.itemId}, ${unit}, ${l.unitPrice}, ${source}, ${docNo}, ${userId}, now())
      ON CONFLICT (account_object_id, item_id, COALESCE(unit, '')) DO UPDATE
      SET unit_price = EXCLUDED.unit_price, source = EXCLUDED.source, source_doc_no = EXCLUDED.source_doc_no, updated_by = EXCLUDED.updated_by, updated_at = now()`.execute(trx);
  }
}

/** Xóa báo giá thì bỏ các giá lấy từ báo giá đó. */
export async function forgetQuotationPrices(trx: Trx, docNo: string) {
  await sql`DELETE FROM customer_price WHERE source = 'QUOTATION' AND source_doc_no = ${docNo}`.execute(trx);
}
