-- Giao nhận: thêm bước "Kho đã lấy hàng" giữa "Chờ xuất kho" và "Chờ giao". Lập chứng từ bán xong đơn vào "Chờ xuất kho"
-- (kể cả đã tích kiêm phiếu xuất kho) cho tới khi kho xác nhận đã lấy hàng ra. Không có dòng = "Chờ xuất kho".
ALTER TABLE delivery_record
    ADD COLUMN picked_at TIMESTAMP,                   -- bấm "Kho đã lấy hàng"
    ADD COLUMN picked_by VARCHAR(50);                 -- mã người dùng bấm
