/**
 * Tải một chuỗi CSV về máy. Thêm BOM để Excel mở đúng tiếng Việt có dấu.
 * AG Grid bản Community chỉ xuất được CSV (xuất .xlsx thật là tính năng Enterprise).
 */
export function downloadCsv(fileName: string, csv: string) {
  const blob = new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName.endsWith('.csv') ? fileName : `${fileName}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
