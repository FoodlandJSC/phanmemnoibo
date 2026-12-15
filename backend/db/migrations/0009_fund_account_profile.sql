-- Tài khoản ngân hàng của công ty (fund_account, fund_type = BANK): thông tin FE đã dùng gom vào `profile`
-- (bankId = mã trong danh mục Ngân hàng, province, branchAddress, holder, defaultFor, description).
ALTER TABLE fund_account ADD COLUMN profile JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(profile) = 'object');
