-- Giao nhận: trạng thái giao của chứng từ bán (v10 chưa có). Không có dòng = "Chờ giao".
-- Thời điểm là giờ địa phương người dùng nhập (không kèm múi giờ).
CREATE TABLE delivery_record (
    sales_voucher_id BIGINT PRIMARY KEY REFERENCES sales_voucher(sales_voucher_id) ON DELETE CASCADE,
    shipped_at       TIMESTAMP,                       -- bấm "Bắt đầu giao"
    delivered_at     TIMESTAMP,                       -- bấm "Giao xong"
    deliverer        VARCHAR(255) NOT NULL,
    note             VARCHAR(500),
    confirmed_by     VARCHAR(50),                     -- mã người dùng bấm "Giao xong"
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
