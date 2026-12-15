-- Đơn đặt hàng: trường FE đã dùng mà SQL v10 chưa có chỗ lưu (số ngày được nợ, tham chiếu, tab Khác, hàng khuyến mại).
ALTER TABLE sales_order      ADD COLUMN extra JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(extra) = 'object');
ALTER TABLE sales_order_line ADD COLUMN extra JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(extra) = 'object');
