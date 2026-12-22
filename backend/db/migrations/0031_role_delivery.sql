-- Vai trò Vận chuyển [XÁC NHẬN 21/12/2026]: chỉ dùng trang Giao nhận → Người giao, xem và bấm "Giao xong" các đơn được gán cho mình,
-- chia sẻ vị trí. Quyền riêng `driver` (không phải `delivery`) nên không thấy Giám sát, Bản đồ, Đơn đi, Hàng về và không thấy đơn người khác.
INSERT INTO role (role_code, role_name, description, permissions, can_view_hr, can_post, is_system) VALUES
    ('DELIVERY', 'Vận chuyển', 'Chỉ dùng trang Giao nhận, tab Người giao: xem và xác nhận giao xong đơn được gán cho mình, chia sẻ vị trí',
     '{"driver":"full"}'::jsonb, FALSE, FALSE, TRUE)
ON CONFLICT (role_code) DO NOTHING;
