-- Trang "Tài khoản của tôi": phần hồ sơ ngoài v10 (ảnh, ngày sinh, giới tính, liên hệ khác) và phiên đăng nhập
-- để xem, đăng xuất từng thiết bị.
ALTER TABLE app_user ADD COLUMN profile JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(profile) = 'object');

CREATE TABLE user_session (
    session_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     BIGINT NOT NULL REFERENCES app_user(user_id) ON DELETE CASCADE,
    computer    VARCHAR(100),                     -- trình duyệt hoặc tên máy
    os          VARCHAR(50),
    ip          VARCHAR(45),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at  TIMESTAMPTZ NOT NULL,
    revoked_at  TIMESTAMPTZ
);
CREATE INDEX ix_user_session_user ON user_session(user_id, created_at DESC);
