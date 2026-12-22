-- Xác thực 2 yếu tố bằng mã 6 số gửi về email [XÁC NHẬN 21/12/2026, thay cho ứng dụng Authenticator vì khó dùng với nhân viên văn phòng].
-- Tùy chọn cho từng người. Đăng nhập đúng mật khẩu thì gửi mã về app_user.email; nhập đúng mã mới vào được.
-- login_challenge: một lần chờ nhập mã (lúc đăng nhập hoặc lúc bật). Chỉ lưu băm của mã, hết hạn 10 phút, sai quá 5 lần thì hủy.
-- trusted_device: "nhớ máy này": máy đã nhập mã đúng thì 30 ngày không hỏi lại (cookie ngẫu nhiên, chỉ lưu băm).
ALTER TABLE app_user ADD COLUMN two_factor_enabled_at TIMESTAMPTZ;

CREATE TABLE login_challenge (
    challenge_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      BIGINT NOT NULL REFERENCES app_user(user_id) ON DELETE CASCADE,
    purpose      VARCHAR(10) NOT NULL CHECK (purpose IN ('login', 'enable')),
    code_hash    TEXT NOT NULL,
    remember     BOOLEAN NOT NULL DEFAULT FALSE,   -- chọn "Ghi nhớ đăng nhập" ở bước nhập mật khẩu
    attempts     INT NOT NULL DEFAULT 0,          -- số lần nhập sai
    sends        INT NOT NULL DEFAULT 1,          -- số lần đã gửi mã (gửi lại tối đa 5)
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at   TIMESTAMPTZ NOT NULL,
    used_at      TIMESTAMPTZ
);
CREATE INDEX ix_login_challenge_user ON login_challenge(user_id, created_at DESC);

CREATE TABLE trusted_device (
    device_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      BIGINT NOT NULL REFERENCES app_user(user_id) ON DELETE CASCADE,
    token_hash   TEXT NOT NULL UNIQUE,
    label        VARCHAR(150),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at   TIMESTAMPTZ NOT NULL,
    last_used_at TIMESTAMPTZ
);
CREATE INDEX ix_trusted_device_user ON trusted_device(user_id);
