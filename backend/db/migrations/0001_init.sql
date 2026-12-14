-- Migration 0001: lược đồ gốc = docs/database/accounting_schema_v10.sql (bản chụp 14/12/2026, đã bỏ BEGIN/COMMIT).
-- Từ đây mọi thay đổi CSDL là migration mới (0002_...), không sửa file này.
-- =====================================================================
--  SCHEMA v10 – FoodlandJSC (nội bộ, thay MISA SME 2022)   [ĐỀ XUẤT, chờ người dùng duyệt]
--  Tên cũ "Tâm An" đã đổi thành FoodlandJSC.
--  DBMS: PostgreSQL 14+
--
--  Dựng từ v9 sau khi FE bước 1 xong. Căn cứ và lý do từng thay đổi: docs/DB_REVIEW_TRUOC_BACKEND.md.
--  v9 (accounting_schema.sql) giữ nguyên để đối chiếu.
--
--  v10 so với v9 (40 bảng -> 46 bảng, thêm CCDC, vai trò, nhật ký, số dư đầu kỳ, kiểm kê hàng hóa):
--   BỎ
--   * branch (+ branch_id ở app_user, warehouse, fund_account, general_ledger):
--     công ty không có chi nhánh. Phiếu xuất loại 3 chỉ còn là CHUYỂN KHO NỘI BỘ một bước
--     (bỏ cột lệnh điều động, chi nhánh nhận, hóa đơn điện tử, giá bán nội bộ).
--   * employee_document; account_object.nationality, tax_deduction_start_date; quotation.status.
--   * purchase_cost_allocation: phần chi phí chia cho dòng đã nằm ở purchase_voucher_line.purchase_cost_amount.
--   * account_object_delivery_address, account_object_bank_account -> cột JSONB trên account_object.
--   * inventory_ledger (bảng) -> view v_inventory_ledger, dựng từ dòng phiếu nhập + phân bổ xuất.
--   * sales_invoice, purchase_invoice -> một bảng invoice (cột direction).
--   * cash_count -> stocktake (kind CASH) dùng chung với kiểm kê hàng hóa và CCDC.
--   THÊM
--   * catalog_entry (danh mục nhỏ dùng chung), exchange_rate, role, app_setting, audit_log,
--     opening_balance, customer_price, stocktake + stocktake_line,
--     tool, tool_allocation_voucher, tool_allocation_item, tool_decrease, tool_decrease_line.
--   * item.discount_tiers, item.spec_codes (JSONB).
--   * stock_issue_line.is_waiting_stock, sale_unit_price, sale_amount (CHANGES_FSD_DB.md).
--   * cash_voucher: INTERNAL_TRANSFER (chuyển tiền nội bộ).
--   * view v_debt_ledger, v_customer_debt; sửa v_receivable_outstanding, v_payable_outstanding.
--   * app_user.role_code trỏ tới role (thay CHECK cố định).
--   NỚI
--   * sales_return.ck_sret_fund, purchase_return.ck_pret_fund: không bắt buộc chọn quỹ.
--
--  CHƯA có trong v10 (còn là danh sách cột phải thêm khi viết Backend): docs/BE_TODO.md.
--  Giữ nguyên v9: nhập khẩu (mua loại 3, 4; ẩn ở giao diện), ghi sổ (is_posted) và bảng general_ledger.
--  Hướng đề xuất sau: đổi general_ledger thành view khi port mocks/generalLedger.ts và đo tốc độ.
-- =====================================================================


-- =====================================================================
-- A. DANH MỤC
-- =====================================================================


CREATE TABLE account (                                -- Hệ thống tài khoản
    account_no      VARCHAR(20) PRIMARY KEY,          -- 131, 1111, 156, 152, 632, 621, 627, 642, 1368, 811...
    account_name    VARCHAR(255) NOT NULL,
    parent_no       VARCHAR(20) REFERENCES account(account_no),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE
);

-- Vai trò phân quyền (thay CHECK cố định của app_user.role_code). permissions:
--   {"quotations":"full","cash":"view",...} mức none | view | full theo từng chức năng (FE: shared/permissions.ts).
CREATE TABLE role (
    role_code       VARCHAR(20) PRIMARY KEY,
    role_name       VARCHAR(100) NOT NULL,
    description     VARCHAR(500),
    permissions     JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(permissions) = 'object'),
    can_view_hr     BOOLEAN NOT NULL DEFAULT FALSE,   -- xem lương, CCCD, ngày sinh (ADMIN, HR)
    can_post        BOOLEAN NOT NULL DEFAULT FALSE,   -- ghi sổ, bỏ ghi sổ (ADMIN, Kế toán)
    is_system       BOOLEAN NOT NULL DEFAULT FALSE,   -- vai trò có sẵn, không xóa được
    is_active       BOOLEAN NOT NULL DEFAULT TRUE
);
INSERT INTO role (role_code, role_name, can_view_hr, can_post, is_system) VALUES
    ('ADMIN',      'Quản trị',  TRUE,  TRUE,  TRUE),
    ('ACCOUNTANT', 'Kế toán',   FALSE, TRUE,  TRUE),
    ('WAREHOUSE',  'Thủ kho',   FALSE, FALSE, TRUE),
    ('SALES',      'Bán hàng',  FALSE, FALSE, TRUE),
    ('PURCHASING', 'Mua hàng',  FALSE, FALSE, TRUE),
    ('HR',         'Nhân sự',   TRUE,  FALSE, TRUE);

-- Danh mục nhỏ dùng chung. Bảng khác chỉ lưu MÃ (code) của danh mục, không FK cứng (như v8);
-- Backend kiểm tra mã tồn tại và chặn xóa khi còn dùng, kiểm tra không có vòng ở parent_code.
--   kind               attrs (JSONB)
--   UNIT               -
--   PAYMENT_TERM       {"creditDays":30,"discountDays":0,"discountRate":0}
--   EXPENSE_ITEM       -
--   CASH_FLOW_RECEIPT / CASH_FLOW_PAYMENT   {"recurring":false}
--   STAT_CODE          -
--   INVOICE_TEMPLATE   -                    (code = mẫu số hóa đơn)
--   PAYMENT_FORM       -                    (hình thức thanh toán in trên hóa đơn)
--   TAX_SPECIAL / TAX_RESOURCE  {"unit":"","rate":0,"provincePrice":0,"ministryPrice":0}
--   PARTNER_GROUP_C / PARTNER_GROUP_V   -   (nhóm KH / nhóm NCC; account_object.group_codes)
--   ITEM_CATEGORY      -                    (nhóm vật tư; item.category_codes)
--   DEPARTMENT         {"level":"","salaryExpenseAccount":""}   (cơ cấu tổ chức)
--   FIXED_ASSET_TYPE   {"originalCostAccount":"","depreciationAccount":""}
--   TOOL_TYPE          -                    (loại CCDC)
--   BANK               {"province":""}
--   CURRENCY           {"operator":"*","cashAccount":"1111","bankAccount":"1121",
--                       "readingVi":{...},"readingEn":{...},"denominations":[{"value":500000,"note":""}]}
CREATE TABLE catalog_entry (
    kind            VARCHAR(30)  NOT NULL CHECK (kind ~ '^[A-Z_]+$'),
    code            VARCHAR(50)  NOT NULL,
    name            VARCHAR(255) NOT NULL,
    parent_code     VARCHAR(50),
    description     VARCHAR(500),
    sort_order      INT NOT NULL DEFAULT 0,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,   -- bỏ tick = Ngừng theo dõi
    attrs           JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(attrs) = 'object'),
    PRIMARY KEY (kind, code),
    FOREIGN KEY (kind, parent_code) REFERENCES catalog_entry(kind, code),
    CHECK (parent_code IS NULL OR parent_code <> code)
);

-- Tỷ giá theo ngày hiệu lực của từng loại tiền (catalog_entry kind CURRENCY). Chứng từ lấy tỷ giá
-- có effective_date gần nhất không sau ngày chứng từ.
CREATE TABLE exchange_rate (
    currency_code   VARCHAR(3) NOT NULL CHECK (currency_code ~ '^[A-Z]{3}$'),
    effective_date  DATE NOT NULL,
    buy_rate        NUMERIC(18,6) NOT NULL CHECK (buy_rate > 0),
    sell_rate       NUMERIC(18,6) NOT NULL CHECK (sell_rate > 0),
    note            VARCHAR(255),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (currency_code, effective_date)
);

-- Cấu hình dạng khóa - giá trị: tài khoản ngầm định theo loại chứng từ, định khoản tự động,
-- tài khoản kết chuyển, tùy chọn báo cáo, ngày bắt đầu dùng phần mềm (key 'opening_date')...
CREATE TABLE app_setting (
    setting_key     VARCHAR(100) PRIMARY KEY,
    setting_value   JSONB NOT NULL,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Đối tượng: khách hàng, nhà cung cấp, nhân viên dùng chung 1 bảng.
-- Một đối tượng có thể vừa là KH vừa là NCC.
CREATE TABLE account_object (
    account_object_id BIGSERIAL PRIMARY KEY,
    object_code     VARCHAR(50)  NOT NULL UNIQUE,
    object_name     VARCHAR(255) NOT NULL,
    is_customer     BOOLEAN NOT NULL DEFAULT FALSE,
    is_vendor       BOOLEAN NOT NULL DEFAULT FALSE,
    is_employee     BOOLEAN NOT NULL DEFAULT FALSE,
    is_organization BOOLEAN NOT NULL DEFAULT TRUE,    -- tổ chức / cá nhân
    tax_code        VARCHAR(20),
    address         VARCHAR(500),
    phone           VARCHAR(50),                      -- Điện thoại
    fax             VARCHAR(50),
    email           VARCHAR(255),
    website         VARCHAR(255),
    contact_name    VARCHAR(255),                     -- Người liên hệ
    contact_title   VARCHAR(100),                     -- Chức danh người liên hệ
    department      VARCHAR(50),     -- cho nhân viên
    default_payment_term VARCHAR(50),
    max_debt_days   INT,
    -- Hồ sơ nhân viên (chỉ điền khi is_employee). Chưa làm lương; phân hệ Hành chính
    -- nhân sự sau này thêm bảng trỏ vào account_object.
    -- CCCD, ngày sinh là dữ liệu cá nhân: chỉ cấp quyền xem cho vai trò cần thiết.
    birth_date      DATE,                             -- Ngày sinh
    id_card_no      VARCHAR(20) UNIQUE,               -- Số CCCD
    id_card_issue_date  DATE,                         -- Ngày cấp
    id_card_issue_place VARCHAR(255),                 -- Nơi cấp
    job_title       VARCHAR(100),                     -- Chức danh
    delivery_addresses JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(delivery_addresses) = 'array'),
        -- Địa điểm giao hàng (tab Khác): [{"address":"...","is_default":true}]
    bank_accounts   JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(bank_accounts) = 'array'),
        -- TK ngân hàng của KH / NCC / NV: [{"account_number":"","bank_name":"","bank_branch":"","province":"","is_default":true}]
    group_codes     VARCHAR(50)[] NOT NULL DEFAULT '{}',  -- Nhóm KH / NCC (mã, danh sách tĩnh), 1 đối tượng nhiều nhóm
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT ck_object_kind CHECK (is_customer OR is_vendor OR is_employee),
    CONSTRAINT ck_employee_fields CHECK (is_employee OR num_nonnulls(birth_date, id_card_no,
        id_card_issue_date, id_card_issue_place, job_title) = 0)
);

CREATE INDEX ix_ao_groups ON account_object USING GIN (group_codes);

-- Người dùng phần mềm (bảng TÀI KHOẢN trong sơ đồ)

CREATE TABLE app_user (
    user_id         BIGSERIAL PRIMARY KEY,
    user_code       VARCHAR(50)  NOT NULL UNIQUE,     -- Mã người dùng
    email           VARCHAR(255) NOT NULL UNIQUE,     -- tên đăng nhập
    password_hash   VARCHAR(255) NOT NULL,            -- chỉ lưu bản băm (bcrypt/argon2), không lưu mật khẩu
    full_name       VARCHAR(255) NOT NULL,            -- Họ tên
    phone           VARCHAR(50),
    job_title       VARCHAR(100),                     -- Chức danh
    employee_id     BIGINT REFERENCES account_object(account_object_id),  -- NV tương ứng (nếu có)
    role_code       VARCHAR(20) NOT NULL DEFAULT 'SALES' REFERENCES role(role_code),  -- Vai trò
    status          SMALLINT NOT NULL DEFAULT 1 CHECK (status IN (0,1,2)),-- 0 Chưa kích hoạt, 1 Đang hoạt động, 2 Ngừng
    last_login_at   TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_app_user_employee ON app_user(employee_id) WHERE employee_id IS NOT NULL;

CREATE TABLE warehouse (                              -- Kho
    warehouse_id    BIGSERIAL PRIMARY KEY,
    warehouse_code  VARCHAR(50)  NOT NULL UNIQUE,
    warehouse_name  VARCHAR(255) NOT NULL,
    address         VARCHAR(500),                     -- Đc kho xuất / Đc kho nhập
    inventory_account VARCHAR(20) REFERENCES account(account_no),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE     -- bỏ tick = Ngừng theo dõi
);


CREATE TABLE item (                                   -- Vật tư hàng hóa
    item_id         BIGSERIAL PRIMARY KEY,
    item_code       VARCHAR(50)  NOT NULL UNIQUE,
    item_name       VARCHAR(255) NOT NULL,
    item_type       SMALLINT NOT NULL DEFAULT 1,      -- 1 Hàng hóa, 2 Thành phẩm, 3 NVL, 4 Dịch vụ...
    main_unit       VARCHAR(50) NOT NULL,
    default_warehouse_id BIGINT REFERENCES warehouse(warehouse_id),
    category_codes  VARCHAR(50)[] NOT NULL DEFAULT '{}',  -- Nhóm VTHH (mã, danh sách tĩnh), 1 vật tư nhiều nhóm
    vat_rate        NUMERIC(5,2),
    import_tax_rate NUMERIC(5,2),                     -- Thuế suất thuế NK (%)
    export_tax_rate NUMERIC(5,2),                     -- Thuế suất thuế XK (%)
    purchase_discount_rate NUMERIC(5,2),              -- Tỷ lệ CK khi mua hàng (%)
    -- Đơn giá bán 1/2/3, giá cố định: xem item_price. Đơn giá mua gần nhất: tính, không lưu.
    inventory_account VARCHAR(20) REFERENCES account(account_no),        -- TK kho
    revenue_account VARCHAR(20) REFERENCES account(account_no),          -- TK doanh thu
    discount_account VARCHAR(20) REFERENCES account(account_no),         -- TK chiết khấu
    sales_allowance_account VARCHAR(20) REFERENCES account(account_no),  -- TK giảm giá
    sales_return_account VARCHAR(20) REFERENCES account(account_no),     -- TK trả lại
    cogs_account    VARCHAR(20) REFERENCES account(account_no),          -- TK giá vốn
    expense_account VARCHAR(20) REFERENCES account(account_no),          -- TK chi phí
    track_lot       BOOLEAN NOT NULL DEFAULT FALSE,   -- quản lý lô / hạn sử dụng
    track_spec      BOOLEAN NOT NULL DEFAULT FALSE,   -- quản lý mã quy cách
    min_stock_quantity  NUMERIC(18,4) CHECK (min_stock_quantity >= 0),  -- Tồn tối thiểu (theo ĐVC)
    expiry_warning_days INT CHECK (expiry_warning_days >= 0),           -- Báo trước khi hết hạn (ngày)
    image_path      VARCHAR(1000),                    -- Hình ảnh (file lưu ngoài DB)
    discount_tiers  JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(discount_tiers) = 'array'),
        -- Chiết khấu theo số lượng: [{"from_quantity":10,"to_quantity":49,"rate":2}]
    spec_codes      JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(spec_codes) = 'array'),
        -- Cấu hình 5 mã quy cách: [{"index":1,"enabled":true,"label":"","allow_duplicate":false}]
    is_active       BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE INDEX ix_item_categories ON item USING GIN (category_codes);

CREATE TABLE item_unit_conversion (                   -- ĐVT phụ
    item_id         BIGINT NOT NULL REFERENCES item(item_id),
    unit            VARCHAR(50) NOT NULL,
    conversion_rate NUMERIC(18,6) NOT NULL CHECK (conversion_rate > 0),
    operator        CHAR(1) NOT NULL DEFAULT '*' CHECK (operator IN ('*','/')),
    PRIMARY KEY (item_id, unit)
);

-- Bảng giá vật tư: thay cho các cột đơn giá trên item.
--   SALE_1/2/3   Đơn giá bán 1/2/3
--   SALE_FIXED   Giá bán cố định
--   PURCHASE_FIXED Đơn giá mua cố định
-- unit NULL = theo ĐVT chính; có giá trị = giá riêng cho ĐVT phụ.
CREATE TABLE item_price (
    item_price_id   BIGSERIAL PRIMARY KEY,
    item_id         BIGINT NOT NULL REFERENCES item(item_id) ON DELETE CASCADE,
    price_kind      VARCHAR(20) NOT NULL CHECK (price_kind IN
                    ('SALE_1','SALE_2','SALE_3','SALE_FIXED','PURCHASE_FIXED')),
    unit            VARCHAR(50),
    currency_code   VARCHAR(3) NOT NULL DEFAULT 'VND' CHECK (currency_code ~ '^[A-Z]{3}$'),
    price           NUMERIC(18,4) NOT NULL CHECK (price >= 0)
);
CREATE UNIQUE INDEX uq_item_price ON item_price(item_id, price_kind, COALESCE(unit, ''), currency_code);


-- ---------- Báo giá, đơn đặt hàng (v6) ----------
-- Trạng thái báo giá / đơn hàng đặt tạm, xác nhận lại khi có ảnh MISA.
-- Số lượng đã giao / đã nhận, giá trị đã xuất HĐ: tính từ chứng từ liên kết, không lưu.
CREATE TABLE quotation (                              -- Báo giá
    quotation_id    BIGSERIAL PRIMARY KEY,
    quotation_no    VARCHAR(50) NOT NULL UNIQUE,
    quotation_date  DATE NOT NULL,
    valid_until     DATE,                             -- Hiệu lực đến
    account_object_id BIGINT NOT NULL REFERENCES account_object(account_object_id),  -- Khách hàng
    customer_name   VARCHAR(255),
    address         VARCHAR(500),
    tax_code        VARCHAR(20),
    contact_name    VARCHAR(255),
    employee_id     BIGINT REFERENCES account_object(account_object_id),    -- NV bán hàng
    description     VARCHAR(500),
    currency_code   VARCHAR(3) NOT NULL DEFAULT 'VND' CHECK (currency_code ~ '^[A-Z]{3}$'),
    exchange_rate   NUMERIC(18,6) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),
    total_amount_oc     NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_amount        NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_discount_oc   NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_discount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_vat_oc        NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_vat           NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_payment_oc    NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_payment       NUMERIC(18,2) NOT NULL DEFAULT 0,
    created_by      BIGINT REFERENCES app_user(user_id),     -- Người lập
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    modified_by     BIGINT REFERENCES app_user(user_id),     -- Người sửa
    modified_at     TIMESTAMPTZ,
    CONSTRAINT ck_quote_valid CHECK (valid_until IS NULL OR valid_until >= quotation_date)
);

