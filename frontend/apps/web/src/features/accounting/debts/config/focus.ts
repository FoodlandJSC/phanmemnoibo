/**
 * Bộ lọc gửi kèm khi mở trang công nợ từ nơi khác (ví dụ Phân tích tài chính), truyền qua `navigate(path, { state })`.
 * Trang công nợ đọc ra, lọc sẵn, hiện nhãn "Đang lọc" kèm nút bỏ lọc.
 */
export interface DebtFocus {
  /** Chữ hiện ở thanh lọc: "Nợ quá hạn 31–60 ngày", tên khách... */
  label: string;
  /** Chỉ giữ các đối tượng này (mã nội bộ của khách hoặc nhà cung cấp). */
  partnerIds?: string[];
  /** Chỉ giữ đối tượng có nợ quá hạn. */
  overdueOnly?: boolean;
  /** Ngày chốt công nợ (YYYY-MM-DD); bỏ trống thì lấy hôm nay. */
  asOf?: string;
}

/** Đọc `location.state`; trả `null` nếu không phải bộ lọc hợp lệ. */
export function readDebtFocus(state: unknown): DebtFocus | null {
  if (!state || typeof state !== 'object') return null;
  const s = state as Partial<DebtFocus>;
  if (typeof s.label !== 'string') return null;
  return {
    label: s.label,
    partnerIds: Array.isArray(s.partnerIds) ? s.partnerIds.filter((x): x is string => typeof x === 'string') : undefined,
    overdueOnly: s.overdueOnly === true ? true : undefined,
    asOf: typeof s.asOf === 'string' ? s.asOf : undefined,
  };
}
