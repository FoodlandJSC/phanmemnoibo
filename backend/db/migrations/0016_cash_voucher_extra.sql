-- Phiếu thu, chi: trường FE đã dùng mà SQL v10 chưa có chỗ lưu (phương thức chi, tài khoản nhận, CMND séc tiền mặt, mã chi tiết dòng...).
ALTER TABLE cash_voucher      ADD COLUMN extra JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(extra) = 'object');
ALTER TABLE cash_voucher_line ADD COLUMN extra JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(extra) = 'object');