CREATE TABLE quotation_line (
    line_id         BIGSERIAL PRIMARY KEY,
    quotation_id    BIGINT NOT NULL REFERENCES quotation(quotation_id) ON DELETE CASCADE,
    sort_order      INT NOT NULL,
    item_id         BIGINT NOT NULL REFERENCES item(item_id),
    item_name       VARCHAR(500) NOT NULL,
    unit            VARCHAR(50) NOT NULL,
    quantity        NUMERIC(18,4) NOT NULL CHECK (quantity > 0),
    unit_price_oc   NUMERIC(18,4) NOT NULL DEFAULT 0,
    amount_oc       NUMERIC(18,2) NOT NULL DEFAULT 0,
    amount          NUMERIC(18,2) NOT NULL DEFAULT 0,
    discount_rate   NUMERIC(7,4)  NOT NULL DEFAULT 0 CHECK (discount_rate BETWEEN 0 AND 100),
    discount_amount_oc NUMERIC(18,2) NOT NULL DEFAULT 0,
    discount_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
    vat_rate        NUMERIC(5,2),
    vat_amount_oc   NUMERIC(18,2) NOT NULL DEFAULT 0,
    vat_amount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    note            VARCHAR(500),
    CONSTRAINT uq_ql_order UNIQUE (quotation_id, sort_order)
);
CREATE INDEX ix_ql_quotation ON quotation_line(quotation_id);

CREATE TABLE sales_order (                            -- Đơn đặt hàng
    sales_order_id  BIGSERIAL PRIMARY KEY,
    order_no        VARCHAR(50) NOT NULL UNIQUE,
    order_date      DATE NOT NULL,
    quotation_id    BIGINT REFERENCES quotation(quotation_id),             -- Lập từ báo giá
    account_object_id BIGINT REFERENCES account_object(account_object_id),
    customer_name   VARCHAR(255),
    address         VARCHAR(500),
    tax_code        VARCHAR(20),
    contact_name    VARCHAR(255),
    employee_id     BIGINT REFERENCES account_object(account_object_id),    -- NV bán hàng
    delivery_date   DATE,                             -- Ngày giao hàng
    delivery_address VARCHAR(500),
    payment_term    VARCHAR(50),
    description     VARCHAR(500),
    status          SMALLINT NOT NULL DEFAULT 0,      -- tạm: 0 Chưa thực hiện, 1 Đang thực hiện, 2 Hoàn thành, 3 Đã hủy
    currency_code   VARCHAR(3) NOT NULL DEFAULT 'VND' CHECK (currency_code ~ '^[A-Z]{3}$'),
    exchange_rate   NUMERIC(18,6) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),
    total_amount_oc     NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_amount        NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_discount_oc   NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_discount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_vat_oc        NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_vat           NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_payment_oc    NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_payment       NUMERIC(18,2) NOT NULL DEFAULT 0,
    created_by      BIGINT REFERENCES app_user(user_id),     -- Người lập
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    modified_by     BIGINT REFERENCES app_user(user_id),     -- Người sửa
    modified_at     TIMESTAMPTZ
);

CREATE TABLE sales_order_line (
    line_id         BIGSERIAL PRIMARY KEY,
    sales_order_id  BIGINT NOT NULL REFERENCES sales_order(sales_order_id) ON DELETE CASCADE,
    sort_order      INT NOT NULL,
    quotation_line_id BIGINT REFERENCES quotation_line(line_id),          -- dòng báo giá gốc
    warehouse_id    BIGINT REFERENCES warehouse(warehouse_id),
    item_id         BIGINT NOT NULL REFERENCES item(item_id),
    item_name       VARCHAR(500) NOT NULL,
    unit            VARCHAR(50) NOT NULL,
    quantity        NUMERIC(18,4) NOT NULL CHECK (quantity > 0),
    unit_price_oc   NUMERIC(18,4) NOT NULL DEFAULT 0,
    amount_oc       NUMERIC(18,2) NOT NULL DEFAULT 0,
    amount          NUMERIC(18,2) NOT NULL DEFAULT 0,
    discount_rate   NUMERIC(7,4)  NOT NULL DEFAULT 0 CHECK (discount_rate BETWEEN 0 AND 100),
    discount_amount_oc NUMERIC(18,2) NOT NULL DEFAULT 0,
    discount_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
    vat_rate        NUMERIC(5,2),
    vat_amount_oc   NUMERIC(18,2) NOT NULL DEFAULT 0,
    vat_amount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    delivery_date   DATE,                             -- ngày giao riêng của dòng (nếu có)
    note            VARCHAR(500),
    CONSTRAINT uq_sol_order UNIQUE (sales_order_id, sort_order)
);
CREATE INDEX ix_sol_order ON sales_order_line(sales_order_id);

CREATE TABLE purchase_order (                         -- Đơn mua hàng
    purchase_order_id BIGSERIAL PRIMARY KEY,
    order_no        VARCHAR(50) NOT NULL UNIQUE,
    order_date      DATE NOT NULL,
    account_object_id BIGINT REFERENCES account_object(account_object_id),  -- Nhà cung cấp
    vendor_name     VARCHAR(255),
    address         VARCHAR(500),
    tax_code        VARCHAR(20),
    employee_id     BIGINT REFERENCES account_object(account_object_id),    -- NV mua hàng
    expected_date   DATE,                             -- Ngày dự kiến nhận hàng
    payment_term    VARCHAR(50),
    description     VARCHAR(500),
    status          SMALLINT NOT NULL DEFAULT 0,      -- tạm: 0 Chưa thực hiện, 1 Đang thực hiện, 2 Hoàn thành, 3 Đã hủy
    currency_code   VARCHAR(3) NOT NULL DEFAULT 'VND' CHECK (currency_code ~ '^[A-Z]{3}$'),
    exchange_rate   NUMERIC(18,6) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),
    total_amount_oc     NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_amount        NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_discount_oc   NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_discount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_vat_oc        NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_vat           NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_payment_oc    NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_payment       NUMERIC(18,2) NOT NULL DEFAULT 0,
    created_by      BIGINT REFERENCES app_user(user_id),     -- Người lập
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    modified_by     BIGINT REFERENCES app_user(user_id),     -- Người sửa
    modified_at     TIMESTAMPTZ
);

CREATE TABLE purchase_order_line (
    line_id         BIGSERIAL PRIMARY KEY,
    purchase_order_id BIGINT NOT NULL REFERENCES purchase_order(purchase_order_id) ON DELETE CASCADE,
    sort_order      INT NOT NULL,
    warehouse_id    BIGINT REFERENCES warehouse(warehouse_id),
    item_id         BIGINT NOT NULL REFERENCES item(item_id),
    item_name       VARCHAR(500) NOT NULL,
    unit            VARCHAR(50) NOT NULL,
    quantity        NUMERIC(18,4) NOT NULL CHECK (quantity > 0),
    unit_price_oc   NUMERIC(18,4) NOT NULL DEFAULT 0,
    amount_oc       NUMERIC(18,2) NOT NULL DEFAULT 0,
    amount          NUMERIC(18,2) NOT NULL DEFAULT 0,
    discount_rate   NUMERIC(7,4)  NOT NULL DEFAULT 0 CHECK (discount_rate BETWEEN 0 AND 100),
    discount_amount_oc NUMERIC(18,2) NOT NULL DEFAULT 0,
    discount_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
    vat_rate        NUMERIC(5,2),
    vat_amount_oc   NUMERIC(18,2) NOT NULL DEFAULT 0,
    vat_amount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    expected_date   DATE,
    note            VARCHAR(500),
    CONSTRAINT uq_pol_order UNIQUE (purchase_order_id, sort_order)
);
CREATE INDEX ix_pol_order ON purchase_order_line(purchase_order_id);




-- =====================================================================
-- B. QUỸ / TÀI KHOẢN NGÂN HÀNG CỦA CỬA HÀNG (v9)
-- =====================================================================
-- CASH: quỹ tiền mặt (TK 1111), thường 1 quỹ / loại tiền.
-- BANK: tài khoản tiền gửi (TK 1121), cột "TK ngân hàng" trên chứng từ.
-- Tồn quỹ / số dư: view v_fund_balance (tính từ general_ledger).
CREATE TABLE fund_account (
    fund_id         BIGSERIAL PRIMARY KEY,
    fund_type       VARCHAR(10) NOT NULL CHECK (fund_type IN ('CASH','BANK')),
    fund_code       VARCHAR(50)  NOT NULL UNIQUE,
    fund_name       VARCHAR(255) NOT NULL,            -- Quỹ tiền mặt / Vietcombank - CN Hà Nội...
    account_no      VARCHAR(20) NOT NULL REFERENCES account(account_no),  -- 1111 | 1121
    currency_code   VARCHAR(3) NOT NULL DEFAULT 'VND' CHECK (currency_code ~ '^[A-Z]{3}$'),
    bank_account_number VARCHAR(50),                  -- Số TK
    bank_name       VARCHAR(255),                     -- Ngân hàng
    bank_branch     VARCHAR(255),                     -- Chi nhánh NH
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT ck_fund_bank CHECK (
        (fund_type = 'BANK' AND bank_account_number IS NOT NULL)
     OR (fund_type = 'CASH' AND bank_account_number IS NULL AND bank_name IS NULL AND bank_branch IS NULL))
);
CREATE UNIQUE INDEX uq_fund_bank_no ON fund_account(bank_account_number) WHERE bank_account_number IS NOT NULL;


-- =====================================================================
-- C. HÓA ĐƠN  (v10: một bảng cho cả đầu ra và đầu vào; cột direction)
--    S = đầu ra, do mình phát hành: HĐ bán hàng và HĐ xuất trả lại hàng cho NCC (CT trả lại hàng mua).
--    P = đầu vào: tab "Hóa đơn" của CT mua hàng / nút "Nhận HĐ", và HĐ trả lại hàng do khách xuất.
--    1 hóa đơn đầu vào có thể được nhận cho nhiều CT mua hàng (nhận HĐ sau, gộp HĐ).
--    Backend kiểm tra direction đúng với nơi trỏ tới (FK không kiểm).
-- =====================================================================

CREATE TABLE invoice (
    invoice_id      BIGSERIAL PRIMARY KEY,
    direction       CHAR(1) NOT NULL CHECK (direction IN ('S','P')),
    invoice_form    VARCHAR(20),                      -- Mẫu số (catalog_entry INVOICE_TEMPLATE)
    invoice_series  VARCHAR(20),                      -- Ký hiệu
    invoice_no      VARCHAR(20),
    invoice_date    DATE,
    account_object_id BIGINT REFERENCES account_object(account_object_id),  -- Người mua (S) / Nhà cung cấp (P)
    party_name      VARCHAR(255),
    tax_code        VARCHAR(20),
    address         VARCHAR(500),
    payment_method_text VARCHAR(50),                  -- Hình thức TT: TM, CK, TM/CK (S)
    bank_account_no VARCHAR(100),                     -- TK ngân hàng của bên mua (S)
    reference_note  VARCHAR(500),                     -- Tham chiếu (P)
    status          SMALLINT NOT NULL DEFAULT 0,      -- Chỉ S: 0 Nháp, 1 Đã phát hành, 2 Hủy, 3 Thay thế/điều chỉnh
    total_amount    NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_discount  NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_vat       NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_payment   NUMERIC(18,2) NOT NULL DEFAULT 0,
    created_by      BIGINT REFERENCES app_user(user_id),     -- Người lập
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    modified_by     BIGINT REFERENCES app_user(user_id),     -- Người sửa
    modified_at     TIMESTAMPTZ,
    CONSTRAINT ck_invoice_in CHECK (direction = 'S' OR (invoice_no IS NOT NULL AND invoice_date IS NOT NULL)),
    CONSTRAINT ck_invoice_in_status CHECK (direction = 'S' OR status = 0)
);
CREATE UNIQUE INDEX uq_invoice_out ON invoice(invoice_form, invoice_series, invoice_no) WHERE direction = 'S';
CREATE UNIQUE INDEX uq_invoice_in  ON invoice(tax_code, invoice_series, invoice_no) WHERE direction = 'P';  -- chặn nhập trùng HĐ


-- =====================================================================
-- D. CHỨNG TỪ BÁN HÀNG
-- =====================================================================

CREATE TABLE sales_voucher (
    sales_voucher_id BIGSERIAL PRIMARY KEY,
    business_type   SMALLINT NOT NULL DEFAULT 1 CHECK (business_type IN (1,2,3,4)),
        -- 1 Trong nước, 2 Xuất khẩu, 3 Đại lý bán đúng giá, 4 Ủy thác xuất khẩu
    payment_status  VARCHAR(10) NOT NULL CHECK (payment_status IN ('UNPAID','PAID')),
    payment_method  VARCHAR(10) CHECK (payment_method IN ('CASH','BANK')),
    fund_id         BIGINT REFERENCES fund_account(fund_id),  -- Quỹ / TK ngân hàng nhận tiền (Thu tiền ngay)

    is_issue_stock  BOOLEAN NOT NULL DEFAULT TRUE,    -- Kiêm phiếu xuất kho -> sinh stock_issue
    is_with_invoice BOOLEAN NOT NULL DEFAULT FALSE,
    is_invoiced     BOOLEAN NOT NULL DEFAULT FALSE,
    invoice_id      BIGINT REFERENCES invoice(invoice_id),

    account_object_id BIGINT REFERENCES account_object(account_object_id),  -- Khách hàng
    customer_name   VARCHAR(255),
    tax_code        VARCHAR(20),
    contact_name    VARCHAR(255),
    address         VARCHAR(500),
    employee_id     BIGINT REFERENCES account_object(account_object_id),    -- NV bán hàng

    payment_term    VARCHAR(50),
    due_days        INT CHECK (due_days >= 0),
    due_date        DATE,

    currency_code   VARCHAR(3) NOT NULL DEFAULT 'VND' CHECK (currency_code ~ '^[A-Z]{3}$'),
    exchange_rate   NUMERIC(18,6) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),

    total_amount_oc     NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_amount        NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_discount_oc   NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_discount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_vat_oc        NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_vat           NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_payment_oc    NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_payment       NUMERIC(18,2) NOT NULL DEFAULT 0,


    -- Chứng từ tiền / công nợ (trước v7 là bảng sales_voucher_doc). NULL cả cụm khi không sinh.
    doc_type        VARCHAR(25)
                    CHECK (doc_type IN ('DEBIT','CASH_RECEIPT','BANK_RECEIPT')),
    doc_no          VARCHAR(50),                      -- Số chứng từ
    posting_date    DATE,                             -- Ngày hạch toán
    doc_date        DATE,                             -- Ngày chứng từ
    person_name     VARCHAR(255),                     -- Người nộp
    person_address  VARCHAR(500),                     -- Địa chỉ trên chứng từ tiền
    description     VARCHAR(500),                     -- Diễn giải / Lý do nộp
    attachment_count INT,                             -- Kèm theo ... chứng từ gốc
    reference_note  VARCHAR(500),                     -- Tham chiếu

    is_posted       BOOLEAN NOT NULL DEFAULT FALSE,
    posted_at       TIMESTAMPTZ,
    created_by      BIGINT REFERENCES app_user(user_id),     -- Người lập
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    modified_by     BIGINT REFERENCES app_user(user_id),     -- Người sửa
    modified_at     TIMESTAMPTZ,
    row_version     INT NOT NULL DEFAULT 1,

    CONSTRAINT ck_sv_doc_all  CHECK (num_nonnulls(doc_type, doc_no, posting_date, doc_date) IN (0, 4)),
    CONSTRAINT ck_sv_doc_date CHECK (posting_date >= doc_date),
    CONSTRAINT ck_sv_doc_no   UNIQUE (doc_type, doc_no),
    CONSTRAINT ck_payment_method CHECK (
        (payment_status = 'UNPAID' AND payment_method IS NULL)
     OR (payment_status = 'PAID'   AND payment_method IS NOT NULL)),
    CONSTRAINT ck_sv_fund CHECK ((payment_method IS NULL) = (fund_id IS NULL)),
    CONSTRAINT ck_due_info CHECK (
        payment_status = 'UNPAID' OR (payment_term IS NULL AND due_days IS NULL AND due_date IS NULL))
);
CREATE INDEX ix_sv_object   ON sales_voucher(account_object_id);
CREATE INDEX ix_sv_employee ON sales_voucher(employee_id);
CREATE INDEX ix_sv_due      ON sales_voucher(due_date) WHERE payment_status = 'UNPAID';

CREATE TABLE sales_voucher_line (
    line_id         BIGSERIAL PRIMARY KEY,
    sales_voucher_id BIGINT NOT NULL REFERENCES sales_voucher(sales_voucher_id) ON DELETE CASCADE,
    sort_order      INT NOT NULL,
    -- Tab 1. Hàng tiền
    item_id         BIGINT NOT NULL REFERENCES item(item_id),
    item_name       VARCHAR(500) NOT NULL,
    spec_code       VARCHAR(100),
    warehouse_id    BIGINT REFERENCES warehouse(warehouse_id),
    is_promotion    BOOLEAN NOT NULL DEFAULT FALSE,
    unit            VARCHAR(50) NOT NULL,
    quantity        NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    unit_price_after_tax_oc NUMERIC(18,4) NOT NULL DEFAULT 0,
    unit_price_oc   NUMERIC(18,4) NOT NULL DEFAULT 0,
    amount_oc       NUMERIC(18,2) NOT NULL DEFAULT 0,
    amount          NUMERIC(18,2) NOT NULL DEFAULT 0,
    discount_rate   NUMERIC(7,4)  NOT NULL DEFAULT 0 CHECK (discount_rate BETWEEN 0 AND 100),
    discount_amount_oc NUMERIC(18,2) NOT NULL DEFAULT 0,
    discount_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
    debit_account   VARCHAR(20) REFERENCES account(account_no),
    revenue_account VARCHAR(20) REFERENCES account(account_no),
    discount_account VARCHAR(20) REFERENCES account(account_no),
    -- Tab 2. Thuế
    vat_description VARCHAR(500),
    vat_rate        NUMERIC(5,2),
    vat_amount_oc   NUMERIC(18,2) NOT NULL DEFAULT 0,
    vat_amount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    vat_account     VARCHAR(20) REFERENCES account(account_no),
    vat_offset_doc_no VARCHAR(50),
    -- Tab 3. Giá vốn -> xem stock_issue_line (nối qua sales_voucher_line_id)
    -- Tab 4. Thống kê
    department      VARCHAR(50),
    project         VARCHAR(50),
    sales_order_id  BIGINT REFERENCES sales_order(sales_order_id),
    sales_order_line_id BIGINT REFERENCES sales_order_line(line_id),     -- dòng ĐĐH gốc (v6)
    sales_contract_no VARCHAR(50),
    cost_object     VARCHAR(50),
    stat_code       VARCHAR(50),
    -- Tab 5. Khác
    note            VARCHAR(500),
    CONSTRAINT uq_svl_order UNIQUE (sales_voucher_id, sort_order)
);
CREATE INDEX ix_svl_voucher ON sales_voucher_line(sales_voucher_id);
CREATE INDEX ix_svl_item    ON sales_voucher_line(item_id, warehouse_id);
CREATE INDEX ix_svl_sol     ON sales_voucher_line(sales_order_line_id) WHERE sales_order_line_id IS NOT NULL;



-- =====================================================================
-- E. PHIẾU XUẤT KHO  (header chung)
--    1 Bán hàng | 2 Sản xuất | 3 Chuyển kho nội bộ (v10: một bước, sinh kèm phiếu nhập loại 4)
--    4 Khác (xuất sử dụng, góp vốn, biếu tặng...)
--    5 Trả lại hàng mua – sinh từ CT trả lại hàng mua (tick "Trả lại hàng trong kho")
-- =====================================================================

