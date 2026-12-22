-- Chứng từ bán hàng: các trường FE đã dùng mà SQL v10 chưa có chỗ lưu.
-- voucher_no = số chứng từ ghi nợ, cash_no = số phiếu thu (thu tiền ngay); số đang dùng nằm ở doc_type/doc_no.
-- extra gom các trường chỉ để hiển thị/in: đơn vị đại lý/ủy thác, người nộp/nhận, tab Khác, thông tin xuất khẩu...
ALTER TABLE sales_voucher
    ADD COLUMN voucher_no VARCHAR(50),
    ADD COLUMN cash_no    VARCHAR(50),
    ADD COLUMN extra      JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(extra) = 'object');
CREATE UNIQUE INDEX uq_sv_voucher_no ON sales_voucher (lower(voucher_no)) WHERE voucher_no IS NOT NULL AND voucher_no <> '';

ALTER TABLE sales_voucher_line
    ADD COLUMN extra JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(extra) = 'object');
