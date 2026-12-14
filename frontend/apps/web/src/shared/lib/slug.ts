/**
 * "Nhóm khách hàng, nhà cung cấp" -> "nhom-khach-hang-nha-cung-cap".
 * Dùng để tạo đường dẫn và để tìm kiếm không phân biệt dấu.
 */
export function toSlug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