CREATE TABLE stock_issue (
    stock_issue_id  BIGSERIAL PRIMARY KEY,
    issue_type      SMALLINT NOT NULL CHECK (issue_type IN (1,2,3,4,5)),

    -- Chứng từ
    doc_no          VARCHAR(50) NOT NULL UNIQUE,      -- Số chứng từ XK065064
    posting_date    DATE NOT NULL,                    -- Ngày hạch toán
    doc_date        DATE NOT NULL,                    -- Ngày chứng từ

    -- Thông tin chung
    account_object_id BIGINT REFERENCES account_object(account_object_id),
        -- loại 1: Khách hàng | loại 2: Người nhận (NV) | loại 4: Đối tượng | loại 3: NULL
    object_name     VARCHAR(255),                     -- tên hiển thị cạnh mã (snapshot)
    receiver_name   VARCHAR(255),                     -- Người nhận (ô text)
    address         VARCHAR(500),                     -- Địa chỉ
    department_text VARCHAR(255),                     -- Bộ phận (loại 2)
    description     VARCHAR(500),                     -- Lý do xuất
    employee_id     BIGINT REFERENCES account_object(account_object_id),  -- NV bán hàng (loại 1)
    attachment_count INT,                             -- Kèm theo ... chứng từ gốc
    reference_note  VARCHAR(500),                     -- Tham chiếu
    delivery_address VARCHAR(500),                    -- tab Khác: Địa điểm giao hàng (loại 1)

    -- Liên kết chứng từ nguồn
    sales_voucher_id BIGINT REFERENCES sales_voucher(sales_voucher_id) ON DELETE CASCADE,
        -- loại 1: "Nhập CT bán hàng", hoặc do CT bán hàng "Kiêm phiếu xuất kho" sinh ra
    production_order_no VARCHAR(50),
        -- loại 2: "Nhập lệnh sản xuất"
    purchase_return_id BIGINT,
        -- loại 5: CT trả lại hàng mua (FK thêm ở mục L vì bảng tạo sau)

    -- Riêng loại 3: CHUYỂN KHO NỘI BỘ. Kho xuất ở stock_issue_line.warehouse_id; kho nhận ở dòng
    -- phiếu nhập loại 4 sinh kèm (stock_receipt_line.warehouse_id, transfer_issue_line_id).
    transporter_id  BIGINT REFERENCES account_object(account_object_id),  -- Người vận chuyển
    transporter_name VARCHAR(255),

    total_quantity  NUMERIC(18,4) NOT NULL DEFAULT 0, -- cache
    total_amount    NUMERIC(18,2) NOT NULL DEFAULT 0, -- tổng giá vốn xuất

    is_posted       BOOLEAN NOT NULL DEFAULT FALSE,
    posted_at       TIMESTAMPTZ,
    created_by      BIGINT REFERENCES app_user(user_id),     -- Người lập
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    modified_by     BIGINT REFERENCES app_user(user_id),     -- Người sửa
    modified_at     TIMESTAMPTZ,
    row_version     INT NOT NULL DEFAULT 1,

    CONSTRAINT ck_si_date      CHECK (posting_date >= doc_date),
    CONSTRAINT ck_si_sales     CHECK (issue_type = 1 OR (sales_voucher_id IS NULL AND employee_id IS NULL AND delivery_address IS NULL)),
    CONSTRAINT ck_si_prod      CHECK (issue_type = 2 OR (production_order_no IS NULL AND department_text IS NULL)),
    CONSTRAINT ck_si_transfer  CHECK (issue_type <> 3 OR account_object_id IS NULL),
    CONSTRAINT ck_si_transfer_only CHECK (issue_type = 3 OR num_nonnulls(transporter_id, transporter_name) = 0),
    CONSTRAINT ck_si_preturn   CHECK (issue_type = 5 OR purchase_return_id IS NULL)
);
CREATE INDEX ix_si_type_date ON stock_issue(issue_type, posting_date);
CREATE INDEX ix_si_object    ON stock_issue(account_object_id);
CREATE INDEX ix_si_sales     ON stock_issue(sales_voucher_id) WHERE sales_voucher_id IS NOT NULL;
CREATE INDEX ix_si_prod      ON stock_issue(production_order_no) WHERE production_order_no IS NOT NULL;



-- =====================================================================
-- F. DÒNG PHIẾU XUẤT  (gộp tab Hàng tiền + Thống kê; Khác là header)
-- =====================================================================

CREATE TABLE stock_issue_line (
    line_id         BIGSERIAL PRIMARY KEY,
    stock_issue_id  BIGINT NOT NULL REFERENCES stock_issue(stock_issue_id) ON DELETE CASCADE,
    sort_order      INT NOT NULL,
    purchase_return_line_id BIGINT,                   -- loại 5 (FK thêm ở mục L)
    sales_voucher_line_id BIGINT REFERENCES sales_voucher_line(line_id) ON DELETE CASCADE,
        -- dòng bán hàng tương ứng (loại 1) -> đây chính là tab "Giá vốn" của CT bán hàng

    -- ---------- Tab 1. Hàng tiền ----------
    item_id         BIGINT NOT NULL REFERENCES item(item_id),       -- Mã hàng
    item_name       VARCHAR(500) NOT NULL,                          -- Tên hàng
    warehouse_id    BIGINT NOT NULL REFERENCES warehouse(warehouse_id), -- Kho
    debit_account   VARCHAR(20) NOT NULL REFERENCES account(account_no),
        -- TK Nợ: 632 (bán), 621/627 (SX), 1368/136 (chi nhánh), 642/641/811/222... (khác)
    credit_account  VARCHAR(20) NOT NULL REFERENCES account(account_no),
        -- TK Có: 156, 155, 152, 153
    spec_code       VARCHAR(100),                                   -- Mã quy cách
    unit            VARCHAR(50) NOT NULL,       -- ĐVT
    quantity        NUMERIC(18,4) NOT NULL CHECK (quantity > 0),    -- Số lượng
    unit_cost       NUMERIC(18,4) NOT NULL DEFAULT 0,               -- Đơn giá (vốn)
    cost_amount     NUMERIC(18,2) NOT NULL DEFAULT 0,               -- Thành tiền (vốn)

    -- quy đổi về ĐVC để ghi sổ kho
    main_unit       VARCHAR(50) NOT NULL,
    conversion_rate NUMERIC(18,6) NOT NULL DEFAULT 1 CHECK (conversion_rate > 0),
    conversion_operator CHAR(1) NOT NULL DEFAULT '*' CHECK (conversion_operator IN ('*','/')),
    main_quantity   NUMERIC(18,4) NOT NULL DEFAULT 0,
    main_unit_cost  NUMERIC(18,4) NOT NULL DEFAULT 0,

    -- chỉ loại 1 (bán hàng): phiếu xuất mang giá bán (chưa thuế, sửa tay được)
    is_waiting_stock BOOLEAN NOT NULL DEFAULT FALSE,                -- tích "Chờ hàng về" (giá vốn 0 tới khi phân bổ lô)
    sale_unit_price NUMERIC(18,4),                                  -- Đơn giá bán
    sale_amount     NUMERIC(18,2),                                  -- Thành tiền (giá bán)

    lot_no          VARCHAR(100),                                   -- Số lô
    expiry_date     DATE,                                           -- Hạn sử dụng
    -- Phiếu nhập / lô bị trừ: xem stock_issue_allocation (mục O)

    -- ---------- Tab 2. Thống kê ----------
    expense_item    VARCHAR(50), -- Khoản mục CP
    department      VARCHAR(50),     -- Đơn vị
    cost_object     VARCHAR(50),   -- Đối tượng THCP (loại 2)
    project         VARCHAR(50),           -- Công trình
    production_order_no VARCHAR(50), -- Lệnh SX (loại 2)
    sales_order_id  BIGINT REFERENCES sales_order(sales_order_id),   -- Đơn đặt hàng
    sales_contract_no VARCHAR(50), -- Hợp đồng bán
    loan_agreement_no VARCHAR(50), -- Số khế ước
    stat_code       VARCHAR(50),       -- Mã thống kê

    note            VARCHAR(500),

    CONSTRAINT uq_sil_order UNIQUE (stock_issue_id, sort_order)
);
CREATE INDEX ix_sil_issue     ON stock_issue_line(stock_issue_id);
CREATE INDEX ix_sil_item_wh   ON stock_issue_line(item_id, warehouse_id);
CREATE INDEX ix_sil_lot       ON stock_issue_line(item_id, lot_no) WHERE lot_no IS NOT NULL;
CREATE UNIQUE INDEX uq_sil_sales_line ON stock_issue_line(sales_voucher_line_id)
    WHERE sales_voucher_line_id IS NOT NULL;           -- 1 dòng bán = tối đa 1 dòng xuất


-- (G. Hóa đơn đầu vào: v10 dùng bảng invoice ở mục C, direction = 'P'.)


-- =====================================================================
-- H. CHỨNG TỪ MUA HÀNG – HEADER
--    Loại 1: Mua hàng trong nước nhập kho       -> sinh stock_receipt (Phiếu nhập NK020884)
--    Loại 2: Mua hàng trong nước không qua kho  -> không có phiếu nhập
--    Loại 3: Mua hàng nhập khẩu nhập kho        -> sinh stock_receipt
--    Loại 4: Mua hàng nhập khẩu không qua kho   -> không có phiếu nhập
--    Loại 3, 4 có thêm: thuế NK, thuế TTĐB, thuế GTGT hàng NK, tờ khai hải quan,
--    tab "Phí trước hải quan" (tính vào giá tính thuế).
-- =====================================================================

CREATE TABLE purchase_voucher (
    purchase_voucher_id BIGSERIAL PRIMARY KEY,
    business_type   SMALLINT NOT NULL DEFAULT 1 CHECK (business_type IN (1,2,3,4)),
    is_import       BOOLEAN GENERATED ALWAYS AS (business_type IN (3,4)) STORED,
    is_stock_in     BOOLEAN GENERATED ALWAYS AS (business_type IN (1,3)) STORED,

    -- Hải quan (chỉ loại 3, 4)
    customs_declaration_no   VARCHAR(50),             -- Số tờ khai hải quan
    customs_declaration_date DATE,                    -- Ngày tờ khai
    customs_exchange_rate    NUMERIC(18,6),           -- Tỷ giá tính thuế (theo tờ khai, có thể khác tỷ giá CT)

    -- Thanh toán
    payment_status  VARCHAR(10) NOT NULL CHECK (payment_status IN ('UNPAID','PAID')),
        -- Chưa thanh toán / Thanh toán ngay
    payment_method  VARCHAR(20) CHECK (payment_method IN
                    ('CASH','TRANSFER','CHEQUE_TRANSFER','CHEQUE_CASH')),
        -- Tiền mặt / Ủy nhiệm chi / Séc chuyển khoản / Séc tiền mặt
    fund_id         BIGINT REFERENCES fund_account(fund_id),  -- Quỹ / TK ngân hàng chi tiền (Thanh toán ngay)

    -- Hóa đơn
    invoice_receipt_type SMALLINT NOT NULL DEFAULT 1 CHECK (invoice_receipt_type IN (1,2,3)),
        -- 1 Nhận kèm hóa đơn, 2 Không kèm hóa đơn (nhận sau), 3 Không có hóa đơn
    purchase_invoice_id BIGINT REFERENCES invoice(invoice_id),

    is_purchase_cost BOOLEAN NOT NULL DEFAULT FALSE,
        -- TRUE: CT này (vận chuyển, bốc xếp...) là chi phí mua hàng, được chọn ở tab "Chi phí" của CT khác

    -- Thông tin chung
    account_object_id BIGINT REFERENCES account_object(account_object_id),  -- Nhà cung cấp
    vendor_name     VARCHAR(255),
    tax_code        VARCHAR(20),
    address         VARCHAR(500),
    employee_id     BIGINT REFERENCES account_object(account_object_id),    -- NV mua hàng

    -- Công nợ (chỉ khi UNPAID)
    payment_term    VARCHAR(50),        -- Điều khoản TT
    due_days        INT CHECK (due_days >= 0),                              -- Số ngày được nợ
    due_date        DATE,                                                   -- Hạn thanh toán

    currency_code   VARCHAR(3) NOT NULL DEFAULT 'VND' CHECK (currency_code ~ '^[A-Z]{3}$'),
    exchange_rate   NUMERIC(18,6) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),

    -- Tổng (footer)
    total_amount_oc     NUMERIC(18,2) NOT NULL DEFAULT 0,  -- Tổng tiền hàng
    total_amount        NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_discount_oc   NUMERIC(18,2) NOT NULL DEFAULT 0,  -- Tiền chiết khấu
    total_discount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_vat_oc        NUMERIC(18,2) NOT NULL DEFAULT 0,  -- Tiền thuế GTGT
    total_vat           NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_payment_oc    NUMERIC(18,2) NOT NULL DEFAULT 0,  -- Tổng tiền thanh toán
    total_payment       NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_import_tax    NUMERIC(18,2) NOT NULL DEFAULT 0,  -- Thuế NK            (loại 3, 4)
    total_special_tax   NUMERIC(18,2) NOT NULL DEFAULT 0,  -- Thuế TTĐB          (loại 3, 4)
    total_pre_customs_cost NUMERIC(18,2) NOT NULL DEFAULT 0, -- Phí trước hải quan (loại 3, 4)
    total_purchase_cost NUMERIC(18,2) NOT NULL DEFAULT 0,  -- Chi phí mua hàng / Phí hàng về kho (loại 3)
    total_value         NUMERIC(18,2) NOT NULL DEFAULT 0,  -- Giá trị nhập kho (loại 1, 3) / Tổng giá trị (loại 2, 4)

    -- Chứng từ tiền / công nợ (trước v7 là bảng purchase_voucher_doc). NULL cả cụm khi không sinh:
    --   PURCHASE_DEBIT : Chứng từ ghi nợ (loại 2, chưa thanh toán)   NK00002
    --   CASH_PAYMENT   : Phiếu chi (thanh toán ngay – tiền mặt)       PC03873
    --   BANK_PAYMENT   : Ủy nhiệm chi / Séc (thanh toán ngay – NH)
    --   Loại 1 chưa thanh toán: không có, Phiếu nhập đóng vai trò chứng từ ghi nợ.
    doc_type        VARCHAR(25)
                    CHECK (doc_type IN ('PURCHASE_DEBIT','CASH_PAYMENT','BANK_PAYMENT')),
    doc_no          VARCHAR(50),                      -- Số chứng từ
    posting_date    DATE,                             -- Ngày hạch toán
    doc_date        DATE,                             -- Ngày chứng từ
    person_name     VARCHAR(255),                     -- Người nhận (phiếu chi)
    person_address  VARCHAR(500),                     -- Địa chỉ trên chứng từ tiền
    description     VARCHAR(500),                     -- Diễn giải / Lý do chi
    attachment_count INT,                             -- Kèm theo ... chứng từ gốc
    reference_note  VARCHAR(500),                     -- Tham chiếu
    vendor_bank_account VARCHAR(100),                 -- TK nhận của NCC (ủy nhiệm chi)

    is_posted       BOOLEAN NOT NULL DEFAULT FALSE,
    posted_at       TIMESTAMPTZ,
    created_by      BIGINT REFERENCES app_user(user_id),     -- Người lập
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    modified_by     BIGINT REFERENCES app_user(user_id),     -- Người sửa
    modified_at     TIMESTAMPTZ,
    row_version     INT NOT NULL DEFAULT 1,

    CONSTRAINT ck_pv_doc_all  CHECK (num_nonnulls(doc_type, doc_no, posting_date, doc_date) IN (0, 4)),
    CONSTRAINT ck_pv_doc_date CHECK (posting_date >= doc_date),
    CONSTRAINT ck_pv_doc_no   UNIQUE (doc_type, doc_no),
    CONSTRAINT ck_pv_payment_method CHECK (
        (payment_status = 'UNPAID' AND payment_method IS NULL)
     OR (payment_status = 'PAID'   AND payment_method IS NOT NULL)),
    CONSTRAINT ck_pv_fund CHECK ((payment_method IS NULL) = (fund_id IS NULL)),
    CONSTRAINT ck_pv_due  CHECK (
        payment_status = 'UNPAID' OR (payment_term IS NULL AND due_days IS NULL AND due_date IS NULL)),
    CONSTRAINT ck_pv_invoice CHECK (invoice_receipt_type <> 3 OR purchase_invoice_id IS NULL),
    CONSTRAINT ck_pv_import_invoice CHECK (business_type IN (1,2) OR invoice_receipt_type = 1),
        -- màn hình nhập khẩu không có combobox "Nhận kèm hóa đơn", luôn có tab Hóa đơn
    CONSTRAINT ck_pv_customs CHECK (business_type IN (3,4) OR (customs_declaration_no IS NULL
        AND customs_declaration_date IS NULL AND customs_exchange_rate IS NULL
        AND total_import_tax = 0 AND total_special_tax = 0 AND total_pre_customs_cost = 0))
);
CREATE INDEX ix_pv_object  ON purchase_voucher(account_object_id);
CREATE INDEX ix_pv_invoice ON purchase_voucher(purchase_invoice_id) WHERE purchase_invoice_id IS NOT NULL;
CREATE INDEX ix_pv_due     ON purchase_voucher(due_date) WHERE payment_status = 'UNPAID';
CREATE INDEX ix_pv_pending_invoice ON purchase_voucher(account_object_id) WHERE invoice_receipt_type = 2 AND purchase_invoice_id IS NULL;
    -- danh sách CT "chưa nhận hóa đơn" cho nút Nhận HĐ




-- =====================================================================
-- I. DÒNG CT MUA HÀNG  (phần thương mại + thuế + thống kê)
--    Với loại 1, phần kho (Kho, Mã quy cách, Số lô, HSD, quy đổi ĐVT) nằm ở
--    stock_receipt_line – màn hình ghép 2 bảng qua purchase_voucher_line_id.
-- =====================================================================

