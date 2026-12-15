-- Giá trị còn lại của lô = giá trị nhập - giá trị đã xuất (không tính lại từ đơn giá đã làm tròn),
-- để màn hình tồn kho khớp đến từng đồng với sổ kho và báo cáo.
CREATE OR REPLACE VIEW v_stock_layer AS
SELECT srl.line_id             AS stock_receipt_line_id,
       sr.receipt_type, sr.doc_no, sr.doc_date, srl.warehouse_id, srl.item_id, srl.lot_no, srl.expiry_date,
       srl.main_quantity       AS in_quantity,
       COALESCE(a.used, 0)     AS used_quantity,
       srl.main_quantity - COALESCE(a.used, 0) AS remaining_quantity,
       srl.main_unit_cost      AS unit_cost,
       CASE WHEN srl.main_quantity = COALESCE(a.used, 0) THEN 0 ELSE srl.amount - COALESCE(a.used_amount, 0) END AS remaining_amount
FROM stock_receipt_line srl
JOIN stock_receipt sr ON sr.stock_receipt_id = srl.stock_receipt_id
LEFT JOIN (SELECT stock_receipt_line_id, SUM(quantity) AS used, SUM(amount) AS used_amount
             FROM stock_issue_allocation GROUP BY stock_receipt_line_id) a
       ON a.stock_receipt_line_id = srl.line_id;
