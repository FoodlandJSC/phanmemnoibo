/** Giả lập độ trễ mạng để thấy trạng thái đang tải. */
export const delay = (ms = 120) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Sao chép sâu để dữ liệu giả không bị sửa nhầm từ phía giao diện. */
export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