CREATE TABLE purchase_voucher_line (
    line_id         BIGSERIAL PRIMARY KEY,
    purchase_voucher_id BIGINT NOT NULL REFERENCES purchase_voucher(purchase_voucher_id) ON DELETE CASCADE,
    sort_order      INT NOT NULL,

    -- ---------- Tab 1. Hàng tiền ----------
    item_id         BIGINT NOT NULL REFERENCES item(item_id),       -- Mã hàng
    item_name       VARCHAR(500) NOT NULL,                          -- Tên hàng
    debit_account   VARCHAR(20) NOT NULL REFERENCES account(account_no),
        -- loại 1: TK Kho (156, 152...)  |  loại 2: TK chi phí (642, 641, 627...)
    credit_account  VARCHAR(20) NOT NULL REFERENCES account(account_no),
        -- TK công nợ 331 (chưa thanh toán) | TK Tiền 1111/1121 (thanh toán ngay)
    unit            VARCHAR(50) NOT NULL,       -- ĐVT
    quantity        NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    unit_price_after_tax_oc NUMERIC(18,4) NOT NULL DEFAULT 0,       -- Đơn giá sau thuế
    unit_price_oc   NUMERIC(18,4) NOT NULL DEFAULT 0,               -- Đơn giá
    amount_oc       NUMERIC(18,2) NOT NULL DEFAULT 0,               -- Thành tiền
    amount          NUMERIC(18,2) NOT NULL DEFAULT 0,
    discount_rate   NUMERIC(7,4)  NOT NULL DEFAULT 0 CHECK (discount_rate BETWEEN 0 AND 100),
    discount_amount_oc NUMERIC(18,2) NOT NULL DEFAULT 0,            -- Tiền chiết khấu
    discount_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
    pre_customs_cost_amount NUMERIC(18,2) NOT NULL DEFAULT 0,       -- Phí trước hải quan (= SUM phân bổ PRE_CUSTOMS)
    purchase_cost_amount NUMERIC(18,2) NOT NULL DEFAULT 0,          -- Chi phí mua hàng / Phí hàng về kho (= SUM phân bổ POST)
    value_amount    NUMERIC(18,2) NOT NULL DEFAULT 0,               -- Giá trị nhập kho / Giá trị

    -- ---------- Tab 2. Thuế ----------
    vat_description VARCHAR(500),                                   -- Diễn giải thuế
    vat_rate        NUMERIC(5,2),                                   -- % thuế GTGT
    vat_amount_oc   NUMERIC(18,2) NOT NULL DEFAULT 0,               -- Tiền thuế GTGT
    vat_amount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    vat_reduced_amount NUMERIC(18,2) NOT NULL DEFAULT 0,            -- Thuế GTGT được giảm
    vat_account     VARCHAR(20) REFERENCES account(account_no),
        -- trong nước: 1331 | nhập khẩu: 33312 (thuế GTGT hàng NK phải nộp)
    vat_offset_account VARCHAR(20) REFERENCES account(account_no),
        -- nhập khẩu: TK đối ứng thuế GTGT 1331 (được khấu trừ) hoặc TK kho/chi phí (không được khấu trừ)

    -- Thuế hàng nhập khẩu (loại 3, 4) – tính theo VND, tỷ giá tính thuế
    import_tax_base NUMERIC(18,2) NOT NULL DEFAULT 0,               -- Giá tính thuế NK
    import_tax_rate NUMERIC(5,2),                                   -- % thuế NK
    import_tax_amount NUMERIC(18,2) NOT NULL DEFAULT 0,             -- Thuế NK
    import_tax_account VARCHAR(20) REFERENCES account(account_no),  -- 3333
    special_tax_base NUMERIC(18,2) NOT NULL DEFAULT 0,              -- Giá tính thuế TTĐB
    special_tax_rate NUMERIC(5,2),                                  -- % thuế TTĐB
    special_tax_amount NUMERIC(18,2) NOT NULL DEFAULT 0,            -- Thuế TTĐB
    special_tax_account VARCHAR(20) REFERENCES account(account_no), -- 3332
    vat_base        NUMERIC(18,2) NOT NULL DEFAULT 0,               -- Giá tính thuế GTGT (hàng NK)
    purchase_vat_group SMALLINT CHECK (purchase_vat_group IN (1,2,3,4,5)),
        -- Nhóm HHDV mua vào (tờ khai 01/GTGT): 1 dùng riêng cho HĐ chịu thuế,
        -- 2 dùng chung chịu & không chịu thuế, 3 dùng cho dự án đầu tư,
        -- 4 không đủ điều kiện khấu trừ, 5 không phải tổng hợp trên tờ khai

    -- ---------- Thống kê (loại 1: nằm cuối tab Hàng tiền; loại 2: tab 3. Thống kê) ----------
    expense_item    VARCHAR(50),     -- Khoản mục CP
    department      VARCHAR(50),         -- Đơn vị
    cost_object     VARCHAR(50),       -- Đối tượng THCP
    project         VARCHAR(50),               -- Công trình
    purchase_order_id BIGINT REFERENCES purchase_order(purchase_order_id),       -- Đơn mua hàng
    purchase_order_line_id BIGINT REFERENCES purchase_order_line(line_id),       -- dòng ĐMH gốc (v6)
    purchase_contract_no VARCHAR(50), -- Hợp đồng mua
    sales_order_id  BIGINT REFERENCES sales_order(sales_order_id),       -- Đơn đặt hàng (loại 2)
    sales_contract_no VARCHAR(50), -- Hợp đồng bán (loại 2)
    cash_flow_item    VARCHAR(50), -- Mục thu/chi
    loan_agreement_no VARCHAR(50), -- Số khế ước
    stat_code       VARCHAR(50),           -- Mã thống kê

    note            VARCHAR(500),
    CONSTRAINT uq_pvl_order UNIQUE (purchase_voucher_id, sort_order)
);
CREATE INDEX ix_pvl_voucher ON purchase_voucher_line(purchase_voucher_id);
CREATE INDEX ix_pvl_item    ON purchase_voucher_line(item_id);
CREATE INDEX ix_pvl_po      ON purchase_voucher_line(purchase_order_id) WHERE purchase_order_id IS NOT NULL;
CREATE INDEX ix_pvl_pol     ON purchase_voucher_line(purchase_order_line_id) WHERE purchase_order_line_id IS NOT NULL;


-- =====================================================================
-- J. CÁC TAB CHI PHÍ – PHÂN BỔ CHI PHÍ MUA HÀNG
--    Cùng một lưới (Ngày HT, Ngày CT, Số CT, NCC, Tổng CP, Số phân bổ lần này,
--    Lũy kế đã phân bổ) xuất hiện dưới 3 tên tab, phân biệt bằng cost_kind:
--      PRE_CUSTOMS : "Phí trước hải quan"  (loại 3, 4) – cộng vào giá tính thuế NK
--      POST        : "Chi phí" (loại 1, 2), "Phí hàng về kho" (loại 3),
--                    "Chi phí mua hàng" (loại 4)       – không tính thuế
--    Chọn... : chọn CT chi phí (CT mua có is_purchase_cost = TRUE)
--    Phân bổ CP : chia "Số phân bổ lần này" xuống từng dòng hàng
--    Một CT chi phí có thể phân bổ dần cho nhiều CT mua hàng.
-- =====================================================================

CREATE TABLE purchase_cost_link (
    link_id         BIGSERIAL PRIMARY KEY,
    purchase_voucher_id BIGINT NOT NULL REFERENCES purchase_voucher(purchase_voucher_id) ON DELETE CASCADE,
        -- CT mua hàng nhận chi phí
    cost_kind       VARCHAR(12) NOT NULL DEFAULT 'POST' CHECK (cost_kind IN ('PRE_CUSTOMS','POST')),
    cost_voucher_id BIGINT NOT NULL REFERENCES purchase_voucher(purchase_voucher_id),
        -- CT chi phí: Ngày HT, Ngày CT, Số CT, NCC, Tổng chi phí lấy từ CT này
    allocated_amount NUMERIC(18,2) NOT NULL CHECK (allocated_amount > 0),   -- Số phân bổ lần này
    allocation_method SMALLINT NOT NULL DEFAULT 1 CHECK (allocation_method IN (1,2)),
        -- 1 theo giá trị, 2 theo số lượng
    CONSTRAINT uq_cost_link UNIQUE (purchase_voucher_id, cost_kind, cost_voucher_id),
    CONSTRAINT ck_cost_self CHECK (purchase_voucher_id <> cost_voucher_id)
);
CREATE INDEX ix_pcl_cost ON purchase_cost_link(cost_voucher_id);
-- Lũy kế số đã phân bổ của 1 CT chi phí:
--   SELECT SUM(allocated_amount) FROM purchase_cost_link WHERE cost_voucher_id = ?

-- (v10: bỏ purchase_cost_allocation. Phần chi phí chia cho từng dòng lưu ở purchase_voucher_line.purchase_cost_amount;
--  chia theo giá trị hoặc số lượng, sai số làm tròn dồn dòng cuối, tính lại khi sửa purchase_cost_link.)


-- =====================================================================
-- K. PHIẾU NHẬP KHO  (đối xứng với stock_issue)
--    0 Tồn đầu kỳ (v7, thay bảng inventory_opening) – nhập 1 lần khi bắt đầu dùng phần mềm,
--      số SDDK...; chỉ ghi sổ kho, số dư TK 156 ghi riêng ở phần số dư tài khoản
--    1 Mua hàng                 – sinh từ CT mua loại 1 hoặc 3 (trong nước / nhập khẩu)
--    2 Thành phẩm sản xuất
--    3 Hàng bán bị trả lại      – sinh từ CT hàng bán bị trả lại (tick "Kiêm phiếu nhập kho"
--                                 hoặc nút "Lập PN" sau)  NK020892
--    4 Nhận chuyển kho nội bộ   – hệ thống tự sinh cùng phiếu xuất loại 3 (một bước, không thao tác riêng)
--    5 Khác (NVL thừa, nhận góp vốn...)
--    Loại 2, 4, 5 chưa có ảnh màn hình -> thiết kế theo mẫu phiếu xuất, cần đối chiếu.
-- =====================================================================

CREATE TABLE stock_receipt (
    stock_receipt_id BIGSERIAL PRIMARY KEY,
    receipt_type    SMALLINT NOT NULL CHECK (receipt_type IN (0,1,2,3,4,5)),

    doc_no          VARCHAR(50) NOT NULL UNIQUE,      -- Số phiếu nhập NK020884
    posting_date    DATE NOT NULL,                    -- Ngày hạch toán
    doc_date        DATE NOT NULL,                    -- Ngày chứng từ

    account_object_id BIGINT REFERENCES account_object(account_object_id),  -- Nhà cung cấp / Đối tượng
    object_name     VARCHAR(255),
    deliverer_name  VARCHAR(255),                     -- Người giao hàng
    description     VARCHAR(500),                     -- Diễn giải
    employee_id     BIGINT REFERENCES account_object(account_object_id),    -- NV mua hàng
    attachment_count INT,                             -- Kèm theo ... chứng từ gốc
    reference_note  VARCHAR(500),                     -- Tham chiếu

    purchase_voucher_id BIGINT REFERENCES purchase_voucher(purchase_voucher_id) ON DELETE CASCADE, -- loại 1
    production_order_no VARCHAR(50),                  -- loại 2
    sales_return_id BIGINT,                           -- loại 3 (FK thêm ở mục L vì bảng tạo sau)
    transfer_issue_id BIGINT REFERENCES stock_issue(stock_issue_id),                              -- loại 4

    total_quantity  NUMERIC(18,4) NOT NULL DEFAULT 0,
    total_amount    NUMERIC(18,2) NOT NULL DEFAULT 0, -- tổng giá trị nhập kho

    is_posted       BOOLEAN NOT NULL DEFAULT FALSE,
    posted_at       TIMESTAMPTZ,
    created_by      BIGINT REFERENCES app_user(user_id),     -- Người lập
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    modified_by     BIGINT REFERENCES app_user(user_id),     -- Người sửa
    modified_at     TIMESTAMPTZ,
    row_version     INT NOT NULL DEFAULT 1,

    CONSTRAINT ck_sr_date     CHECK (posting_date >= doc_date),
    CONSTRAINT ck_sr_purchase CHECK (receipt_type = 1 OR (purchase_voucher_id IS NULL AND employee_id IS NULL)),
    CONSTRAINT ck_sr_prod     CHECK (receipt_type = 2 OR production_order_no IS NULL),
    CONSTRAINT ck_sr_return   CHECK (receipt_type = 3 OR sales_return_id IS NULL),
    CONSTRAINT ck_sr_transfer CHECK (receipt_type = 4 OR transfer_issue_id IS NULL)
);
CREATE INDEX ix_sr_type_date ON stock_receipt(receipt_type, posting_date);
CREATE INDEX ix_sr_object    ON stock_receipt(account_object_id);
CREATE UNIQUE INDEX uq_sr_purchase ON stock_receipt(purchase_voucher_id) WHERE purchase_voucher_id IS NOT NULL;
    -- 1 CT mua loại 1 = đúng 1 phiếu nhập
CREATE UNIQUE INDEX uq_sr_transfer ON stock_receipt(transfer_issue_id) WHERE transfer_issue_id IS NOT NULL;
    -- 1 phiếu chuyển kho = 1 phiếu nhập loại 4

CREATE TABLE stock_receipt_line (
    line_id         BIGSERIAL PRIMARY KEY,
    stock_receipt_id BIGINT NOT NULL REFERENCES stock_receipt(stock_receipt_id) ON DELETE CASCADE,
    sort_order      INT NOT NULL,
    purchase_voucher_line_id BIGINT REFERENCES purchase_voucher_line(line_id) ON DELETE CASCADE, -- loại 1
    transfer_issue_line_id   BIGINT REFERENCES stock_issue_line(line_id),                      -- loại 4
    sales_return_line_id     BIGINT,                                                           -- loại 3 (FK ở mục L)

    item_id         BIGINT NOT NULL REFERENCES item(item_id),
    item_name       VARCHAR(500) NOT NULL,
    warehouse_id    BIGINT NOT NULL REFERENCES warehouse(warehouse_id),  -- Kho
    debit_account   VARCHAR(20) NOT NULL REFERENCES account(account_no), -- TK Kho: 156, 155, 152
    credit_account  VARCHAR(20) REFERENCES account(account_no),
        -- loại 1: NULL (bút toán do CT mua ghi) | 2: 154 | 3: 632 | 4: 336/1368 | 5: 3381, 411, 711...
    spec_code       VARCHAR(100),                                        -- Mã quy cách
    unit            VARCHAR(50) NOT NULL,            -- ĐVT
    quantity        NUMERIC(18,4) NOT NULL CHECK (quantity > 0),
    unit_cost       NUMERIC(18,4) NOT NULL DEFAULT 0,                    -- Đơn giá nhập
    amount          NUMERIC(18,2) NOT NULL DEFAULT 0,                    -- Giá trị nhập kho

    main_unit       VARCHAR(50) NOT NULL,
    conversion_rate NUMERIC(18,6) NOT NULL DEFAULT 1 CHECK (conversion_rate > 0),
    conversion_operator CHAR(1) NOT NULL DEFAULT '*' CHECK (conversion_operator IN ('*','/')),
    main_quantity   NUMERIC(18,4) NOT NULL DEFAULT 0,
    main_unit_cost  NUMERIC(18,4) NOT NULL DEFAULT 0,

    lot_no          VARCHAR(100),                                        -- Số lô
    expiry_date     DATE,                                                -- Hạn sử dụng

    expense_item    VARCHAR(50),
    department      VARCHAR(50),
    cost_object     VARCHAR(50),
    project         VARCHAR(50),
    production_order_no VARCHAR(50),
    purchase_order_id BIGINT REFERENCES purchase_order(purchase_order_id),
    purchase_contract_no VARCHAR(50),
    stat_code       VARCHAR(50),
    note            VARCHAR(500),

    CONSTRAINT uq_srl_order UNIQUE (stock_receipt_id, sort_order)
);
CREATE INDEX ix_srl_receipt ON stock_receipt_line(stock_receipt_id);
CREATE INDEX ix_srl_item_wh ON stock_receipt_line(item_id, warehouse_id);
CREATE INDEX ix_srl_lot     ON stock_receipt_line(item_id, lot_no) WHERE lot_no IS NOT NULL;
CREATE UNIQUE INDEX uq_srl_purchase_line ON stock_receipt_line(purchase_voucher_line_id)
    WHERE purchase_voucher_line_id IS NOT NULL;


-- =====================================================================
-- L. TRẢ LẠI HÀNG
--    L1. Hàng bán bị trả lại  -> sinh stock_receipt loại 3 (Phiếu nhập NK020892)
--    L2. Hàng mua trả lại     -> sinh stock_issue  loại 5 (Phiếu xuất XK065086)
-- =====================================================================

-- ---------- L1. CHỨNG TỪ HÀNG BÁN BỊ TRẢ LẠI ----------
CREATE TABLE sales_return (
    sales_return_id BIGSERIAL PRIMARY KEY,
    business_type   SMALLINT NOT NULL DEFAULT 1 CHECK (business_type IN (1,2,3)),
        -- 1 Bán hàng hóa, dịch vụ | 2 Bán hàng đại lý bán đúng giá | 3 Bán hàng ủy thác xuất khẩu
    settlement_method VARCHAR(12) NOT NULL DEFAULT 'OFFSET_DEBT'
                    CHECK (settlement_method IN ('OFFSET_DEBT','CASH_REFUND')),
        -- Giảm trừ công nợ / Trả lại tiền mặt
    is_stock_in     BOOLEAN NOT NULL DEFAULT TRUE,    -- Kiêm phiếu nhập kho (bỏ tick -> "Lập PN" sau)
    receipt_price_method SMALLINT NOT NULL DEFAULT 1 CHECK (receipt_price_method IN (1,2)),
        -- Đơn giá nhập kho: 1 Lấy từ giá xuất kho (giá vốn lúc bán), 2 Nhập thủ công

    -- Nguồn: "Nhập số HĐ/số CT bán hàng"
    sales_voucher_id BIGINT REFERENCES sales_voucher(sales_voucher_id),
    sales_invoice_id BIGINT REFERENCES invoice(invoice_id),          -- HĐ bán bị trả lại
    return_invoice_id BIGINT REFERENCES invoice(invoice_id),
        -- tab Hóa đơn: HĐ trả lại hàng do khách hàng xuất (là HĐ đầu vào với mình)

    -- Thông tin chung
    account_object_id BIGINT REFERENCES account_object(account_object_id), -- Khách hàng
    customer_name   VARCHAR(255),
    tax_code        VARCHAR(20),
    address         VARCHAR(500),
    agent_object_id BIGINT REFERENCES account_object(account_object_id),
        -- loại 2: Đơn vị giao đại lý | loại 3: Đơn vị ủy thác
    employee_id     BIGINT REFERENCES account_object(account_object_id),   -- NV bán hàng

    currency_code   VARCHAR(3) NOT NULL DEFAULT 'VND' CHECK (currency_code ~ '^[A-Z]{3}$'),
    exchange_rate   NUMERIC(18,6) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),

    total_amount_oc     NUMERIC(18,2) NOT NULL DEFAULT 0,  -- Tổng tiền hàng
    total_amount        NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_discount_oc   NUMERIC(18,2) NOT NULL DEFAULT 0,  -- Tổng chiết khấu
    total_discount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_vat_oc        NUMERIC(18,2) NOT NULL DEFAULT 0,  -- Tiền thuế GTGT
    total_vat           NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_payment_oc    NUMERIC(18,2) NOT NULL DEFAULT 0,  -- Tổng tiền thanh toán
    total_payment       NUMERIC(18,2) NOT NULL DEFAULT 0,

    -- Chứng từ tiền / công nợ (Giảm trừ công nợ BTL0856 | Phiếu chi trả KH; trước v7 là bảng sales_return_doc). NULL cả cụm khi không sinh.
    doc_type        VARCHAR(25)
                    CHECK (doc_type IN ('SALES_RETURN_DEBIT','CASH_PAYMENT')),
    doc_no          VARCHAR(50),                      -- Số chứng từ
    posting_date    DATE,                             -- Ngày hạch toán
    doc_date        DATE,                             -- Ngày chứng từ
    person_name     VARCHAR(255),                     -- Người nhận (phiếu chi)
    person_address  VARCHAR(500),                     -- Địa chỉ trên chứng từ tiền
    description     VARCHAR(500),                     -- Diễn giải / Lý do chi
    attachment_count INT,                             -- Kèm theo ... chứng từ gốc
    reference_note  VARCHAR(500),                     -- Tham chiếu
    fund_id         BIGINT REFERENCES fund_account(fund_id),  -- Quỹ chi / nhận tiền (chỉ khi CASH_PAYMENT)

    is_posted       BOOLEAN NOT NULL DEFAULT FALSE,
    posted_at       TIMESTAMPTZ,
    created_by      BIGINT REFERENCES app_user(user_id),     -- Người lập
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    modified_by     BIGINT REFERENCES app_user(user_id),     -- Người sửa
    modified_at     TIMESTAMPTZ,
    row_version     INT NOT NULL DEFAULT 1,

    CONSTRAINT ck_sret_doc_all  CHECK (num_nonnulls(doc_type, doc_no, posting_date, doc_date) IN (0, 4)),
    CONSTRAINT ck_sret_doc_date CHECK (posting_date >= doc_date),
    CONSTRAINT ck_sret_fund CHECK (fund_id IS NULL OR doc_type = 'CASH_PAYMENT'),
    CONSTRAINT ck_sret_doc_no   UNIQUE (doc_type, doc_no),
    CONSTRAINT ck_sret_agent CHECK (business_type <> 1 OR agent_object_id IS NULL),
    CONSTRAINT ck_sret_novat CHECK (business_type <> 3 OR total_vat = 0)
        -- ủy thác xuất khẩu: không có tab Thuế
);
CREATE INDEX ix_sret_object ON sales_return(account_object_id);
CREATE INDEX ix_sret_source ON sales_return(sales_voucher_id) WHERE sales_voucher_id IS NOT NULL;

