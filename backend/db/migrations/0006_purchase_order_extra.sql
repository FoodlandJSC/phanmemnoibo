-- Đơn mua hàng: các trường FE đã dùng mà v10 chưa có cột (số ngày được nợ, địa điểm giao hàng, điều khoản khác,
-- số chứng từ CUKCUK; mã quy cách trên dòng hàng). Đơn giá sau thuế tính được nên không lưu.
ALTER TABLE purchase_order
    ADD COLUMN credit_days    INT CHECK (credit_days >= 0),
    ADD COLUMN delivery_place VARCHAR(500),
    ADD COLUMN other_terms    VARCHAR(1000),
    ADD COLUMN cukcuk_no      VARCHAR(50);
ALTER TABLE purchase_order_line
    ADD COLUMN spec_code VARCHAR(50);
