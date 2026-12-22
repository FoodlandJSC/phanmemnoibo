-- Dữ liệu mua bán chuyển từ MISA (16/12/2026): phần đã thực hiện trước khi dùng phần mềm, không có chứng từ đi kèm.
-- Số đã nhận, đã giao, giá trị đã xuất hóa đơn hiển thị = các cột này cộng với số tính từ chứng từ lập trong phần mềm.
ALTER TABLE purchase_order_line ADD COLUMN received_before NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (received_before >= 0);
ALTER TABLE sales_order_line ADD COLUMN delivered_before NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (delivered_before >= 0);
ALTER TABLE sales_order ADD COLUMN invoiced_before NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (invoiced_before >= 0);

-- Đơn giá mua gần nhất mang từ MISA; chỉ dùng khi phần mềm chưa có chứng từ mua của mặt hàng.
ALTER TABLE item_price DROP CONSTRAINT item_price_price_kind_check;
ALTER TABLE item_price ADD CONSTRAINT item_price_price_kind_check
    CHECK (price_kind IN ('SALE_1','SALE_2','SALE_3','SALE_FIXED','PURCHASE_FIXED','PURCHASE_LAST'));