-- Dòng: tab Hàng tiền + Thuế + Thống kê.  Tab Giá vốn -> stock_receipt_line (sales_return_line_id)
CREATE TABLE sales_return_line (
    line_id         BIGSERIAL PRIMARY KEY,
    sales_return_id BIGINT NOT NULL REFERENCES sales_return(sales_return_id) ON DELETE CASCADE,
    sort_order      INT NOT NULL,
    sales_voucher_line_id BIGINT REFERENCES sales_voucher_line(line_id),   -- dòng bán gốc

    -- Tab 1. Hàng tiền
    item_id         BIGINT NOT NULL REFERENCES item(item_id),
    item_name       VARCHAR(500) NOT NULL,
    return_account  VARCHAR(20) NOT NULL REFERENCES account(account_no),
        -- TK trả lại: 5213 (TT200) hoặc 511 (TT133) – bên Nợ
    credit_account  VARCHAR(20) NOT NULL REFERENCES account(account_no),
        -- TK công nợ 131 (giảm trừ công nợ) | 1111 (trả lại tiền mặt)
    unit            VARCHAR(50) NOT NULL,
    quantity        NUMERIC(18,4) NOT NULL CHECK (quantity > 0),
    unit_price_oc   NUMERIC(18,4) NOT NULL DEFAULT 0,
    amount_oc       NUMERIC(18,2) NOT NULL DEFAULT 0,
    amount          NUMERIC(18,2) NOT NULL DEFAULT 0,
    discount_rate   NUMERIC(7,4)  NOT NULL DEFAULT 0 CHECK (discount_rate BETWEEN 0 AND 100),
    discount_amount_oc NUMERIC(18,2) NOT NULL DEFAULT 0,
    discount_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
    discount_account VARCHAR(20) REFERENCES account(account_no),

    -- Tab 2. Thuế
    vat_description VARCHAR(500),
    vat_rate        NUMERIC(5,2),
    vat_amount_oc   NUMERIC(18,2) NOT NULL DEFAULT 0,
    vat_amount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    vat_account     VARCHAR(20) REFERENCES account(account_no),            -- 33311

    -- Tab 4. Thống kê
    department      VARCHAR(50),
    cost_object     VARCHAR(50),
    project         VARCHAR(50),
    sales_order_id  BIGINT REFERENCES sales_order(sales_order_id),
    sales_contract_no VARCHAR(50),
    stat_code       VARCHAR(50),
    note            VARCHAR(500),

    CONSTRAINT uq_sretl_order UNIQUE (sales_return_id, sort_order)
);
CREATE INDEX ix_sretl_return ON sales_return_line(sales_return_id);
CREATE INDEX ix_sretl_source ON sales_return_line(sales_voucher_line_id) WHERE sales_voucher_line_id IS NOT NULL;


-- ---------- L2. CHỨNG TỪ TRẢ LẠI HÀNG MUA ----------
CREATE TABLE purchase_return (
    purchase_return_id BIGSERIAL PRIMARY KEY,
    settlement_method VARCHAR(12) NOT NULL DEFAULT 'OFFSET_DEBT'
                    CHECK (settlement_method IN ('OFFSET_DEBT','CASH_RECEIPT')),
        -- Giảm trừ công nợ / Thu tiền mặt
    is_stock_out    BOOLEAN NOT NULL DEFAULT TRUE,    -- Trả lại hàng trong kho -> sinh phiếu xuất

    purchase_voucher_id BIGINT REFERENCES purchase_voucher(purchase_voucher_id),  -- "Nhập số CT mua hàng"
    sales_invoice_id BIGINT REFERENCES invoice(invoice_id),
        -- tab Hóa đơn: HĐ mình xuất trả lại NCC (HĐ đầu ra: Mẫu số, Ký hiệu, Số, Ngày,
        -- Hình thức TT, TK ngân hàng)

    account_object_id BIGINT REFERENCES account_object(account_object_id),       -- Nhà cung cấp
    vendor_name     VARCHAR(255),
    tax_code        VARCHAR(20),
    address         VARCHAR(500),
    employee_id     BIGINT REFERENCES account_object(account_object_id),         -- NV mua hàng

    currency_code   VARCHAR(3) NOT NULL DEFAULT 'VND' CHECK (currency_code ~ '^[A-Z]{3}$'),
    exchange_rate   NUMERIC(18,6) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),

    total_amount_oc     NUMERIC(18,2) NOT NULL DEFAULT 0,  -- Tổng tiền hàng
    total_amount        NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_vat_oc        NUMERIC(18,2) NOT NULL DEFAULT 0,  -- Tiền thuế GTGT
    total_vat           NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_payment_oc    NUMERIC(18,2) NOT NULL DEFAULT 0,  -- Tổng tiền thanh toán
    total_payment       NUMERIC(18,2) NOT NULL DEFAULT 0,

    -- Chứng từ tiền / công nợ (Giảm trừ CN khi KHÔNG trả hàng trong kho | Phiếu thu;
    --  giảm trừ CN + trả hàng trong kho: không có, Phiếu xuất đóng vai trò này; trước v7 là bảng purchase_return_doc). NULL cả cụm khi không sinh.
    doc_type        VARCHAR(25)
                    CHECK (doc_type IN ('PURCHASE_RETURN_DEBIT','CASH_RECEIPT')),
    doc_no          VARCHAR(50),                      -- Số chứng từ
    posting_date    DATE,                             -- Ngày hạch toán
    doc_date        DATE,                             -- Ngày chứng từ
    person_name     VARCHAR(255),                     -- Người nộp
    person_address  VARCHAR(500),                     -- Địa chỉ trên chứng từ tiền
    description     VARCHAR(500),                     -- Diễn giải / Lý do
    attachment_count INT,                             -- Kèm theo ... chứng từ gốc
    reference_note  VARCHAR(500),                     -- Tham chiếu
    fund_id         BIGINT REFERENCES fund_account(fund_id),  -- Quỹ chi / nhận tiền (chỉ khi CASH_RECEIPT)

    is_posted       BOOLEAN NOT NULL DEFAULT FALSE,
    posted_at       TIMESTAMPTZ,
    created_by      BIGINT REFERENCES app_user(user_id),     -- Người lập
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    modified_by     BIGINT REFERENCES app_user(user_id),     -- Người sửa
    modified_at     TIMESTAMPTZ,
    row_version     INT NOT NULL DEFAULT 1,

    CONSTRAINT ck_pret_doc_all  CHECK (num_nonnulls(doc_type, doc_no, posting_date, doc_date) IN (0, 4)),
    CONSTRAINT ck_pret_doc_date CHECK (posting_date >= doc_date),
    CONSTRAINT ck_pret_fund CHECK (fund_id IS NULL OR doc_type = 'CASH_RECEIPT'),
    CONSTRAINT ck_pret_doc_no   UNIQUE (doc_type, doc_no)
);
CREATE INDEX ix_pret_object ON purchase_return(account_object_id);
CREATE INDEX ix_pret_source ON purchase_return(purchase_voucher_id) WHERE purchase_voucher_id IS NOT NULL;

-- Dòng: tab Hàng tiền (phần thương mại + thuế).
-- Kho, Mã quy cách, lô, quy đổi ĐVT -> stock_issue_line loại 5 (purchase_return_line_id)
CREATE TABLE purchase_return_line (
    line_id         BIGSERIAL PRIMARY KEY,
    purchase_return_id BIGINT NOT NULL REFERENCES purchase_return(purchase_return_id) ON DELETE CASCADE,
    sort_order      INT NOT NULL,
    purchase_voucher_line_id BIGINT REFERENCES purchase_voucher_line(line_id),   -- dòng mua gốc

    item_id         BIGINT NOT NULL REFERENCES item(item_id),
    item_name       VARCHAR(500) NOT NULL,
    debit_account   VARCHAR(20) NOT NULL REFERENCES account(account_no),
        -- TK công nợ 331 (giảm trừ công nợ) | 1111 (thu tiền mặt)
    credit_account  VARCHAR(20) NOT NULL REFERENCES account(account_no),
        -- TK kho 156x (trả lại hàng trong kho) | TK chi phí (hàng không qua kho)
    unit            VARCHAR(50) NOT NULL,
    quantity        NUMERIC(18,4) NOT NULL CHECK (quantity > 0),
    unit_price_oc   NUMERIC(18,4) NOT NULL DEFAULT 0,
    amount_oc       NUMERIC(18,2) NOT NULL DEFAULT 0,
    amount          NUMERIC(18,2) NOT NULL DEFAULT 0,

    vat_description VARCHAR(500),
    vat_rate        NUMERIC(5,2),
    vat_amount_oc   NUMERIC(18,2) NOT NULL DEFAULT 0,
    vat_amount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    vat_account     VARCHAR(20) REFERENCES account(account_no),   -- 1331 (bên Có)

    department      VARCHAR(50),
    project         VARCHAR(50),
    purchase_order_id BIGINT REFERENCES purchase_order(purchase_order_id),
    purchase_contract_no VARCHAR(50),
    loan_agreement_no VARCHAR(50),     -- Số khế ước (v6)
    stat_code       VARCHAR(50),
    note            VARCHAR(500),

    CONSTRAINT uq_pretl_order UNIQUE (purchase_return_id, sort_order)
);
CREATE INDEX ix_pretl_return ON purchase_return_line(purchase_return_id);
CREATE INDEX ix_pretl_source ON purchase_return_line(purchase_voucher_line_id) WHERE purchase_voucher_line_id IS NOT NULL;


-- ---------- L3. Khóa ngoại tới phiếu nhập / xuất (bảng kho tạo trước) ----------
ALTER TABLE stock_receipt
    ADD CONSTRAINT fk_sr_sales_return FOREIGN KEY (sales_return_id)
        REFERENCES sales_return(sales_return_id) ON DELETE CASCADE;
ALTER TABLE stock_receipt_line
    ADD CONSTRAINT fk_srl_sales_return_line FOREIGN KEY (sales_return_line_id)
        REFERENCES sales_return_line(line_id) ON DELETE CASCADE;
ALTER TABLE stock_issue
    ADD CONSTRAINT fk_si_purchase_return FOREIGN KEY (purchase_return_id)
        REFERENCES purchase_return(purchase_return_id) ON DELETE CASCADE;
ALTER TABLE stock_issue_line
    ADD CONSTRAINT fk_sil_purchase_return_line FOREIGN KEY (purchase_return_line_id)
        REFERENCES purchase_return_line(line_id) ON DELETE CASCADE;

CREATE UNIQUE INDEX uq_sr_sales_return  ON stock_receipt(sales_return_id) WHERE sales_return_id IS NOT NULL;
CREATE UNIQUE INDEX uq_srl_sales_return ON stock_receipt_line(sales_return_line_id) WHERE sales_return_line_id IS NOT NULL;
CREATE UNIQUE INDEX uq_si_purchase_return  ON stock_issue(purchase_return_id) WHERE purchase_return_id IS NOT NULL;
CREATE UNIQUE INDEX uq_sil_purchase_return ON stock_issue_line(purchase_return_line_id) WHERE purchase_return_line_id IS NOT NULL;


-- =====================================================================
-- M. SỔ SÁCH – sổ cái sinh khi Ghi sổ, xóa khi Bỏ ghi; sổ kho (v10) là view
--    ref_type: SALES_VOUCHER | STOCK_ISSUE | PURCHASE_VOUCHER | STOCK_RECEIPT
--              | SALES_RETURN | PURCHASE_RETURN | CASH_VOUCHER | TOOL_ALLOCATION | TOOL_DECREASE
--    ref_id  : id header
-- =====================================================================

CREATE TABLE general_ledger (
    gl_id           BIGSERIAL PRIMARY KEY,
    ref_type        VARCHAR(30) NOT NULL,
    ref_id          BIGINT NOT NULL,
    ref_line_id     BIGINT,
    posting_date    DATE NOT NULL,
    doc_date        DATE NOT NULL,
    doc_no          VARCHAR(50) NOT NULL,
    description     VARCHAR(500),
    debit_account   VARCHAR(20) NOT NULL REFERENCES account(account_no),
    credit_account  VARCHAR(20) NOT NULL REFERENCES account(account_no),
    amount_oc       NUMERIC(18,2) NOT NULL,
    amount          NUMERIC(18,2) NOT NULL,
    currency_code   VARCHAR(3) NOT NULL CHECK (currency_code ~ '^[A-Z]{3}$'),
    account_object_id BIGINT REFERENCES account_object(account_object_id),
    employee_id     BIGINT REFERENCES account_object(account_object_id),
    item_id         BIGINT REFERENCES item(item_id),
    expense_item    VARCHAR(50),
    department      VARCHAR(50),
    project         VARCHAR(50),
    cost_object     VARCHAR(50),
    production_order_no VARCHAR(50),
    sales_order_id  BIGINT REFERENCES sales_order(sales_order_id),
    sales_contract_no VARCHAR(50),
    purchase_order_id BIGINT REFERENCES purchase_order(purchase_order_id),
    purchase_contract_no VARCHAR(50),
    cash_flow_item    VARCHAR(50),
    loan_agreement_no VARCHAR(50),
    stat_code       VARCHAR(50),
    debit_fund_id   BIGINT REFERENCES fund_account(fund_id),   -- bên Nợ là TK tiền (111x/112x) của quỹ nào
    credit_fund_id  BIGINT REFERENCES fund_account(fund_id)    -- bên Có là TK tiền của quỹ nào
);
CREATE INDEX ix_gl_dfund ON general_ledger(debit_fund_id, posting_date) WHERE debit_fund_id IS NOT NULL;
CREATE INDEX ix_gl_cfund ON general_ledger(credit_fund_id, posting_date) WHERE credit_fund_id IS NOT NULL;
CREATE INDEX ix_gl_ref      ON general_ledger(ref_type, ref_id);
CREATE INDEX ix_gl_debit    ON general_ledger(debit_account, posting_date);
CREATE INDEX ix_gl_credit   ON general_ledger(credit_account, posting_date);
CREATE INDEX ix_gl_object   ON general_ledger(account_object_id, posting_date) WHERE account_object_id IS NOT NULL;

-- Sổ kho (v10): view v_inventory_ledger, định nghĩa ở mục O sau stock_issue_allocation.


-- =====================================================================
-- N. QUỸ – PHIẾU THU / PHIẾU CHI / KIỂM KÊ QUỸ (v9)
-- =====================================================================
-- Một bảng cho cả phiếu thu và phiếu chi (chung trường, khác chiều tiền theo doc_type).
-- Các màn tạo ra phiếu ở đây:
--   Thu tiền, Chi tiền                    -> nhập tay
--   Thu tiền khách hàng (+ hàng loạt)     -> reason_code CUSTOMER_PAYMENT, mỗi chứng từ công nợ 1 dòng
--   Trả tiền nhà cung cấp                 -> reason_code VENDOR_PAYMENT, mỗi chứng từ công nợ 1 dòng
--   Nộp thuế / Nộp bảo hiểm / Trả lương   -> TAX_PAYMENT / INSURANCE_PAYMENT / SALARY_PAYMENT
--                                            (Nợ 333x / 338x / 334 – Có 1111)
--   Xử lý chênh lệch kiểm kê quỹ          -> stocktake.adjust_voucher_id
-- Thu / chi tiền ngay khi bán, mua, trả lại hàng vẫn nằm trên chứng từ đó (doc_type CASH_*).
-- BANK_RECEIPT / BANK_PAYMENT: khi chọn "Tiền gửi" ở màn Thu tiền KH / Trả tiền NCC
-- (màn Ngân hàng chưa có ảnh – dùng chung trường).
CREATE TABLE cash_voucher (
    cash_voucher_id BIGSERIAL PRIMARY KEY,
    doc_type        VARCHAR(25) NOT NULL
                    CHECK (doc_type IN ('CASH_RECEIPT','CASH_PAYMENT','BANK_RECEIPT','BANK_PAYMENT','INTERNAL_TRANSFER')),
                    -- Phiếu thu PT | Phiếu chi PC | Thu tiền gửi | Chi tiền gửi | Chuyển tiền nội bộ CTNB
                    -- (INTERNAL_TRANSFER: fund_id = quỹ / TK đi; cash_voucher_line.bank_fund_id = quỹ / TK đến)
    doc_no          VARCHAR(50) NOT NULL,             -- Số chứng từ
    posting_date    DATE NOT NULL,                    -- Ngày hạch toán
    doc_date        DATE NOT NULL,                    -- Ngày chứng từ
    cash_book_date  DATE,                             -- Ngày ghi sổ quỹ
    fund_id         BIGINT NOT NULL REFERENCES fund_account(fund_id),  -- Quỹ / TK ngân hàng
    account_object_id BIGINT REFERENCES account_object(account_object_id), -- Đối tượng
    object_name     VARCHAR(255),
    person_name     VARCHAR(255),                     -- Người nộp / Người nhận
    address         VARCHAR(500),
    reason_code     VARCHAR(30) NOT NULL,             -- Lý do nộp / Lý do chi (danh sách tĩnh)
    description     VARCHAR(500),                     -- ô diễn giải bên cạnh lý do
    employee_id     BIGINT REFERENCES account_object(account_object_id), -- Nhân viên thu / Nhân viên
    attachment_count INT CHECK (attachment_count >= 0),                  -- Kèm theo ... chứng từ gốc
    reference_note  VARCHAR(500),                     -- Tham chiếu
    currency_code   VARCHAR(3) NOT NULL DEFAULT 'VND' CHECK (currency_code ~ '^[A-Z]{3}$'),
    exchange_rate   NUMERIC(18,6) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),
    total_amount_oc NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_amount    NUMERIC(18,2) NOT NULL DEFAULT 0,
    cukcuk_doc_no   VARCHAR(50),                      -- Số chứng từ CUKCUK
    is_posted       BOOLEAN NOT NULL DEFAULT FALSE,
    posted_at       TIMESTAMPTZ,
    created_by      BIGINT REFERENCES app_user(user_id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    modified_by     BIGINT REFERENCES app_user(user_id),
    modified_at     TIMESTAMPTZ,
    row_version     INT NOT NULL DEFAULT 1,
    CONSTRAINT uq_cv_no   UNIQUE (doc_type, doc_no),
    CONSTRAINT ck_cv_date CHECK (posting_date >= doc_date),
    CONSTRAINT ck_cv_reason CHECK (
        (doc_type IN ('CASH_RECEIPT','BANK_RECEIPT') AND reason_code IN
            ('BANK_WITHDRAWAL','VAT_REFUND','ADVANCE_RETURN','OTHER_RECEIPT','CUSTOMER_PAYMENT'))
     OR (doc_type IN ('CASH_PAYMENT','BANK_PAYMENT') AND reason_code IN
            ('EMPLOYEE_ADVANCE','BANK_DEPOSIT','OTHER_PAYMENT','CIT_PROVISIONAL',
             'VENDOR_PAYMENT','TAX_PAYMENT','INSURANCE_PAYMENT','SALARY_PAYMENT'))
     OR (doc_type = 'INTERNAL_TRANSFER' AND reason_code = 'INTERNAL_TRANSFER'))
);
CREATE INDEX ix_cv_date   ON cash_voucher(posting_date);
CREATE INDEX ix_cv_fund   ON cash_voucher(fund_id, posting_date);
CREATE INDEX ix_cv_object ON cash_voucher(account_object_id);

