import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { FunctionKey, Role } from '@foodland/shared';

export interface AuthUser {
  id: string;
  userCode: string;
  email: string;
  fullName: string;
  roleCode: string;
  /** Nhân viên (danh mục đối tượng) gắn với tài khoản; null khi chưa gắn. */
  employeeId: string | null;
}

/** Người đang thao tác, kèm nơi thao tác (để ghi nhật ký). */
export interface Actor {
  user: AuthUser;
  role: Role;
  ip: string;
  computer: string;
  os: string;
  /** Phiên đang dùng (bảng user_session). */
  sessionId: string;
}

export const IS_PUBLIC = 'foodland:public';
/** Cho phép gọi khi chưa đăng nhập (đăng nhập, kiểm tra sức khỏe). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export interface PermissionMeta {
  /** Nhiều chức năng: có một trong các chức năng đủ mức là được. */
  fn: FunctionKey | FunctionKey[] | 'admin';
  /** Mặc định: GET cần 'view', các phương thức khác cần 'full'. */
  level?: 'view' | 'full';
}
export const PERMISSION = 'foodland:permission';
/** Quyền cần có theo chức năng (shared/permissions.ts); 'admin' = chỉ Quản trị. */
export const Permission = (fn: PermissionMeta['fn'], level?: PermissionMeta['level']) => SetMetadata(PERMISSION, { fn, level } satisfies PermissionMeta);

export const CurrentActor = createParamDecorator((_: unknown, context: ExecutionContext): Actor => {
  const request = context.switchToHttp().getRequest<{ actor?: Actor }>();
  if (!request.actor) throw new Error('Chưa có người thao tác: thiếu AuthGuard hoặc đường dẫn @Public.');
  return request.actor;
});
