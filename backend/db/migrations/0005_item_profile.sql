-- Vật tư hàng hóa: các trường FE đã dùng mà v10 chưa có cột (mô tả, thời hạn bảo hành, nguồn gốc, diễn giải khi mua/bán,
-- giá bán là giá sau thuế, nhóm hàng chịu thuế TTĐB, có chiết khấu, đặc tính) gom vào `profile`; ảnh lưu thẳng ở `image_data`
-- (data URL, tối đa ~400KB; khi cần lưu file thì đổi sang image_path đã có).
ALTER TABLE item
    ADD COLUMN profile    JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(profile) = 'object'),
    ADD COLUMN image_data TEXT;