-- Dòng: tab 1. Hạch toán + tab 2. Thuế (phiếu chi; cùng dòng như MISA).
CREATE TABLE cash_voucher_line (
    line_id         BIGSERIAL PRIMARY KEY,
    cash_voucher_id BIGINT NOT NULL REFERENCES cash_voucher(cash_voucher_id) ON DELETE CASCADE,
    sort_order      INT NOT NULL,
    description     VARCHAR(500),                     -- Diễn giải
    debit_account   VARCHAR(20) NOT NULL REFERENCES account(account_no),  -- TK Nợ
    credit_account  VARCHAR(20) NOT NULL REFERENCES account(account_no),  -- TK Có
    amount_oc       NUMERIC(18,2) NOT NULL DEFAULT 0, -- Số tiền
    amount          NUMERIC(18,2) NOT NULL DEFAULT 0, -- Số tiền quy đổi
    account_object_id BIGINT REFERENCES account_object(account_object_id), -- Đối tượng
    object_name     VARCHAR(255),                     -- Tên đối tượng
    bank_fund_id    BIGINT REFERENCES fund_account(fund_id),  -- TK ngân hàng (vd rút tiền gửi về quỹ)
    expense_item    VARCHAR(50),                      -- Khoản mục CP
    department      VARCHAR(50),                      -- Đơn vị
    cost_object     VARCHAR(50),                      -- Đối tượng THCP
    project         VARCHAR(50),                      -- Công trình
    sales_order_id  BIGINT REFERENCES sales_order(sales_order_id),        -- Đơn đặt hàng
    purchase_order_id BIGINT REFERENCES purchase_order(purchase_order_id),-- Đơn mua hàng
    sales_contract_no    VARCHAR(50),                 -- Hợp đồng bán
    purchase_contract_no VARCHAR(50),                 -- Hợp đồng mua
    cash_flow_item  VARCHAR(50),                      -- Mục thu/chi
    loan_agreement_no VARCHAR(50),                    -- Số khế ước
    stat_code       VARCHAR(50),                      -- Mã thống kê

    -- Thu tiền khách hàng / Trả tiền NCC: chứng từ công nợ được trả ở dòng này
    settle_sales_voucher_id    BIGINT REFERENCES sales_voucher(sales_voucher_id),
    settle_purchase_voucher_id BIGINT REFERENCES purchase_voucher(purchase_voucher_id),
    discount_rate   NUMERIC(7,4) NOT NULL DEFAULT 0 CHECK (discount_rate BETWEEN 0 AND 100), -- Tỷ lệ CK (%)
    discount_amount_oc NUMERIC(18,2) NOT NULL DEFAULT 0,                  -- Tiền chiết khấu
    discount_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
    discount_account VARCHAR(20) REFERENCES account(account_no),          -- TK chiết khấu

    -- Tab 2. Thuế (phiếu chi: hóa đơn đầu vào của khoản chi)
    vat_account     VARCHAR(20) REFERENCES account(account_no),           -- TK thuế GTGT (1331)
    vat_amount      NUMERIC(18,2) NOT NULL DEFAULT 0, -- Tiền thuế GTGT
    vat_rate        NUMERIC(5,2),                     -- % thuế GTGT
    pre_tax_amount  NUMERIC(18,2),                    -- Giá trị HHDV chưa thuế
    invoice_date    DATE,                             -- Ngày hóa đơn
    invoice_no      VARCHAR(50),                      -- Số hóa đơn
    purchase_goods_group SMALLINT CHECK (purchase_goods_group BETWEEN 1 AND 5), -- Nhóm HHDV mua vào
    vendor_id       BIGINT REFERENCES account_object(account_object_id), -- Mã NCC
    vendor_name     VARCHAR(255),                     -- Tên NCC
    vendor_tax_code VARCHAR(20),                      -- Mã số thuế NCC

    CONSTRAINT ck_cvl_settle CHECK (num_nonnulls(settle_sales_voucher_id, settle_purchase_voucher_id) <= 1),
    CONSTRAINT ck_cvl_vat CHECK (vat_amount = 0 OR vat_account IS NOT NULL)
);
CREATE INDEX ix_cvl_voucher ON cash_voucher_line(cash_voucher_id);
CREATE INDEX ix_cvl_settle_sv ON cash_voucher_line(settle_sales_voucher_id) WHERE settle_sales_voucher_id IS NOT NULL;
CREATE INDEX ix_cvl_settle_pv ON cash_voucher_line(settle_purchase_voucher_id) WHERE settle_purchase_voucher_id IS NOT NULL;

-- Biên bản kiểm kê dùng chung cho 3 loại (v10, thay cash_count):
--   CASH  Kiểm kê quỹ (KKQ): book_balance, actual_amount; extra = mệnh giá
--         [{"denomination":500000,"quantity":10,"amount":5000000,"note":""}]; fund_id có thể rỗng (FE bỏ chọn quỹ)
--   STOCK Kiểm kê hàng hóa (BBKK): warehouse_id rỗng = tất cả kho; dòng ở stocktake_line (item_id)
--         Lập phiếu nhập cho phần thừa: phiếu nhập loại 5 tham chiếu số biên bản (mỗi biên bản một lần).
--   TOOL  Kiểm kê CCDC (KKCC): dòng ở stocktake_line (tool_id); "Ghi giảm" tạo tool_decrease có stocktake_id.
--   members = [{"full_name":"...","job_title":"Thủ quỹ","representative":"..."}]
CREATE TABLE stocktake (
    stocktake_id    BIGSERIAL PRIMARY KEY,
    kind            VARCHAR(5) NOT NULL CHECK (kind IN ('CASH','STOCK','TOOL')),
    doc_no          VARCHAR(50) NOT NULL,             -- Biên bản số
    count_date      DATE NOT NULL,                    -- Ngày lập
    count_time      TIME,                             -- Giờ
    count_to_date   DATE NOT NULL,                    -- Kiểm kê đến ngày
    fund_id         BIGINT REFERENCES fund_account(fund_id),    -- CASH
    warehouse_id    BIGINT REFERENCES warehouse(warehouse_id),  -- STOCK (rỗng = tất cả kho)
    currency_code   VARCHAR(3) NOT NULL DEFAULT 'VND' CHECK (currency_code ~ '^[A-Z]{3}$'),
    purpose         VARCHAR(500),                     -- Mục đích
    reference_note  VARCHAR(500),                     -- Tham chiếu
    book_balance    NUMERIC(18,2),                    -- CASH: số dư theo sổ kế toán (chốt lúc kiểm)
    actual_amount   NUMERIC(18,2),                    -- CASH: số kiểm kê thực tế (= tổng mệnh giá)
    difference      NUMERIC(18,2) GENERATED ALWAYS AS (book_balance - actual_amount) STORED,
    extra           JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(extra) = 'array'),
    members         JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(members) = 'array'),
    reason          VARCHAR(500),                     -- Kết quả xử lý: Lý do
    conclusion      VARCHAR(500),                     -- Kết luận
    is_resolved     BOOLEAN NOT NULL DEFAULT FALSE,   -- Đã xử lý chênh lệch
    adjust_voucher_id BIGINT REFERENCES cash_voucher(cash_voucher_id), -- CASH: phiếu thu/chi xử lý chênh lệch
    created_by      BIGINT REFERENCES app_user(user_id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    modified_by     BIGINT REFERENCES app_user(user_id),
    modified_at     TIMESTAMPTZ,
    CONSTRAINT uq_stocktake_no UNIQUE (kind, doc_no),
    CONSTRAINT ck_st_date CHECK (count_date >= count_to_date),
    CONSTRAINT ck_st_cash CHECK (kind = 'CASH' OR (book_balance IS NULL AND actual_amount IS NULL AND fund_id IS NULL)),
    CONSTRAINT ck_st_cash_amount CHECK (kind <> 'CASH' OR (book_balance IS NOT NULL AND actual_amount IS NOT NULL)),
    CONSTRAINT ck_st_wh CHECK (kind = 'STOCK' OR warehouse_id IS NULL),
    CONSTRAINT ck_st_adjust CHECK (adjust_voucher_id IS NULL OR is_resolved)
);
CREATE INDEX ix_st_kind_date ON stocktake(kind, count_to_date);

-- Dòng kiểm kê hàng hóa (STOCK) và CCDC (TOOL). Chênh lệch = counted - book; tốt = counted - poor - lost (STOCK)
-- hoặc counted - poor (TOOL). action chỉ dùng cho TOOL: NONE | DECREASE | REPAIR.
CREATE TABLE stocktake_line (
    line_id         BIGSERIAL PRIMARY KEY,
    stocktake_id    BIGINT NOT NULL REFERENCES stocktake(stocktake_id) ON DELETE CASCADE,
    sort_order      INT NOT NULL,
    item_id         BIGINT REFERENCES item(item_id),
    tool_id         BIGINT,                                         -- FK thêm ở phần CCDC (bảng tạo sau)
    warehouse_id    BIGINT REFERENCES warehouse(warehouse_id),      -- STOCK
    department      VARCHAR(50),                                    -- TOOL: đơn vị sử dụng (catalog_entry DEPARTMENT)
    unit            VARCHAR(50) NOT NULL,
    book_quantity   NUMERIC(18,4) NOT NULL DEFAULT 0,               -- trên sổ tại "đến ngày"
    counted_quantity NUMERIC(18,4) NOT NULL DEFAULT 0,
    good_quantity   NUMERIC(18,4) NOT NULL DEFAULT 0,
    poor_quantity   NUMERIC(18,4) NOT NULL DEFAULT 0,
    lost_quantity   NUMERIC(18,4) NOT NULL DEFAULT 0,
    action          VARCHAR(10) CHECK (action IN ('NONE','DECREASE','REPAIR')),
    handled_quantity NUMERIC(18,4) NOT NULL DEFAULT 0,
    note            VARCHAR(500),
    CONSTRAINT ck_stl_one CHECK (num_nonnulls(item_id, tool_id) = 1),
    CONSTRAINT uq_stl_order UNIQUE (stocktake_id, sort_order)
);
CREATE INDEX ix_stl_item ON stocktake_line(item_id) WHERE item_id IS NOT NULL;
CREATE INDEX ix_stl_tool ON stocktake_line(tool_id) WHERE tool_id IS NOT NULL;

-- Tồn quỹ / số dư từng TK ngân hàng ("Tồn quỹ đến hiện tại"):
CREATE VIEW v_fund_balance AS
SELECT f.fund_id, f.fund_code, f.fund_name, f.fund_type, f.account_no, f.currency_code,
       COALESCE((SELECT SUM(amount) FROM general_ledger g WHERE g.debit_fund_id  = f.fund_id), 0)
     - COALESCE((SELECT SUM(amount) FROM general_ledger g WHERE g.credit_fund_id = f.fund_id), 0) AS balance
FROM fund_account f;
-- Số dư đến ngày (kiểm kê quỹ, sổ quỹ): thêm điều kiện g.posting_date <= ?.

-- Chứng từ công nợ còn phải thu / phải trả (lưới "Chứng từ công nợ" của màn Thu tiền KH / Trả tiền NCC):
-- v10: chỉ chứng từ đã ghi sổ; trừ thêm hàng trả lại "Giảm trừ công nợ" đã ghi sổ gắn với chứng từ gốc.
CREATE VIEW v_receivable_outstanding AS
SELECT sv.sales_voucher_id, sv.account_object_id, sv.doc_no, sv.doc_date, sv.due_date, sv.employee_id,
       sv.total_payment AS debt_amount,
       COALESCE(c.settled, 0) + COALESCE(r.returned, 0) AS settled_amount,
       sv.total_payment - COALESCE(c.settled, 0) - COALESCE(r.returned, 0) AS remaining_amount
FROM sales_voucher sv
LEFT JOIN (SELECT l.settle_sales_voucher_id AS id, SUM(l.amount + l.discount_amount) AS settled
             FROM cash_voucher_line l
             JOIN cash_voucher cv ON cv.cash_voucher_id = l.cash_voucher_id AND cv.is_posted
            WHERE l.settle_sales_voucher_id IS NOT NULL
            GROUP BY l.settle_sales_voucher_id) c ON c.id = sv.sales_voucher_id
LEFT JOIN (SELECT sales_voucher_id AS id, SUM(total_payment) AS returned
             FROM sales_return
            WHERE settlement_method = 'OFFSET_DEBT' AND is_posted AND sales_voucher_id IS NOT NULL
            GROUP BY sales_voucher_id) r ON r.id = sv.sales_voucher_id
WHERE sv.payment_status = 'UNPAID' AND sv.is_posted;

CREATE VIEW v_payable_outstanding AS
SELECT pv.purchase_voucher_id, pv.account_object_id, pv.doc_no, pv.doc_date, pv.due_date, pv.employee_id,
       pv.total_payment AS debt_amount,
       COALESCE(c.settled, 0) + COALESCE(r.returned, 0) AS settled_amount,
       pv.total_payment - COALESCE(c.settled, 0) - COALESCE(r.returned, 0) AS remaining_amount
FROM purchase_voucher pv
LEFT JOIN (SELECT l.settle_purchase_voucher_id AS id, SUM(l.amount + l.discount_amount) AS settled
             FROM cash_voucher_line l
             JOIN cash_voucher cv ON cv.cash_voucher_id = l.cash_voucher_id AND cv.is_posted
            WHERE l.settle_purchase_voucher_id IS NOT NULL
            GROUP BY l.settle_purchase_voucher_id) c ON c.id = pv.purchase_voucher_id
LEFT JOIN (SELECT purchase_voucher_id AS id, SUM(total_payment) AS returned
             FROM purchase_return
            WHERE settlement_method = 'OFFSET_DEBT' AND is_posted AND purchase_voucher_id IS NOT NULL
            GROUP BY purchase_voucher_id) r ON r.id = pv.purchase_voucher_id
WHERE pv.payment_status = 'UNPAID' AND pv.is_posted;

-- Sổ chi tiết công nợ: mỗi dòng sổ cái chạm TK 131 / 331 theo đối tượng, kèm đơn hàng.
-- Số dư đầu kỳ nằm ở opening_balance (kind CUSTOMER / VENDOR), Backend cộng vào báo cáo.
CREATE VIEW v_debt_ledger AS
SELECT g.gl_id, g.posting_date, g.doc_date, g.doc_no, g.ref_type, g.ref_id, g.description,
       g.account_object_id, g.debit_account AS debt_account,
       g.amount AS debit_amount, 0::numeric(18,2) AS credit_amount,
       g.sales_order_id, g.purchase_order_id
FROM general_ledger g
WHERE g.debit_account LIKE '131%' OR g.debit_account LIKE '331%'
UNION ALL
SELECT g.gl_id, g.posting_date, g.doc_date, g.doc_no, g.ref_type, g.ref_id, g.description,
       g.account_object_id, g.credit_account,
       0, g.amount,
       g.sales_order_id, g.purchase_order_id
FROM general_ledger g
WHERE g.credit_account LIKE '131%' OR g.credit_account LIKE '331%';

-- Công nợ theo khách / NCC (màn Công nợ giống MISA): còn nợ theo hóa đơn, tuổi nợ (so với hạn thanh toán),
-- thu trước / trả trước (phiếu thu, chi vào 131 / 331 mà không gắn hóa đơn nào).
CREATE VIEW v_customer_debt AS
SELECT 'RECEIVABLE'::varchar(10) AS debt_kind, o.account_object_id,
       SUM(o.remaining_amount) AS outstanding_amount,
       SUM(o.remaining_amount) FILTER (WHERE o.due_date IS NULL OR o.due_date >= current_date) AS not_due,
       SUM(o.remaining_amount) FILTER (WHERE o.due_date < current_date AND o.due_date >= current_date - 30) AS overdue_1_30,
       SUM(o.remaining_amount) FILTER (WHERE o.due_date < current_date - 30 AND o.due_date >= current_date - 60) AS overdue_31_60,
       SUM(o.remaining_amount) FILTER (WHERE o.due_date < current_date - 60 AND o.due_date >= current_date - 90) AS overdue_61_90,
       SUM(o.remaining_amount) FILTER (WHERE o.due_date < current_date - 90 AND o.due_date >= current_date - 120) AS overdue_91_120,
       SUM(o.remaining_amount) FILTER (WHERE o.due_date < current_date - 120) AS overdue_over_120,
       COALESCE((SELECT SUM(l.amount) FROM cash_voucher_line l
                   JOIN cash_voucher cv ON cv.cash_voucher_id = l.cash_voucher_id AND cv.is_posted
                  WHERE l.credit_account LIKE '131%' AND l.settle_sales_voucher_id IS NULL
                    AND l.account_object_id = o.account_object_id), 0) AS prepaid_amount
FROM v_receivable_outstanding o
GROUP BY o.account_object_id
UNION ALL
SELECT 'PAYABLE', o.account_object_id,
       SUM(o.remaining_amount),
       SUM(o.remaining_amount) FILTER (WHERE o.due_date IS NULL OR o.due_date >= current_date),
       SUM(o.remaining_amount) FILTER (WHERE o.due_date < current_date AND o.due_date >= current_date - 30),
       SUM(o.remaining_amount) FILTER (WHERE o.due_date < current_date - 30 AND o.due_date >= current_date - 60),
       SUM(o.remaining_amount) FILTER (WHERE o.due_date < current_date - 60 AND o.due_date >= current_date - 90),
       SUM(o.remaining_amount) FILTER (WHERE o.due_date < current_date - 90 AND o.due_date >= current_date - 120),
       SUM(o.remaining_amount) FILTER (WHERE o.due_date < current_date - 120),
       COALESCE((SELECT SUM(l.amount) FROM cash_voucher_line l
                   JOIN cash_voucher cv ON cv.cash_voucher_id = l.cash_voucher_id AND cv.is_posted
                  WHERE l.debit_account LIKE '331%' AND l.settle_purchase_voucher_id IS NULL
                    AND l.account_object_id = o.account_object_id), 0)
FROM v_payable_outstanding o
GROUP BY o.account_object_id;

-- Danh sách chứng từ chung (thay bảng voucher_registry). Màn "Thu, chi tiền":
--   SELECT * FROM v_voucher_list WHERE doc_type IN ('CASH_RECEIPT','CASH_PAYMENT') AND posting_date BETWEEN ? AND ?
-- Kiểm tra trùng số khi sửa tay: SELECT 1 FROM v_voucher_list WHERE doc_type = ? AND doc_no = ?
CREATE VIEW v_voucher_list AS
SELECT 'cash_voucher'::varchar(30) AS source_table, cash_voucher_id AS source_id,
       doc_type, doc_no, doc_date, posting_date, description, account_object_id,
       total_amount, is_posted, fund_id, reason_code
FROM cash_voucher
UNION ALL
SELECT 'sales_voucher', sales_voucher_id, doc_type, doc_no, doc_date, posting_date, description,
       account_object_id, total_payment, is_posted, fund_id, NULL
FROM sales_voucher WHERE doc_no IS NOT NULL
UNION ALL
SELECT 'purchase_voucher', purchase_voucher_id, doc_type, doc_no, doc_date, posting_date, description,
       account_object_id, total_payment, is_posted, fund_id, NULL
FROM purchase_voucher WHERE doc_no IS NOT NULL
UNION ALL
SELECT 'sales_return', sales_return_id, doc_type, doc_no, doc_date, posting_date, description,
       account_object_id, total_payment, is_posted, fund_id, NULL
FROM sales_return WHERE doc_no IS NOT NULL
UNION ALL
SELECT 'purchase_return', purchase_return_id, doc_type, doc_no, doc_date, posting_date, description,
       account_object_id, total_payment, is_posted, fund_id, NULL
FROM purchase_return WHERE doc_no IS NOT NULL
UNION ALL
SELECT 'stock_issue', stock_issue_id, 'STOCK_ISSUE', doc_no, doc_date, posting_date, description,
       account_object_id, total_amount, is_posted, NULL, NULL
