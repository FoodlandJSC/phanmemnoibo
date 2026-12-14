/** Nhật ký truy cập toàn hệ thống (Hệ thống → Nhật ký truy cập). Khác nhật ký riêng ở "Tài khoản của tôi". */
export const AUDIT_ACTION_LABELS = {
  add: 'Thêm',
  edit: 'Sửa',
  delete: 'Xóa',
  post: 'Ghi sổ',
  unpost: 'Bỏ ghi',
  login: 'Đăng nhập',
  logout: 'Đăng xuất',
  'login-failed': 'Đăng nhập sai',
} as const;

export type AuditAction = keyof typeof AUDIT_ACTION_LABELS;

export interface AuditEntry {
  id: string;
  userName: string;
  /** Thời điểm đầy đủ (ISO 8601). */
  at: string;
  object: string;
  action: AuditAction;
  /** Mỗi tham chiếu một dòng, ví dụ "Số chứng từ: BH00001". */
  reference: string;
  /** Nội dung thay đổi, nhiều dòng. */
  detail: string;
  computer: string;
  ip: string;
}

export interface AuditQuery {
  from: string;
  to: string;
}
