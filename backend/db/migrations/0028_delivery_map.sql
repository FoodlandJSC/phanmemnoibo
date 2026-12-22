-- Bản đồ giao hàng: nhớ tọa độ đã tra từ địa chỉ (tra một lần, dùng lại) và vị trí mới nhất của người giao.
-- Địa chỉ tra qua dịch vụ bản đồ ngoài (OpenStreetMap Nominatim) nên chỉ gửi phần địa chỉ đã bỏ số điện thoại, tên người.
CREATE TABLE geocode_cache (
    query_key  VARCHAR(400) PRIMARY KEY,              -- địa chỉ đã chuẩn hóa (không dấu, chữ thường)
    query_text VARCHAR(400) NOT NULL,                 -- chuỗi đã gửi đi tra
    latitude   DOUBLE PRECISION,                      -- null: dịch vụ không tìm thấy
    longitude  DOUBLE PRECISION,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE driver_location (
    user_id     BIGINT PRIMARY KEY REFERENCES app_user(user_id) ON DELETE CASCADE,
    latitude    DOUBLE PRECISION NOT NULL,
    longitude   DOUBLE PRECISION NOT NULL,
    accuracy    DOUBLE PRECISION,                     -- mét
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
