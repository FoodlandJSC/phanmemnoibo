import type { Role } from './permissions';

/** Đăng nhập bằng email (`app_user.email`). */
export interface LoginInput {
  email: string;
  password: string;
  /** Giữ phiên sau khi đóng trình duyệt. */
  remember: boolean;
}

/** Người đang đăng nhập và vai trò của họ. */
export interface Session {
  userId: string;
  role: Role;
}

/** `app_user.status`: 0 chưa kích hoạt, 1 đang hoạt động, 2 ngừng. */
export type UserStatus = 0 | 1 | 2;
