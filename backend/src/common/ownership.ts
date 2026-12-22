import { levelOf } from '@foodland/shared';
import type { Actor } from './auth-context';
import { badRequest } from './errors';
import type { Db } from '@/db/client';

/**
 * [XÁC NHẬN 16/12/2026] Tài khoản tổ bán chỉ xem (và sửa, xóa) chứng từ bán do chính mình lập.
 * Trả về mã người dùng phải lọc theo `created_by`, hoặc null nếu vai trò xem được tất cả.
 */
export const ownDocsOf = (actor: Actor): string | null => (actor.role.code === 'SALES' ? actor.user.id : null);

/**
 * [XÁC NHẬN 21/12/2026] Vai trò Vận chuyển (chỉ có quyền `driver`, không có `delivery`) chỉ dùng trang Người giao:
 * chỉ thấy và chỉ xác nhận "Giao xong" các đơn có tên người giao trùng tên mình, chỉ thấy vị trí của chính mình.
 */
export const isDriverOnly = (actor: Actor): boolean => levelOf(actor.role, 'delivery') === 'none' && levelOf(actor.role, 'driver') !== 'none';

/** Mã nhân viên không bao giờ trùng nhân viên nào: tài khoản tổ bán chưa gắn nhân viên thì không có khách nào. */
const NO_EMPLOYEE = '0';

/**
 * [XÁC NHẬN 18/12/2026] Mỗi khách hàng chỉ do một nhân viên bán hàng chăm (nhân viên phụ trách ghi trên khách), khách mới do ai thêm
 * thì người đó chăm, và tài khoản tổ bán chỉ xem được khách của mình. Trả về mã nhân viên gắn với tài khoản (để lọc khách có
 * nhân viên phụ trách trùng mã đó), hoặc null nếu vai trò xem được mọi khách.
 */
export const ownCustomersOf = (actor: Actor): string | null => (actor.role.code === 'SALES' ? (actor.user.employeeId ?? NO_EMPLOYEE) : null);

/** Tài khoản tổ bán chỉ lập chứng từ cho khách của mình. */
export async function assertOwnCustomer(db: Db | { selectFrom: Db['selectFrom'] }, actor: Actor, customerId: string): Promise<void> {
  const employee = ownCustomersOf(actor);
  if (employee === null) return;
  const row = await db.selectFrom('accountObject').select('salesPersonId').where('accountObjectId', '=', customerId).executeTakeFirst();
  if (!row || String(row.salesPersonId ?? '') !== employee) throw badRequest('Khách hàng này không thuộc danh sách khách bạn phụ trách.');
}
