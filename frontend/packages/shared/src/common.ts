/** Khóa nội bộ của bản ghi. */
export type ID = string;

/** Ngày dạng ISO 'YYYY-MM-DD' (không kèm giờ). */
export type ISODate = string;

/** Người lập và lúc lập chứng từ, do máy chủ gắn vào danh sách và chi tiết. Chứng từ nhập từ MISA ghi tên tài khoản đã nhập. */
export interface Authored {
  createdByName?: string;
  createdAt?: string | null;
}
