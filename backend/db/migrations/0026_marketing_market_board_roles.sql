-- Thêm ba vai trò còn thiếu [GIẢ ĐỊNH, theo docs/HANDOVER.md]: Truyền thông, Thị trường, Ban giám đốc.
-- Migration 0003 chỉ UPDATE quyền cho ba vai trò này nhưng chưa bao giờ INSERT nên không có hàng nào được áp dụng.
-- Truyền thông và Thị trường chỉ xem Thống kê bán hàng (không có Nhân viên bán hàng); Ban giám đốc xem tất cả, không ghi sổ.
INSERT INTO role (role_code, role_name, description, permissions, can_view_hr, can_post, is_system) VALUES
    ('MARKETING', 'Truyền thông', 'Xem thống kê bán hàng, kho, hàng hóa, khách hàng',
     '{"salesAnalytics":"view","stock":"view","stockVouchers":"view","waiting":"view","quotations":"view","delivery":"view","customers":"view","items":"view"}'::jsonb,
     FALSE, FALSE, TRUE),
    ('MARKET', 'Thị trường', 'Xem thống kê bán hàng, đơn đặt hàng, đơn mua, kho, hàng hóa, khách hàng',
     '{"salesAnalytics":"view","stock":"view","stockVouchers":"view","waiting":"view","quotations":"view","salesOrders":"view","purchaseOrders":"view","delivery":"view","customers":"view","items":"view"}'::jsonb,
     FALSE, FALSE, TRUE),
    ('BOARD', 'Ban giám đốc', 'Xem toàn bộ, không sửa',
     '{"quotations":"view","salesOrders":"view","salesVouchers":"view","salesReturns":"view","receivables":"view","purchaseOrders":"view","purchaseVouchers":"view","purchaseReturns":"view","payables":"view","stock":"view","stockVouchers":"view","waiting":"view","stockCounts":"view","warehouses":"view","delivery":"view","salesAnalytics":"view","staffAnalytics":"view","cash":"view","bank":"view","tools":"view","openingBalances":"view","accounting":"view","customers":"view","vendors":"view","items":"view"}'::jsonb,
     FALSE, FALSE, TRUE)
ON CONFLICT (role_code) DO NOTHING;
