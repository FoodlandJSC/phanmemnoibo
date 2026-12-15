-- Báo giá: ghi chú tham chiếu (FE: referenceNote) và cờ hàng khuyến mại trên dòng (không tính tiền).
ALTER TABLE quotation ADD COLUMN reference_note VARCHAR(500);
ALTER TABLE quotation_line ADD COLUMN is_promotion BOOLEAN NOT NULL DEFAULT FALSE;
