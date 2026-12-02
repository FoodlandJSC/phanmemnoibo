/**
 * Sinh id tạm ở phía client (ví dụ cho dòng chứng từ chưa lưu).
 * Không dùng crypto.randomUUID vì không có sẵn khi chạy qua HTTP trong mạng nội bộ.
 */
export function uid(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}
