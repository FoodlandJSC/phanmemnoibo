-- Phiếu nhập/xuất kho lập ở Kho: các trường FE đã dùng mà SQL v10 chưa có chỗ lưu (gom vào extra, chỉ để hiển thị/in).
ALTER TABLE stock_receipt      ADD COLUMN extra JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(extra) = 'object');
ALTER TABLE stock_receipt_line ADD COLUMN extra JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(extra) = 'object');
ALTER TABLE stock_issue        ADD COLUMN extra JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(extra) = 'object');
ALTER TABLE stock_issue_line   ADD COLUMN extra JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(extra) = 'object');
