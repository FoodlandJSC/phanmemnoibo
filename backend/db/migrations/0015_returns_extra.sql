-- Trả lại hàng bán / hàng mua: trường FE đã dùng mà SQL v10 chưa có chỗ lưu (đính kèm, hóa đơn, ngày khi không có chứng từ tiền, ...).
ALTER TABLE sales_return         ADD COLUMN extra JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(extra) = 'object');
ALTER TABLE sales_return_line    ADD COLUMN extra JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(extra) = 'object');
ALTER TABLE purchase_return      ADD COLUMN extra JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(extra) = 'object');
ALTER TABLE purchase_return_line ADD COLUMN extra JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(extra) = 'object');