FROM stock_issue
UNION ALL
SELECT 'stock_receipt', stock_receipt_id, 'STOCK_RECEIPT', doc_no, doc_date, posting_date, description,
       account_object_id, total_amount, is_posted, NULL, NULL
FROM stock_receipt
UNION ALL
SELECT 'quotation', quotation_id, 'QUOTATION', quotation_no, quotation_date, NULL, description,
       account_object_id, total_payment, NULL, NULL, NULL
FROM quotation
UNION ALL
SELECT 'sales_order', sales_order_id, 'SALES_ORDER', order_no, order_date, NULL, description,
       account_object_id, total_payment, NULL, NULL, NULL
FROM sales_order
UNION ALL
SELECT 'purchase_order', purchase_order_id, 'PURCHASE_ORDER', order_no, order_date, NULL, description,
       account_object_id, total_payment, NULL, NULL, NULL
FROM purchase_order
UNION ALL
SELECT 'stocktake', stocktake_id,
       CASE kind WHEN 'CASH' THEN 'CASH_COUNT' WHEN 'STOCK' THEN 'STOCK_COUNT' ELSE 'TOOL_COUNT' END,
       doc_no, count_date, NULL, purpose,
       NULL, COALESCE(actual_amount, 0), NULL, fund_id, NULL
FROM stocktake;


-- =====================================================================
-- O. TỒN KHO – phục vụ tab Kho -> Tồn kho (v6)
-- =====================================================================
-- Mọi số lượng ở mục này tính theo ĐVT chính (ĐVC).

-- O1. Tồn đầu kỳ: phiếu nhập loại 0 (stock_receipt + stock_receipt_line), không còn bảng riêng.

-- O2. Dòng xuất trừ vào dòng phiếu nhập / lô nào (thay cột chữ offset_doc_no).
--     Dùng cho: SL tồn theo từng phiếu nhập (cửa sổ "Chọn chứng từ mua, nhập VTHH"),
--     giá xuất FIFO / đích danh, theo dõi lô và hạn dùng.
--     Xuất âm: tổng phân bổ < SL xuất là hợp lệ; phần thiếu phân bổ khi hàng về.
CREATE TABLE stock_issue_allocation (
    allocation_id   BIGSERIAL PRIMARY KEY,
    stock_issue_line_id BIGINT NOT NULL REFERENCES stock_issue_line(line_id) ON DELETE CASCADE,
    stock_receipt_line_id BIGINT NOT NULL REFERENCES stock_receipt_line(line_id) ON DELETE RESTRICT,
    quantity        NUMERIC(18,4) NOT NULL CHECK (quantity > 0),
    unit_cost       NUMERIC(18,4) NOT NULL DEFAULT 0, -- giá của lớp nhập bị trừ
    amount          NUMERIC(18,2) NOT NULL DEFAULT 0,
    allocated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_alloc_issue   ON stock_issue_allocation(stock_issue_line_id);
CREATE INDEX ix_alloc_receipt ON stock_issue_allocation(stock_receipt_line_id);

-- Kiểm tra: cùng vật tư, cùng kho, cùng lô (nếu cả hai có lô);
-- không trừ quá SL dòng xuất, không trừ quá SL còn lại của lớp nhập.
CREATE OR REPLACE FUNCTION fn_check_stock_allocation() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    i_item BIGINT; i_wh BIGINT; i_lot VARCHAR; i_qty NUMERIC;
    s_item BIGINT; s_wh BIGINT; s_lot VARCHAR; s_qty NUMERIC;
    used   NUMERIC;
BEGIN
    SELECT item_id, warehouse_id, lot_no, main_quantity
      INTO i_item, i_wh, i_lot, i_qty
      FROM stock_issue_line WHERE line_id = NEW.stock_issue_line_id;
    SELECT item_id, warehouse_id, lot_no, main_quantity
      INTO s_item, s_wh, s_lot, s_qty
      FROM stock_receipt_line WHERE line_id = NEW.stock_receipt_line_id;

    IF i_item <> s_item OR i_wh <> s_wh THEN
        RAISE EXCEPTION 'Phân bổ sai: dòng xuất và lớp nhập khác vật tư hoặc khác kho';
    END IF;
    IF i_lot IS NOT NULL AND s_lot IS NOT NULL AND i_lot <> s_lot THEN
        RAISE EXCEPTION 'Phân bổ sai: dòng xuất lô % nhưng lớp nhập lô %', i_lot, s_lot;
    END IF;
    SELECT COALESCE(SUM(quantity), 0) INTO used FROM stock_issue_allocation
     WHERE stock_receipt_line_id = NEW.stock_receipt_line_id;
    IF used > s_qty THEN
        RAISE EXCEPTION 'Phân bổ vượt SL còn lại của lớp nhập (đã trừ %, SL nhập %)', used, s_qty;
    END IF;
    SELECT COALESCE(SUM(quantity), 0) INTO used FROM stock_issue_allocation
     WHERE stock_issue_line_id = NEW.stock_issue_line_id;
    IF used > i_qty THEN
        RAISE EXCEPTION 'Phân bổ vượt SL dòng xuất (đã phân bổ %, SL xuất %)', used, i_qty;
    END IF;
    RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER trg_check_stock_allocation
    AFTER INSERT OR UPDATE ON stock_issue_allocation
    DEFERRABLE INITIALLY IMMEDIATE
    FOR EACH ROW EXECUTE FUNCTION fn_check_stock_allocation();

-- O2b. Sổ kho
-- Sổ kho (v10: view, thay bảng inventory_ledger). Chỉ phiếu đã ghi sổ. Số lượng theo ĐVC.
--   Nhập: mỗi dòng phiếu nhập (kể cả tồn đầu kỳ loại 0 và nhận chuyển kho loại 4).
--   Xuất: mỗi dòng stock_issue_allocation (lô, hạn dùng, giá của lớp nhập bị trừ);
--         phần chưa phân bổ (xuất âm, chờ hàng về) là 1 dòng không lô, giá tạm = main_unit_cost.
--   Tồn đầu kỳ nhập tay (is_opening) luôn tính vào "đầu kỳ" của báo cáo, không phải nhập trong kỳ.
--   Chuyển kho (loại 3): xuất ở kho đi, nhập (loại 4) ở kho đến; báo cáo tổng hợp loại khỏi cột nhập/xuất.
--   Khi chậm: đổi thành MATERIALIZED VIEW, làm mới sau mỗi lần lưu chứng từ.
CREATE VIEW v_inventory_ledger AS
SELECT 'STOCK_RECEIPT'::varchar(30) AS ref_type, sr.stock_receipt_id AS ref_id, srl.line_id AS ref_line_id,
       sr.posting_date, sr.doc_no, srl.warehouse_id, srl.item_id, srl.lot_no, srl.expiry_date,
       srl.main_quantity AS in_quantity, 0::numeric(18,4) AS out_quantity,
       srl.amount AS in_amount, 0::numeric(18,2) AS out_amount,
       srl.debit_account, srl.credit_account,
       (sr.receipt_type = 0) AS is_opening, sr.receipt_type AS doc_kind
FROM stock_receipt_line srl
JOIN stock_receipt sr ON sr.stock_receipt_id = srl.stock_receipt_id
WHERE sr.is_posted
UNION ALL
SELECT 'STOCK_ISSUE', si.stock_issue_id, sil.line_id,
       si.posting_date, si.doc_no, sil.warehouse_id, sil.item_id, srl.lot_no, srl.expiry_date,
       0, a.quantity, 0, a.amount,
       sil.debit_account, sil.credit_account, FALSE, si.issue_type
FROM stock_issue_allocation a
JOIN stock_issue_line sil ON sil.line_id = a.stock_issue_line_id
JOIN stock_issue si ON si.stock_issue_id = sil.stock_issue_id
JOIN stock_receipt_line srl ON srl.line_id = a.stock_receipt_line_id
WHERE si.is_posted
UNION ALL
SELECT 'STOCK_ISSUE', si.stock_issue_id, sil.line_id,
       si.posting_date, si.doc_no, sil.warehouse_id, sil.item_id, NULL, NULL,
       0, sil.main_quantity - COALESCE(a.allocated, 0),
       0, ROUND((sil.main_quantity - COALESCE(a.allocated, 0)) * sil.main_unit_cost, 2),
       sil.debit_account, sil.credit_account, FALSE, si.issue_type
FROM stock_issue_line sil
JOIN stock_issue si ON si.stock_issue_id = sil.stock_issue_id
LEFT JOIN (SELECT stock_issue_line_id, SUM(quantity) AS allocated
             FROM stock_issue_allocation GROUP BY stock_issue_line_id) a ON a.stock_issue_line_id = sil.line_id
WHERE si.is_posted AND sil.main_quantity > COALESCE(a.allocated, 0);

-- O3. Tồn hiện tại theo kho / vật tư / lô – view tính từ sổ kho (v7, thay bảng inventory_balance).
--     lot_no = '' khi không quản lý lô. Lô đã hết (SL = 0 và tiền = 0) không hiện.
--     Khi dữ liệu lớn có thể đổi thành MATERIALIZED VIEW mà không đổi chỗ dùng.
CREATE VIEW v_inventory_balance AS
SELECT warehouse_id, item_id, COALESCE(lot_no, '') AS lot_no,
       SUM(in_quantity - out_quantity) AS quantity,       -- được phép âm
       SUM(in_amount - out_amount)     AS amount,
       MAX(posting_date)               AS last_movement_date
FROM v_inventory_ledger
GROUP BY warehouse_id, item_id, COALESCE(lot_no, '')
HAVING SUM(in_quantity - out_quantity) <> 0 OR SUM(in_amount - out_amount) <> 0;

-- O4. Tồn theo phiếu nhập / lô (tab 1 của màn hình Tồn kho, cửa sổ chọn phiếu nhập khi bán).
--     Tồn đầu kỳ là phiếu nhập loại 0 nên cũng nằm ở đây.
CREATE VIEW v_stock_layer AS
SELECT srl.line_id             AS stock_receipt_line_id,
       sr.receipt_type, sr.doc_no, sr.doc_date, srl.warehouse_id, srl.item_id, srl.lot_no, srl.expiry_date,
       srl.main_quantity       AS in_quantity,
       COALESCE(a.used, 0)     AS used_quantity,
       srl.main_quantity - COALESCE(a.used, 0) AS remaining_quantity,
       srl.main_unit_cost      AS unit_cost,
       ROUND((srl.main_quantity - COALESCE(a.used, 0)) * srl.main_unit_cost, 2) AS remaining_amount
FROM stock_receipt_line srl
JOIN stock_receipt sr ON sr.stock_receipt_id = srl.stock_receipt_id
LEFT JOIN (SELECT stock_receipt_line_id, SUM(quantity) AS used
             FROM stock_issue_allocation GROUP BY stock_receipt_line_id) a
       ON a.stock_receipt_line_id = srl.line_id;

-- O5. Dòng xuất chưa trừ hết vào phiếu nhập (xuất khi hàng chưa về).
CREATE VIEW v_issue_pending_allocation AS
SELECT sil.line_id AS stock_issue_line_id, si.stock_issue_id, si.doc_no, si.doc_date,
       sil.warehouse_id, sil.item_id, sil.main_quantity AS issue_quantity,
       COALESCE(a.allocated, 0) AS allocated_quantity,
       sil.main_quantity - COALESCE(a.allocated, 0) AS pending_quantity
FROM stock_issue_line sil
JOIN stock_issue si ON si.stock_issue_id = sil.stock_issue_id
LEFT JOIN (SELECT stock_issue_line_id, SUM(quantity) AS allocated
             FROM stock_issue_allocation GROUP BY stock_issue_line_id) a
       ON a.stock_issue_line_id = sil.line_id
WHERE sil.main_quantity > COALESCE(a.allocated, 0);

-- O6. Lưới chính tab Tồn kho: 1 dòng = 1 vật tư trong 1 kho, kèm cảnh báo.
CREATE VIEW v_stock_on_hand AS
WITH bal AS (
    SELECT warehouse_id, item_id, SUM(quantity) AS quantity, SUM(amount) AS amount,
           MAX(last_movement_date) AS last_movement_date
    FROM v_inventory_balance GROUP BY warehouse_id, item_id
), exp AS (
    SELECT warehouse_id, item_id, MIN(expiry_date) AS nearest_expiry
    FROM v_stock_layer WHERE remaining_quantity > 0 AND expiry_date IS NOT NULL
    GROUP BY warehouse_id, item_id
), pend AS (
    SELECT warehouse_id, item_id, SUM(pending_quantity) AS pending_quantity
    FROM v_issue_pending_allocation GROUP BY warehouse_id, item_id
)
SELECT b.warehouse_id, w.warehouse_code, w.warehouse_name,
       b.item_id, i.item_code, i.item_name, i.main_unit,
       b.quantity, b.amount,
       CASE WHEN b.quantity > 0 THEN ROUND(b.amount / b.quantity, 4) END AS avg_unit_cost,
       e.nearest_expiry, b.last_movement_date,
       COALESCE(p.pending_quantity, 0) AS pending_issue_quantity,
       (b.quantity < 0)                                        AS warn_negative,
       (b.quantity = 0 AND b.amount <> 0)                      AS warn_zero_qty_value,
       (i.min_stock_quantity IS NOT NULL AND b.quantity < i.min_stock_quantity) AS warn_below_min,
       (e.nearest_expiry IS NOT NULL
        AND e.nearest_expiry <= current_date + COALESCE(i.expiry_warning_days, 0)) AS warn_expiry
FROM bal b
JOIN item i      ON i.item_id = b.item_id
JOIN warehouse w ON w.warehouse_id = b.warehouse_id
LEFT JOIN exp e  ON e.warehouse_id = b.warehouse_id AND e.item_id = b.item_id
LEFT JOIN pend p ON p.warehouse_id = b.warehouse_id AND p.item_id = b.item_id;

-- =====================================================================
-- P. BẢNG MỚI CỦA v10
-- =====================================================================

-- Giá theo khách và mặt hàng: giá đã báo hoặc giá bán lần gần nhất. Chứng từ bán tự điền giá này.
-- Ghi hoặc ghi đè khi cất chứng từ bán và khi cất báo giá (cái nào ghi sau thắng); xóa báo giá thì bỏ giá đó.
-- Một dòng cho ĐVC (unit rỗng) và một dòng cho mỗi ĐVT quy đổi đã từng bán.
CREATE TABLE customer_price (
    price_id        BIGSERIAL PRIMARY KEY,
    account_object_id BIGINT NOT NULL REFERENCES account_object(account_object_id),
    item_id         BIGINT NOT NULL REFERENCES item(item_id),
    unit            VARCHAR(50),                      -- rỗng = ĐVC
    unit_price      NUMERIC(18,4) NOT NULL CHECK (unit_price >= 0),
    source          VARCHAR(10) NOT NULL CHECK (source IN ('SALE','QUOTATION','MANUAL')),
    source_doc_no   VARCHAR(50),
    updated_by      BIGINT REFERENCES app_user(user_id),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_customer_price ON customer_price(account_object_id, item_id, COALESCE(unit, ''));

-- Số dư ban đầu của tài khoản (nghiệp vụ "Nhập số dư ban đầu"). Tồn đầu kỳ hàng hóa là phiếu nhập loại 0.
--   ACCOUNT  TK không theo dõi chi tiết | BANK  TK ngân hàng (fund_id)
--   CUSTOMER / VENDOR / EMPLOYEE  công nợ theo đối tượng (account_object_id)
--   details  [{"employee_id":..,"department":"","purchase_order":"","sales_order":"","purchase_contract":"",
--              "sales_contract":"","loan_no":"","debit":0,"credit":0}]
--   invoices (KH, NCC) [{"date":"","doc_no":"","due_date":"","amount":0,"outstanding":0,"prepaid":0,"employee_id":..}]
CREATE TABLE opening_balance (
    opening_id      BIGSERIAL PRIMARY KEY,
    kind            VARCHAR(10) NOT NULL CHECK (kind IN ('ACCOUNT','BANK','CUSTOMER','VENDOR','EMPLOYEE')),
    account_no      VARCHAR(20) NOT NULL REFERENCES account(account_no),
    account_object_id BIGINT REFERENCES account_object(account_object_id),
    fund_id         BIGINT REFERENCES fund_account(fund_id),
    debit           NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
    credit          NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
    details         JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(details) = 'array'),
    invoices        JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(invoices) = 'array'),
    CONSTRAINT ck_ob_object CHECK ((kind IN ('CUSTOMER','VENDOR','EMPLOYEE')) = (account_object_id IS NOT NULL)),
    CONSTRAINT ck_ob_fund   CHECK ((kind = 'BANK') = (fund_id IS NOT NULL))
);
CREATE UNIQUE INDEX uq_opening_balance ON opening_balance(kind, account_no, COALESCE(account_object_id, 0), COALESCE(fund_id, 0));

-- Nhật ký truy cập toàn hệ thống. Backend ghi trong cùng giao dịch với thao tác; không ghi mật khẩu.
CREATE TABLE audit_log (
    audit_id        BIGSERIAL PRIMARY KEY,
    occurred_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    user_id         BIGINT REFERENCES app_user(user_id),
    user_name       VARCHAR(255) NOT NULL,            -- giữ tên lúc thao tác
    object          VARCHAR(100) NOT NULL,            -- đối tượng thao tác (tên màn / loại chứng từ)
    action          VARCHAR(15) NOT NULL CHECK (action IN ('add','edit','delete','post','unpost','login','logout','login-failed')),
    reference       VARCHAR(1000),                    -- mỗi tham chiếu một dòng, vd "Số chứng từ: BH00001"
    detail          TEXT,                             -- nội dung thay đổi, nhiều dòng
    computer        VARCHAR(255),
    ip              VARCHAR(45)
);
CREATE INDEX ix_audit_time ON audit_log(occurred_at DESC);
CREATE INDEX ix_audit_user ON audit_log(user_id, occurred_at DESC);

-- =====================================================================
-- Q. CÔNG CỤ DỤNG CỤ (CCDC)
-- =====================================================================
-- Số lượng còn = ghi tăng - ghi giảm. Giá trị còn lại = amount - đã phân bổ - giá trị ghi giảm chưa tính vào PBCC.
-- [GIẢ ĐỊNH] giá trị ghi giảm = giá trị còn lại chia đều theo số lượng còn. Giá trị ghi giảm chưa tính vào PBCC
-- chảy vào dòng PBCC của tháng (tool_allocation_item.decreased_value) rồi vào chi phí / bút toán.
-- Chứng từ phân bổ đã tính ghi giảm thì không sửa, xóa phiếu ghi giảm đó.
-- usages        [{"department":"BH","quantity":10}]
-- allocations   [{"object":"BH","rate":50,"expense_account":"6417","expense_item":"CP-CCDC"}]  (tổng rate = 100)
-- descriptions  [{"description":"","serial_no":""}]
-- sources       [{"voucher_date":"","voucher_no":"","description":"","debit_account":"","credit_account":"","amount":0}]
CREATE TABLE tool (
    tool_id         BIGSERIAL PRIMARY KEY,
    doc_no          VARCHAR(50) NOT NULL UNIQUE,      -- Số CT ghi tăng GTCC00219
    record_date     DATE NOT NULL,
    tool_code       VARCHAR(50) NOT NULL UNIQUE,
    tool_name       VARCHAR(255) NOT NULL,
    tool_type       VARCHAR(50),                      -- catalog_entry TOOL_TYPE
    group_name      VARCHAR(255),
    reason          VARCHAR(500),
    unit            VARCHAR(50) NOT NULL,
    quantity        NUMERIC(18,4) NOT NULL CHECK (quantity > 0),
    unit_price      NUMERIC(18,4) NOT NULL DEFAULT 0,
    amount          NUMERIC(18,2) NOT NULL DEFAULT 0, -- giá trị ghi tăng
    periods         INT NOT NULL DEFAULT 1 CHECK (periods > 0),      -- số kỳ phân bổ
    period_amount   NUMERIC(18,2) NOT NULL DEFAULT 0,                -- số tiền phân bổ hàng kỳ
    pending_account VARCHAR(20) REFERENCES account(account_no),      -- TK chờ phân bổ
    stop_allocation BOOLEAN NOT NULL DEFAULT FALSE,
    is_opening      BOOLEAN NOT NULL DEFAULT FALSE,   -- khai báo đầu kỳ (không nằm ở danh sách Ghi tăng)
    opening_allocated NUMERIC(18,2) NOT NULL DEFAULT 0,
    opening_remaining_periods INT,
    usages          JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(usages) = 'array'),
    allocations     JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(allocations) = 'array'),
    descriptions    JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(descriptions) = 'array'),
    sources         JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(sources) = 'array'),
    created_by      BIGINT REFERENCES app_user(user_id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    modified_by     BIGINT REFERENCES app_user(user_id),
    modified_at     TIMESTAMPTZ
);
CREATE INDEX ix_tool_type ON tool(tool_type);
ALTER TABLE stocktake_line ADD CONSTRAINT fk_stl_tool FOREIGN KEY (tool_id) REFERENCES tool(tool_id);

