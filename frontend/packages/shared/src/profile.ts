import type { Gender } from './catalog';

/** Tài khoản của người đang đăng nhập (màn hình "Tài khoản" của MISA). */
export type ProfileGender = Gender | 'other';
export const PROFILE_GENDER_LABELS: Record<ProfileGender, string> = { male: 'Nam', female: 'Nữ', other: 'Khác' };

export interface UserProfile {
  userCode: string;
  roleCode: string;
  /** Tên vai trò để hiển thị. */
  roleName: string;
  jobTitle: string;
  lastName: string;
  firstName: string;
  /** Ảnh đại diện dạng data URL, rỗng nếu chưa có. */
  avatar: string;
  birthDate: string | null;
  gender: ProfileGender;
  /** Số điện thoại và email dùng để đăng nhập. */
  phone: string;
  phoneVerified: boolean;
  email: string;
  emailVerified: boolean;
  otherPhone: string;
  otherEmail: string;
  address: string;
  postalCode: string;
  /** Đã bật xác thực 2 yếu tố (mã 6 số gửi về email khi đăng nhập). */
  twoFactorEnabled: boolean;
}

/** Phần người dùng tự sửa được. */
export type ProfileInput = Pick<
  UserProfile,
  'lastName' | 'firstName' | 'birthDate' | 'gender' | 'otherPhone' | 'otherEmail' | 'address' | 'postalCode'
>;
export type LoginField = 'phone' | 'email';

export interface PasswordChangeInput {
  current: string;
  next: string;
  confirm: string;
}

export interface DeviceInfo {
  os: string;
  computer: string;
  ip: string;
}

export interface LoginDevice extends DeviceInfo {
  id: string;
  lastLoginAt: string;
  /** Thiết bị đang dùng, không tự đăng xuất được từ danh sách. */
  current: boolean;
}

export type ActivityAction = 'login' | 'login-failed' | 'logout' | 'password' | 'two-factor-on' | 'two-factor-off';
export const ACTIVITY_LABELS: Record<ActivityAction, string> = {
  login: 'Đăng nhập thành công',
  'login-failed': 'Đăng nhập thất bại',
  logout: 'Đăng xuất',
  password: 'Đổi mật khẩu',
  'two-factor-on': 'Bật xác thực 2 yếu tố',
  'two-factor-off': 'Tắt xác thực 2 yếu tố',
};

export interface ActivityEntry extends DeviceInfo {
  id: string;
  at: string;
  action: ActivityAction;
  software: string;
}

/** Thiết bị và nhật ký tăng dần nên lọc, phân trang ở server. `from`, `to` là ngày yyyy-mm-dd. */
export interface LogQuery {
  search: string;
  from: string | null;
  to: string | null;
  page: number;
  pageSize: number;
}

export interface LogPage<T> {
  items: T[];
  total: number;
}

export const profileName = (p: Pick<UserProfile, 'lastName' | 'firstName'>) => `${p.lastName} ${p.firstName}`.trim();

export const PASSWORD_RULE = 'Mật khẩu có tối thiểu 8 ký tự bao gồm số, chữ hoa, chữ thường.';
export const isStrongPassword = (value: string) =>
  value.length >= 8 && /\d/.test(value) && /\p{Lu}/u.test(value) && /\p{Ll}/u.test(value);
