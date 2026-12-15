/** Nhập danh mục và tồn đầu kỳ từ file Excel. FE đọc file, ghép cột thành khóa; backend kiểm tra và ghi. */
export type ImportEntity = 'customers' | 'vendors' | 'items' | 'opening-stock';

export interface ImportRow {
  /** Số dòng trong file Excel, để báo lỗi. */
  row: number;
  values: Record<string, string | number>;
}

export interface ImportRequest {
  rows: ImportRow[];
  /** Mã đã có: true thì cập nhật các cột có dữ liệu trong file, false thì bỏ qua. */
  updateExisting: boolean;
  /** true: chỉ kiểm tra, không ghi gì. */
  dryRun: boolean;
  /** Chỉ dùng cho tồn đầu kỳ. */
  performerId?: string;
  receiptDate?: string;
  /** Giá trị, đơn giá trong file tồn đầu kỳ đã gồm thuế GTGT; mặc định chưa gồm, backend cộng thêm. */
  valuesIncludeVat?: boolean;
}

export interface ImportIssue {
  row: number;
  code: string;
  message: string;
}

export interface ImportResult {
  created: number;
  updated: number;
  skipped: number;
  errors: ImportIssue[];
  warnings: ImportIssue[];
  /** Danh mục phụ sẽ được tạo thêm: đơn vị tính, nhóm, kho. */
  newRefs: { label: string; names: string[] }[];
}
