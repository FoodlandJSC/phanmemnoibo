-- Đối tượng (khách hàng, nhà cung cấp, nhân viên): thêm các trường FE đã dùng mà v10 chưa có cột.
-- Trường dùng để lọc, thống kê, liên kết thì có cột riêng; phần còn lại (thông tin liên hệ, người nhận hóa đơn,
-- lương...) gom vào `profile` JSONB. Lương, CCCD, ngày sinh chỉ trả về cho vai trò được xem (role.can_view_hr).

ALTER TABLE account_object
    ADD COLUMN description      VARCHAR(1000),
    ADD COLUMN max_debt_amount  NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (max_debt_amount >= 0),
    ADD COLUMN buyer_id         BIGINT REFERENCES account_object(account_object_id),   -- NV mua hàng (khi là NCC)
    ADD COLUMN sales_person_id  BIGINT REFERENCES account_object(account_object_id),   -- NV bán hàng (khi là KH)
    ADD COLUMN created_date     DATE NOT NULL DEFAULT CURRENT_DATE,
    ADD COLUMN region           VARCHAR(50),     -- vùng miền, dùng thống kê
    ADD COLUMN province         VARCHAR(100),
    ADD COLUMN profile          JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(profile) = 'object');

-- Khách hàng cá nhân cũng có CCCD (FE), nên bỏ ràng buộc "chỉ nhân viên mới có CCCD, ngày sinh, chức danh".
ALTER TABLE account_object DROP CONSTRAINT ck_employee_fields;
