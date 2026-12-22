import { sql, type Transaction } from 'kysely';
import type { Db } from '@/db/client';
import type { DB } from '@/db/schema';

/**
 * Khóa sửa đơn đặt hàng và chứng từ bán theo quy định của tổ bán (17/12/2026): trong ngày giao xong vẫn sửa được
 * (đơn đi trong ngày có thể đổi thông tin); qua ngày thì đơn đã giao xong và chứng từ của nó bị khóa.
 * "Giao xong" là xác nhận ở Giao nhận → Đơn đi (bảng delivery_record). Ngày tính theo giờ Việt Nam.
 */
type Conn = Db | Transaction<DB>;

const vn = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** Ngày giao xong (YYYY-MM-DD) của từng chứng từ bán, `null` nếu chưa giao xong; kèm ngày hôm nay. */
export async function deliveryDays(db: Conn, voucherIds: string[]) {
  const rows = voucherIds.length
    ? (
        await sql<{ id: string; day: string | null; today: string }>`
          SELECT v.id::text AS id, d.delivered_at::date::text AS day, (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date::text AS today
          FROM unnest(${voucherIds}::bigint[]) AS v(id) LEFT JOIN delivery_record d ON d.sales_voucher_id = v.id`.execute(db.withoutPlugins())
      ).rows
    : [];
  const today = rows[0]?.today ?? ((await sql<{ today: string }>`SELECT (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date::text AS today`.execute(db.withoutPlugins())).rows[0]!.today);
  return { today, days: new Map(rows.map((r) => [r.id, r.day])) };
}

/** Lý do khóa chứng từ bán, rỗng nếu còn sửa được. */
export function voucherLockReason(day: string | null | undefined, today: string): string {
  if (!day || day >= today) return '';
  return `Chứng từ đã giao xong ngày ${vn(day)}, qua ngày không sửa hoặc xóa được. Đơn đã giao xong thì không hủy xác nhận được.`;
}

/** Lý do khóa đơn đặt hàng: đã có chứng từ bán, giao đủ số lượng, mọi chứng từ giao xong và đã qua ngày giao cuối. */
export function orderLockReason(
  lines: { quantity: number; deliveredQuantity: number }[],
  voucherIds: string[],
  days: Map<string, string | null>,
  today: string,
): string {
  if (voucherIds.length === 0 || lines.some((l) => l.deliveredQuantity < l.quantity)) return '';
  const done = voucherIds.map((id) => days.get(id));
  if (done.some((d) => !d)) return '';
  const last = (done as string[]).sort().at(-1)!;
  if (last >= today) return '';
  return `Đơn đã giao xong ngày ${vn(last)}, qua ngày không sửa được.`;
}
