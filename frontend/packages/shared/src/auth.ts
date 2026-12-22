import type { Role } from './permissions';

/** Đăng nhập bằng email (`app_user.email`). */
export interface LoginInput {
  email: string;
  password: string;
  /** Giữ phiên sau khi đóng trình duyệt. */
  remember: boolean;
}

/** Đúng mật khẩu nhưng tài khoản bật 2 yếu tố (và máy này chưa được nhớ): chờ nhập mã 6 số vừa gửi về email. */
export interface LoginChallenge {
  twoFactor: true;
  challenge: string;
  /** Email đã che bớt, vd `a***@gmail.com`. */
  email: string;
}

/** Bước nhập mã sau khi nhập mật khẩu. `trustDevice`: nhớ máy này 30 ngày, lần sau không hỏi mã. */
export interface LoginCodeInput {
  challenge: string;
  code: string;
  trustDevice: boolean;
}

/** Người đang đăng nhập và vai trò của họ. */
export interface Session {
  userId: string;
  role: Role;
}

/** `app_user.status`: 0 chưa kích hoạt, 1 đang hoạt động, 2 ngừng. */
export type UserStatus = 0 | 1 | 2;
