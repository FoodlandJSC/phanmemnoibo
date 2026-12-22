-- Bản đồ giao hàng: người giao tự chọn phương tiện (xe máy hoặc ô tô) trên trang Người giao; bản đồ vẽ biểu tượng xe tương ứng.
ALTER TABLE driver_location
    ADD COLUMN vehicle VARCHAR(10) NOT NULL DEFAULT 'motorbike' CHECK (vehicle IN ('motorbike', 'car'));