-- Chứng từ phân bổ chi phí CCDC hàng tháng (PBCC). Ghi sổ: Nợ TK chi phí / Có TK chờ phân bổ.
-- distributions: [{"tool_id":1,"object":"BH","rate":50,"expense_account":"6417","expense_item":"","stat_code":""}]
CREATE TABLE tool_allocation_voucher (
    voucher_id      BIGSERIAL PRIMARY KEY,
    doc_no          VARCHAR(50) NOT NULL UNIQUE,      -- PBCC00059
    period_month    SMALLINT NOT NULL CHECK (period_month BETWEEN 1 AND 12),
    period_year     SMALLINT NOT NULL,
    description     VARCHAR(500),
    posting_date    DATE NOT NULL,
    doc_date        DATE NOT NULL,                    -- mặc định ngày cuối tháng
    reference_note  VARCHAR(500),
    distributions   JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(distributions) = 'array'),
    is_posted       BOOLEAN NOT NULL DEFAULT FALSE,
    posted_at       TIMESTAMPTZ,
    created_by      BIGINT REFERENCES app_user(user_id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    modified_by     BIGINT REFERENCES app_user(user_id),
    modified_at     TIMESTAMPTZ,
    CONSTRAINT ck_tav_date CHECK (posting_date >= doc_date)
);
CREATE INDEX ix_tav_period ON tool_allocation_voucher(period_year, period_month);

-- Tab "1. Xác định mức chi phí": mỗi CCDC một dòng.
CREATE TABLE tool_allocation_item (
    voucher_id      BIGINT NOT NULL REFERENCES tool_allocation_voucher(voucher_id) ON DELETE CASCADE,
    tool_id         BIGINT NOT NULL REFERENCES tool(tool_id),
    pending_account VARCHAR(20) REFERENCES account(account_no),
    amount_in_use   NUMERIC(18,2) NOT NULL DEFAULT 0,   -- số tiền phân bổ của CCDC đang dùng (đã nhân theo SL còn)
    decreased_value NUMERIC(18,2) NOT NULL DEFAULT 0,   -- giá trị còn lại của phần ghi giảm chưa tính vào kỳ nào
    PRIMARY KEY (voucher_id, tool_id)
);
CREATE INDEX ix_tai_tool ON tool_allocation_item(tool_id);

-- Chứng từ ghi giảm CCDC (GGCC).
CREATE TABLE tool_decrease (
    decrease_id     BIGSERIAL PRIMARY KEY,
    doc_no          VARCHAR(50) NOT NULL UNIQUE,      -- GGCC00052
    doc_date        DATE NOT NULL,
    reason          VARCHAR(10) NOT NULL CHECK (reason IN ('DISPOSAL','STOCKTAKE','OTHER')),
    reference_note  VARCHAR(500),
    stocktake_id    BIGINT REFERENCES stocktake(stocktake_id),   -- kiểm kê sinh ra chứng từ này
    created_by      BIGINT REFERENCES app_user(user_id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    modified_by     BIGINT REFERENCES app_user(user_id),
    modified_at     TIMESTAMPTZ,
    CONSTRAINT ck_td_stocktake CHECK (stocktake_id IS NULL OR reason = 'STOCKTAKE')
);

CREATE TABLE tool_decrease_line (
    line_id         BIGSERIAL PRIMARY KEY,
    decrease_id     BIGINT NOT NULL REFERENCES tool_decrease(decrease_id) ON DELETE CASCADE,
    tool_id         BIGINT NOT NULL REFERENCES tool(tool_id),
    department      VARCHAR(50),                      -- đơn vị sử dụng bị giảm
    quantity_in_use NUMERIC(18,4) NOT NULL DEFAULT 0,
    quantity        NUMERIC(18,4) NOT NULL CHECK (quantity > 0),
    remaining_value NUMERIC(18,2) NOT NULL DEFAULT 0   -- giá trị còn lại của phần ghi giảm [GIẢ ĐỊNH]
);
CREATE INDEX ix_tdl_decrease ON tool_decrease_line(decrease_id);
CREATE INDEX ix_tdl_tool ON tool_decrease_line(tool_id);


-- =====================================================================
-- GHI CHÚ NGHIỆP VỤ  (viết từ v9; v10: "ghi inventory_ledger" nghĩa là sổ kho tự suy ra từ phiếu qua
-- v_inventory_ledger; chữ "chi nhánh", "PXK kiêm VCNB", "hóa đơn điện tử loại 3" không còn dùng)
-- ---------------------------------------------------------------------
-- * Liên kết Bán hàng <-> Phiếu xuất:
--   - CT bán hàng tick "Kiêm phiếu xuất kho": khi lưu, tạo 1 stock_issue
--     (issue_type = 1, sales_voucher_id = CT đó) + 1 stock_issue_line cho
--     mỗi sales_voucher_line là hàng tồn kho (bỏ qua dịch vụ).
--     Tab "Giá vốn" và tab "Phiếu xuất" trên màn hình bán hàng đọc/ghi các bảng này.
--   - Phiếu xuất loại 1 lập riêng rồi "Nhập CT bán hàng": gán sales_voucher_id sau.
--   - CT bán hàng "Lập từ Phiếu xuất": tạo sales_voucher, gán ngược
--     stock_issue.sales_voucher_id + sales_voucher_line_id cho từng dòng.
--
-- * Thống kê theo loại phiếu xuất:
--               Đối tượng          TK Nợ / Có điển hình
--   1 Bán hàng  KH, NV bán hàng    632 / 156
--   2 Sản xuất  Người nhận, BP     621 (627) / 152
--   3 Chuyển kho nội bộ (transporter_*) – không tính nhập, xuất; 156 / 156, phiếu nhập loại 4 sinh kèm
--   4 Khác      Đối tượng bất kỳ   641/642/811/222/... / 156,152,153
--
-- * Công thức dòng:
--   main_quantity = quantity {*|/} conversion_rate
--   cost_amount   = main_quantity * main_unit_cost
--   (BQ cuối kỳ: unit_cost = 0 khi lập, chạy "Tính giá xuất kho" rồi cập nhật;
--    FIFO/đích danh: tính ngay, phiếu nhập bị trừ ghi ở stock_issue_allocation)
--
-- * Ghi sổ phiếu xuất:
--   general_ledger  : Nợ debit_account / Có credit_account : cost_amount
--   inventory_ledger: GHI THEO PHÂN BỔ (v6) – mỗi dòng stock_issue_allocation là 1 dòng
--     sổ kho (lot_no, expiry_date của lớp nhập; out_quantity = allocation.quantity,
--     out_amount = allocation.amount). Phần chưa phân bổ (xuất âm) ghi 1 dòng không lô,
--     giá tạm; khi hàng về và phân bổ tiếp thì xóa dòng tạm, ghi lại theo phân bổ.
--     Nhờ vậy v_inventory_balance đúng theo từng lô.
--
-- * Xuất kho khi tồn không đủ: CHO PHÉP (hàng đang về vẫn in phiếu trước).
--   Khi lưu chỉ cảnh báo, số tồn lấy từ v_inventory_balance. Phần chưa trừ vào phiếu
--   nhập nào hiện ở v_issue_pending_allocation; khi hàng về thì phân bổ tiếp và
--   cập nhật lại giá vốn dòng xuất.
--
-- ---------------------------------------------------------------------
-- MUA HÀNG & PHIẾU NHẬP
-- ---------------------------------------------------------------------
-- * Chứng từ được sinh khi lưu CT mua hàng (các tab trên màn hình):
--                         Chưa thanh toán            Thanh toán ngay
--   Loại 1 (nhập kho)     Phiếu nhập                 Phiếu nhập + Phiếu chi/UNC
--   Loại 2 (không qua kho) Chứng từ ghi nợ            Phiếu chi/UNC
--   + tab Hóa đơn nếu invoice_receipt_type = 1 (Nhận kèm hóa đơn)
--
--   Dãy số: STOCK_RECEIPT 'NK' 6 số (NK020884), PURCHASE_DEBIT 'NK' 5 số
--   (NK00002), CASH_PAYMENT 'PC' 5 số (PC03873), BANK_PAYMENT 'UNC'.
--
-- * Loại 1, 3: mỗi purchase_voucher_line sinh 1 stock_receipt_line
--   (purchase_voucher_line_id). Lưới "Hàng tiền" = JOIN 2 bảng:
--     Kho, TK Kho, Mã quy cách, Số lô, HSD          <- stock_receipt_line
--     TK Tiền/Công nợ, SL, Đơn giá, CK, Chi phí MH  <- purchase_voucher_line
--   stock_receipt_line.debit_account phải = purchase_voucher_line.debit_account.
--
-- * Công thức dòng:
--   amount_oc          = quantity * unit_price_oc
--   discount_amount_oc = amount_oc * discount_rate / 100
--   vat_amount_oc      = (amount_oc - discount_amount_oc) * vat_rate / 100
--   purchase_cost_amount = phần chi phí chia cho dòng (cộng từ mọi purchase_cost_link của chứng từ)
--   value_amount (Giá trị nhập kho) = amount - discount_amount + purchase_cost_amount
--       (+ vat_amount nếu purchase_vat_group = 4: thuế không được khấu trừ)
--   stock_receipt_line.amount = value_amount
--   Tổng tiền thanh toán = Tổng tiền hàng - Tiền chiết khấu + Tiền thuế GTGT
--
-- * Phân bổ chi phí (nút Phân bổ CP):
--   theo giá trị : line_share = allocated_amount * (amount - discount) / SUM(amount - discount)
--   theo số lượng: line_share = allocated_amount * main_quantity / SUM(main_quantity)
--   sai số làm tròn dồn vào dòng cuối. Kiểm tra:
--   lũy kế đã phân bổ (mọi CT) <= tổng chi phí của cost_voucher.
--
-- * Ghi sổ CT mua hàng (ref_type = PURCHASE_VOUCHER, doc_no = số phiếu nhập
--   hoặc số chứng từ ghi nợ / phiếu chi):
--   Nợ debit_account (156 | 642...)  / Có credit_account (331 | 1111) : amount
--   Nợ credit_account / Có debit_account                              : discount_amount
--   Nợ vat_account (1331)            / Có credit_account              : vat_amount
--   CT chi phí tự ghi Nợ 156 (hoặc 1562) / Có 331 của NCC vận chuyển;
--   phần phân bổ chỉ làm tăng in_amount của từng mặt hàng trong sổ kho.
--
-- * Ghi sổ phiếu nhập:
--   inventory_ledger: in_quantity = main_quantity, in_amount = amount
--   general_ledger  : chỉ ghi với loại 2–5 (Nợ debit_account / Có credit_account).
--   Loại 1 không ghi GL để tránh trùng với bút toán của CT mua hàng.
--
-- ---------------------------------------------------------------------
-- NHẬP KHẨU (loại 3, 4)
-- ---------------------------------------------------------------------
-- * Chứng từ sinh ra giống loại 1 (loại 3) và loại 2 (loại 4); luôn có tab Hóa đơn.
--
-- * Thứ tự tính trên mỗi dòng (VND; tiền hàng quy đổi theo customs_exchange_rate
--   nếu có, ngược lại theo exchange_rate):
--   import_tax_base  = (amount - discount_amount) + pre_customs_cost_amount   -- giá CIF
--   import_tax_amount  = import_tax_base * import_tax_rate / 100
--   special_tax_base = import_tax_base + import_tax_amount
--   special_tax_amount = special_tax_base * special_tax_rate / 100
--   vat_base         = special_tax_base + special_tax_amount
--   vat_amount       = vat_base * vat_rate / 100
--   value_amount (Giá trị nhập kho / Tổng giá trị)
--       = (amount - discount_amount) + pre_customs_cost_amount
--       + import_tax_amount + special_tax_amount + purchase_cost_amount
--       (+ vat_amount nếu vat_offset_account không phải 1331)
--   Tổng tiền thanh toán (trả NCC nước ngoài) = Tổng tiền hàng - Tiền chiết khấu;
--   các khoản thuế nộp cho Nhà nước qua 3333/3332/33312, không nợ NCC.
--
-- * Bút toán (debit_account = TK kho ở loại 3, TK chi phí ở loại 4):
--   Nợ debit_account / Có 331 | 1111            : amount (và CK ngược lại)
--   Nợ debit_account / Có 3333                  : import_tax_amount
--   Nợ debit_account / Có 3332                  : special_tax_amount
--   Nợ vat_offset_account (1331) / Có 33312     : vat_amount
--   Phí trước hải quan & phí hàng về kho: CT chi phí tự ghi sổ; phân bổ chỉ làm
--   tăng in_amount của từng mặt hàng trên sổ kho (loại 3).
--
-- ---------------------------------------------------------------------
-- TRẢ LẠI HÀNG
-- ---------------------------------------------------------------------
-- * Chứng từ sinh ra – Hàng bán bị trả lại:
--                        Giảm trừ công nợ          Trả lại tiền mặt
--   Kiêm phiếu nhập kho  Giảm trừ CN + Phiếu nhập  Phiếu chi + Phiếu nhập
--   Không tick           Giảm trừ CN               Phiếu chi   (Lập PN sau)
--   + tab Hóa đơn. Dãy số: SALES_RETURN_DEBIT 'BTL' 4 số (BTL0856).
--
-- * Chứng từ sinh ra – Hàng mua trả lại:
--                          Giảm trừ công nợ        Thu tiền mặt
--   Trả lại hàng trong kho Phiếu xuất (loại 5)     Phiếu thu + Phiếu xuất
--   Không tick             Giảm trừ CN             Phiếu thu
--   + tab Hóa đơn (HĐ đầu ra do mình xuất trả NCC -> invoice, direction S).
--
-- * Không trả quá số đã bán/mua (kiểm tra khi lưu):
--   SELECT svl.quantity - COALESCE(SUM(srl.quantity),0)
--   FROM sales_voucher_line svl
--   LEFT JOIN sales_return_line srl ON srl.sales_voucher_line_id = svl.line_id
--   WHERE svl.line_id = ? GROUP BY svl.quantity;      -- tương tự cho hàng mua
--
-- * "Đơn giá nhập kho = Lấy từ giá xuất kho": stock_receipt_line.unit_cost
--   = stock_issue_line.main_unit_cost của dòng bán gốc
--   (sales_return_line -> sales_voucher_line -> stock_issue_line).
--
-- * Bút toán hàng bán bị trả lại (ref_type = SALES_RETURN):
--   Nợ return_account (5213) / Có credit_account (131 | 1111) : amount
--   Nợ credit_account / Có discount_account (5211)           : discount_amount
--   Nợ vat_account (33311)   / Có credit_account             : vat_amount
--   Phiếu nhập loại 3 tự ghi: Nợ 156 / Có 632 : giá vốn + sổ kho in_quantity
--
-- * Bút toán hàng mua trả lại (ref_type = PURCHASE_RETURN):
--   Nợ debit_account (331 | 1111) / Có credit_account (156) : amount
--   Nợ debit_account / Có vat_account (1331)                : vat_amount
--   Phiếu xuất loại 5: CHỈ ghi sổ kho (out_amount = amount, theo giá mua),
--   không ghi GL để tránh trùng – giống phiếu nhập loại 1 phía mua.
--
-- * Đánh số (v9): cùng doc_type (vd CASH_RECEIPT) dùng ở nhiều bảng
--   (cash_voucher, sales_voucher, purchase_return) – UNIQUE (doc_type, doc_no) chỉ có hiệu lực
--   trong từng bảng. Backend sinh số mới = prefix + (số lớn nhất trong v_voucher_list
--   cùng doc_type) + 1, và kiểm tra trùng qua v_voucher_list khi người dùng sửa tay.
--
-- * Công nợ NCC ("Xem công nợ"):
--   SELECT SUM(CASE WHEN credit_account LIKE '331%' THEN amount ELSE 0 END)
--        - SUM(CASE WHEN debit_account  LIKE '331%' THEN amount ELSE 0 END)
--   FROM general_ledger WHERE account_object_id = ? AND posting_date <= ?
-- =====================================================================
--
-- * Danh mục v6:
--   - Đơn giá bán 1/2/3, giá cố định: SELECT price FROM item_price
--     WHERE item_id = ? AND price_kind = 'SALE_1' AND unit IS NOT DISTINCT FROM ?
--   - Đơn giá mua gần nhất: dòng purchase_voucher_line mới nhất của vật tư (tính, không lưu).
--   - SL đã giao của dòng ĐĐH = SUM(sales_voucher_line.quantity) theo sales_order_line_id;
--     SL đã nhận của dòng ĐMH = SUM(purchase_voucher_line.quantity) theo purchase_order_line_id.
--   - Nhóm KH chỉ hiện nhóm group_kind = 'C'; nhóm NCC: group_kind = 'V'.
--   - Hồ sơ NV nằm ngay trên account_object (cột birth_date, id_card_no...);
--     app_user.employee_id nối tài khoản đăng nhập với NV.
--   - Tồn đầu kỳ: 1 phiếu nhập loại 0 (doc_no SDDK...), mỗi vật tư / kho / lô 1 dòng.
-- =====================================================================

-- =====================================================================
-- DANH MỤC (v10) – catalog_entry + vài danh sách còn tĩnh
-- ---------------------------------------------------------------------
-- * Danh mục người dùng tự thêm, sửa: bảng catalog_entry (xem mục A): đơn vị tính, điều khoản thanh toán,
--   khoản mục chi phí, mục thu / chi, mã thống kê, mẫu hóa đơn, hình thức thanh toán, biểu thuế TTĐB / tài nguyên,
--   nhóm KH / NCC, nhóm vật tư, cơ cấu tổ chức (department), loại TSCĐ, loại CCDC, ngân hàng, loại tiền.
--   Bảng khác lưu mã (unit, payment_term, expense_item, cash_flow_item, department, stat_code, invoice_form,
--   group_codes, category_codes, currency_code), không FK cứng.
-- * Còn tĩnh (CHECK trong bảng; frontend giữ nhãn): doc_type, reason_code (cash_voucher), purchase_goods_group (1..5),
--   mệnh giá tiền (stocktake.extra), trạng thái đơn bán / đơn mua (0 Chưa thực hiện, 1 Đang thực hiện, 2 Hoàn thành, 3 Đã hủy).
-- * Chưa có danh mục (gõ tay): loan_agreement_no, sales_contract_no, purchase_contract_no, production_order_no, project, cost_object.
-- =====================================================================
