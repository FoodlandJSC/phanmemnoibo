-- Đợt thu nợ (Bán hàng → Công nợ → Thu nợ): chỉ lưu thông tin đợt, chưa gắn phiếu thu nào [GIẢ ĐỊNH, như bản FE cũ].
CREATE TABLE collection_drive (
    drive_id        BIGSERIAL PRIMARY KEY,
    name            VARCHAR(255) NOT NULL,
    from_date       DATE NOT NULL,
    to_date         DATE NOT NULL,
    total_debt      NUMERIC(18,2) NOT NULL DEFAULT 0,
    target_percent  NUMERIC(7,4)  NOT NULL DEFAULT 0,
    target_amount   NUMERIC(18,2) NOT NULL DEFAULT 0,
    note            VARCHAR(500),
    created_by      BIGINT REFERENCES app_user(user_id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_drive_dates CHECK (to_date >= from_date)
);
CREATE UNIQUE INDEX uq_collection_drive_name ON collection_drive (lower(name));
