-- Đối trừ chứng từ công nợ và bù trừ công nợ (SQL v10 chưa có bảng cho hai nghiệp vụ này).
--  debt_offset(+line): đối trừ phần thu (chi) trước, giảm trừ khác vào hóa đơn còn nợ của cùng đối tượng; không có bút toán.
--  debt_netting(+line): bù trừ 131 với 331 của một đối tượng; có bút toán Nợ 331 / Có 131 (ref_type DEBT_NETTING).
-- doc_id là mã dòng công nợ (DebtDoc.id) dạng chữ, vì dòng công nợ có thể là chứng từ, phiếu thu hoặc số dư đầu kỳ.
CREATE TABLE debt_offset (
    offset_id         BIGSERIAL PRIMARY KEY,
    kind              VARCHAR(10) NOT NULL CHECK (kind IN ('RECEIVABLE','PAYABLE')),
    account_object_id BIGINT NOT NULL REFERENCES account_object(account_object_id),
    offset_date       DATE NOT NULL,
    created_by        BIGINT REFERENCES app_user(user_id),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_debt_offset_obj ON debt_offset(kind, account_object_id);
CREATE TABLE debt_offset_line (
    line_id        BIGSERIAL PRIMARY KEY,
    offset_id      BIGINT NOT NULL REFERENCES debt_offset(offset_id) ON DELETE CASCADE,
    payment_doc_id VARCHAR(100) NOT NULL,
    payment_kind   VARCHAR(20)  NOT NULL,
    payment_date   DATE NOT NULL,
    payment_no     VARCHAR(50)  NOT NULL DEFAULT '',
    debt_doc_id    VARCHAR(100) NOT NULL,
    debt_kind      VARCHAR(20)  NOT NULL,
    debt_date      DATE NOT NULL,
    debt_no        VARCHAR(50)  NOT NULL DEFAULT '',
    invoice_no     VARCHAR(50)  NOT NULL DEFAULT '',
    amount         NUMERIC(18,2) NOT NULL CHECK (amount > 0)
);
CREATE INDEX ix_debt_offset_line ON debt_offset_line(offset_id);

CREATE TABLE debt_netting (
    netting_id        BIGSERIAL PRIMARY KEY,
    voucher_no        VARCHAR(50) NOT NULL UNIQUE,
    account_object_id BIGINT NOT NULL REFERENCES account_object(account_object_id),
    doc_date          DATE NOT NULL,
    description       VARCHAR(500),
    amount            NUMERIC(18,2) NOT NULL CHECK (amount > 0),
    created_by        BIGINT REFERENCES app_user(user_id),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE debt_netting_line (
    line_id    BIGSERIAL PRIMARY KEY,
    netting_id BIGINT NOT NULL REFERENCES debt_netting(netting_id) ON DELETE CASCADE,
    side       CHAR(1) NOT NULL CHECK (side IN ('R','P')),
    doc_id     VARCHAR(100) NOT NULL,
    doc_kind   VARCHAR(20)  NOT NULL,
    doc_date   DATE NOT NULL,
    doc_no     VARCHAR(50)  NOT NULL DEFAULT '',
    invoice_no VARCHAR(50)  NOT NULL DEFAULT '',
    amount     NUMERIC(18,2) NOT NULL CHECK (amount > 0)
);
CREATE INDEX ix_debt_netting_line ON debt_netting_line(netting_id);
