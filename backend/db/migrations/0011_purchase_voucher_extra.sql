-- Chứng từ mua hàng: các trường FE đã dùng mà SQL v10 chưa có chỗ lưu.
-- Phiếu nhập (voucher_no + ngày) và phiếu chi (doc_type/doc_no/posting_date/doc_date) là hai số riêng trên một chứng từ.
ALTER TABLE purchase_voucher
    ADD COLUMN voucher_no           VARCHAR(50),
    ADD COLUMN voucher_posting_date DATE,
    ADD COLUMN voucher_date         DATE,
    ADD COLUMN deliverer_name       VARCHAR(255),
    ADD COLUMN shipping_fee         NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (shipping_fee >= 0),
    ADD COLUMN shipping_payee       VARCHAR(10)   NOT NULL DEFAULT 'carrier' CHECK (shipping_payee IN ('supplier','carrier')),
    ADD COLUMN extra                JSONB         NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(extra) = 'object');
CREATE UNIQUE INDEX uq_pv_voucher_no ON purchase_voucher (lower(voucher_no)) WHERE voucher_no IS NOT NULL;

ALTER TABLE purchase_voucher_line
    ADD COLUMN shipping_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
    ADD COLUMN extra           JSONB         NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(extra) = 'object');
