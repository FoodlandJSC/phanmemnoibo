import type { Transaction } from 'kysely';
import type { Db } from '@/db/client';
import type { DB } from '@/db/schema';
import { badRequest } from '@/common/errors';

type Conn = Db | Transaction<DB>;

/**
 * Quỹ / tài khoản ngân hàng mặc định khi chứng từ chỉ chọn "tiền mặt" hay "chuyển khoản" (FE không có ô chọn quỹ).
 * Tiền mặt: quỹ tiền mặt đầu tiên, chưa có thì tạo "Quỹ tiền mặt" (TK 1111). Chuyển khoản: tài khoản ngân hàng đang theo dõi
 * đầu tiên (ưu tiên tài khoản đặt mặc định), chưa có thì báo lỗi vì không tự bịa số tài khoản.
 */
export async function defaultFund(db: Conn, type: 'CASH' | 'BANK', direction: 'in' | 'out' = 'out') {
  if (type === 'CASH') {
    const found = await db.selectFrom('fundAccount').select(['fundId', 'accountNo']).where('fundType', '=', 'CASH').where('isActive', '=', true).orderBy('fundId').executeTakeFirst();
    if (found) return found;
    return db.insertInto('fundAccount').values({ fundType: 'CASH', fundCode: 'TM', fundName: 'Quỹ tiền mặt', accountNo: '1111' }).returning(['fundId', 'accountNo']).executeTakeFirstOrThrow();
  }
  const banks = await db.selectFrom('fundAccount').select(['fundId', 'accountNo', 'profile']).where('fundType', '=', 'BANK').where('isActive', '=', true).orderBy('fundId').execute();
  const preferred = banks.find((b) => {
    const d = (b.profile as { defaultFor?: string } | null)?.defaultFor;
    return d === 'both' || d === (direction === 'in' ? 'receipt' : 'payment');
  });
  const found = preferred ?? banks[0];
  if (!found) throw badRequest('Chưa có tài khoản ngân hàng nào. Thêm ở Danh mục > Tài khoản ngân hàng trước khi chọn chuyển khoản.');
  return { fundId: found.fundId, accountNo: found.accountNo };
}
