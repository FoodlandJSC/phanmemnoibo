import type { UserStatus } from './auth';

/** Người dùng phần mềm (`app_user`), ADMIN quản lý. */
export interface AppUser {
  id: string;
  userCode: string;
  lastName: string;
  firstName: string;
  email: string;
  phone: string;
  jobTitle: string;
  roleCode: string;
  /** Nhân viên tương ứng trong danh mục, nếu có. */
  employeeId: string | null;
  status: UserStatus;
  /** Đã bật xác thực 2 yếu tố. Chỉ đọc: người dùng tự bật, quản trị chỉ đặt lại được. */
  twoFactorEnabled: boolean;
}

export type AppUserInput = Omit<AppUser, 'id' | 'twoFactorEnabled'> & {
  /** Bắt buộc khi thêm; khi sửa để trống nghĩa là giữ nguyên. */
  password?: string;
};

export const USER_STATUS_LABELS: Record<UserStatus, string> = { 0: 'Chưa kích hoạt', 1: 'Đang hoạt động', 2: 'Ngừng' };
