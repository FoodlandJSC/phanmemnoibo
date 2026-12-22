import type { ISODate } from './common';

/** Kỳ kế toán: một CSDL chạy liên tục qua các năm, cuối năm khóa sổ (không làm mỗi năm một bộ dữ liệu). */
export interface PeriodSettings {
  /** Ngày của số dư đầu kỳ (tồn kho, công nợ nhập lúc bắt đầu dùng). */
  openingDate: ISODate;
  /** Chứng từ có ngày hạch toán từ ngày này trở về trước không thêm, sửa, xóa được; `null` = chưa khóa. */
  lockDate: ISODate | null;
}
