-- Giá vốn: giá lô (dùng cho phân tích lãi lỗ, định giá bán) gồm thuế GTGT (quyết định 02/12/2026),
-- còn sổ cái ghi 632/156 theo giá CHƯA thuế vì thuế đầu vào đã ở TK 1331 (quyết định 15/12/2026).
-- vat_amount = phần thuế GTGT nằm trong giá trị nhập kho (amount) của dòng phiếu nhập.
ALTER TABLE stock_receipt_line ADD COLUMN vat_amount NUMERIC(18,2) NOT NULL DEFAULT 0;

-- Bù dữ liệu đã có: nhập mua lấy thuế của dòng mua.
UPDATE stock_receipt_line srl SET vat_amount = pvl.vat_amount
FROM purchase_voucher_line pvl WHERE pvl.line_id = srl.purchase_voucher_line_id;

-- Chuyển kho và khách trả lại hàng lấy theo lô nguồn; lặp để đi hết chuỗi (lô chuyển kho rồi lại chuyển tiếp...).
DO $$
BEGIN
    FOR i IN 1..10 LOOP
        UPDATE stock_receipt_line t SET vat_amount = s.vat
        FROM (SELECT a.stock_issue_line_id AS line_id, SUM(ROUND(a.amount * r.vat_amount / r.amount)) AS vat
                FROM stock_issue_allocation a JOIN stock_receipt_line r ON r.line_id = a.stock_receipt_line_id
               WHERE r.amount <> 0 GROUP BY a.stock_issue_line_id) s
        WHERE t.transfer_issue_line_id = s.line_id;

        UPDATE stock_receipt_line t SET vat_amount = ROUND(t.amount * s.share)
        FROM (SELECT rl.line_id, SUM(a.amount * r.vat_amount / r.amount) / NULLIF(SUM(a.amount), 0) AS share
                FROM sales_return_line rl
                JOIN stock_issue_line il ON il.sales_voucher_line_id = rl.sales_voucher_line_id
                JOIN stock_issue_allocation a ON a.stock_issue_line_id = il.line_id
                JOIN stock_receipt_line r ON r.line_id = a.stock_receipt_line_id AND r.amount <> 0
               GROUP BY rl.line_id) s
        WHERE t.sales_return_line_id = s.line_id AND s.share IS NOT NULL;
    END LOOP;
END $$;

-- Bút toán giá vốn đã ghi theo giá gồm thuế: bỏ phần thuế.
-- Chứng từ bán và phiếu xuất: tỷ lệ thuế của các lô mà dòng đó đã trừ.
UPDATE general_ledger g SET amount = g.amount - ROUND(g.amount * s.share), amount_oc = g.amount_oc - ROUND(g.amount_oc * s.share)
FROM (SELECT il.sales_voucher_line_id AS line_id, il.debit_account, il.credit_account, SUM(a.amount * r.vat_amount / r.amount) / NULLIF(SUM(a.amount), 0) AS share
        FROM stock_issue_line il
        JOIN stock_issue_allocation a ON a.stock_issue_line_id = il.line_id
        JOIN stock_receipt_line r ON r.line_id = a.stock_receipt_line_id AND r.amount <> 0
       WHERE il.sales_voucher_line_id IS NOT NULL
       GROUP BY il.sales_voucher_line_id, il.debit_account, il.credit_account) s
WHERE g.ref_type = 'SALES_VOUCHER' AND g.ref_line_id = s.line_id AND g.debit_account = s.debit_account AND g.credit_account = s.credit_account AND s.share > 0;

UPDATE general_ledger g SET amount = g.amount - ROUND(g.amount * s.share), amount_oc = g.amount_oc - ROUND(g.amount_oc * s.share)
FROM (SELECT il.line_id, SUM(a.amount * r.vat_amount / r.amount) / NULLIF(SUM(a.amount), 0) AS share
        FROM stock_issue_line il
        JOIN stock_issue_allocation a ON a.stock_issue_line_id = il.line_id
        JOIN stock_receipt_line r ON r.line_id = a.stock_receipt_line_id AND r.amount <> 0
       GROUP BY il.line_id) s
WHERE g.ref_type = 'STOCK_ISSUE' AND g.ref_line_id = s.line_id AND s.share > 0;

-- Khách trả lại: dòng bút toán đảo giá vốn (Nợ TK kho, Có TK giá vốn) của dòng trả.
UPDATE general_ledger g SET amount = g.amount - r.vat_amount, amount_oc = g.amount_oc - r.vat_amount
FROM stock_receipt_line r
WHERE g.ref_type = 'SALES_RETURN' AND g.ref_line_id = r.sales_return_line_id AND g.debit_account = r.debit_account AND g.credit_account = r.credit_account AND r.vat_amount > 0;
