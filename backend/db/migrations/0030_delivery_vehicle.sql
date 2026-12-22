-- Giao nhận: khi bấm "Bắt đầu giao" chọn phương tiện (xe máy hoặc ô tô); bản đồ vẽ biểu tượng xe tương ứng cho đơn đang giao.
ALTER TABLE delivery_record
    ADD COLUMN vehicle VARCHAR(10) CHECK (vehicle IN ('motorbike', 'car'));
