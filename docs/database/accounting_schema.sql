-- =====================================================================
--  SCHEMA v9: DANH MỤC + BÁN HÀNG + MUA HÀNG (trong nước & nhập khẩu) + TRẢ LẠI HÀNG + PHIẾU NHẬP/XUẤT KHO + QUỸ
--  Mô phỏng màn hình kiểu MISA SME – CỬA HÀNG THỰC PHẨM TÂM AN
--  DBMS: PostgreSQL 14+  (SQL Server: BIGSERIAL -> BIGINT IDENTITY,
--        BOOLEAN -> BIT, TIMESTAMPTZ -> DATETIME2)
--
--  Thay đổi so với v1 (sales_voucher_schema.sql):
--   * customer + employee  -> gộp thành account_object (Đối tượng) vì
--     Phiếu xuất "4. Khác" chọn "Đối tượng" có thể là KH, NCC hoặc nhân viên.
--   * Phiếu xuất kho tách thành bảng riêng stock_issue / stock_issue_line,
--     dùng cho cả 4 loại. Chứng từ bán hàng "Kiêm phiếu xuất kho" sẽ sinh
--     1 dòng stock_issue (loại 1).
--   * Các cột giá vốn (tab "3. Giá vốn") chuyển từ sales_voucher_line sang
--     stock_issue_line – giá vốn thuộc về phiếu xuất, không thuộc bán hàng.
--   * general_ledger / inventory_ledger dùng (ref_type, ref_id) chung cho
--     mọi loại chứng từ thay vì FK cứng tới 1 bảng.
--
--  Thêm ở v3 (đối xứng với phía bán):
--   * purchase_voucher (+ _doc, _line)  ~ sales_voucher
--   * stock_receipt (+ _line)           ~ stock_issue
--   * purchase_invoice                  ~ sales_invoice (HĐ đầu vào)
--   * purchase_cost_link / _allocation  : tab "Chi phí" – phân bổ chi phí mua hàng
--
--  Thêm ở v4: mua hàng nhập khẩu (loại 3, 4)
--   * purchase_voucher: tờ khai hải quan, tỷ giá tính thuế, tổng thuế NK/TTĐB,
--     tổng phí trước hải quan
--   * purchase_voucher_line: giá tính thuế + % + tiền + TK cho thuế NK, TTĐB,
--     GTGT hàng NK; phí trước hải quan phân bổ
--   * purchase_cost_link.cost_kind: PRE_CUSTOMS (Phí trước hải quan) / POST
--
--  Thêm ở v5: trả lại hàng (mục L)
--   * sales_return (+ _doc, _line)    : Hàng bán bị trả lại -> stock_receipt loại 3
--   * purchase_return (+ _doc, _line) : Hàng mua trả lại    -> stock_issue loại 5 (mới)
--   * stock_receipt.return_sales_voucher_id -> sales_return_id
--
--  Thêm ở v6: danh mục từ sơ đồ MISA đã duyệt + đơn hàng, báo giá, người dùng
--   * account_object: SĐT, fax, email, website, chức danh người liên hệ
--   * account_object_group (+ _member)   : Nhóm KH / Nhóm NCC gộp chung, n-n (v8: cột group_codes)
--   * account_object_bank_account        : nhiều TK ngân hàng / đối tượng
--   * employee_profile, employee_document: hồ sơ nhân viên 1-1 (chưa làm lương;
--     phân hệ Hành chính nhân sự sau này mở rộng từ đây)
--   * app_user (role_code tĩnh)          : tài khoản đăng nhập; created_by /
--     modified_by trên mọi chứng từ trỏ tới app_user
--   * item_category (+ item_category_member): nhóm vật tư, 1 vật tư nhiều nhóm (v8: cột category_codes)
--   * item_price                         : đơn giá bán 1/2/3, giá cố định
--     (bỏ item.sale_price và item_unit_conversion.sale_price)
--   * item: TK chi phí, TK giảm giá, TK trả lại, thuế suất NK/XK, tỷ lệ CK mua
--   * warehouse.is_active
--   * quotation (+ _line); sales_order, purchase_order mở rộng (+ _line)
--   * sales_voucher_line.sales_order_line_id,
--     purchase_voucher_line.purchase_order_line_id,
--     purchase_return_line.loan_agreement_no
--   * Hóa đơn giữ 2 bảng sales_invoice / purchase_invoice (đã chọn)
--   * voucher_registry (mục N): sổ đăng ký số chứng từ chung cho mọi bảng,
--     chặn trùng số giữa các bảng, trigger tự cập nhật; view v_voucher_list
--   * Tồn kho (mục O): inventory_opening (tồn đầu kỳ), stock_issue_allocation
--     (dòng xuất trừ vào phiếu nhập / lô – thay stock_issue_line.offset_doc_no),
--     inventory_balance (tồn hiện tại, trigger từ sổ kho), các view cho tab Kho -> Tồn kho.
--     Cho phép xuất âm (hàng đang về vẫn lập phiếu xuất); phần chưa trừ vào phiếu nhập
--     hiện ở v_issue_pending_allocation.
--   * item: min_stock_quantity, expiry_warning_days, image_path
--
--  v9: quỹ / thu chi (đã duyệt) – 38 thành 40 bảng
--   * Bỏ voucher_sequence, voucher_registry (+ trigger fn_voucher_registry_sync).
--     Số chứng từ nằm trên từng phiếu (doc_type, doc_no); số mới do backend sinh
--     (prefix + số lớn nhất + 1). Danh sách chứng từ chung: view v_voucher_list (UNION).
--   * Thêm fund_account: quỹ tiền mặt + TK ngân hàng của cửa hàng (thay cột chữ bank_account_no).
--     sales_voucher / purchase_voucher: bank_account_no -> fund_id;
--     sales_return / purchase_return: thêm fund_id (khi trả / nhận tiền ngay).
--     general_ledger: thêm debit_fund_id, credit_fund_id (bên Nợ / Có là TK tiền của quỹ nào).
--   * Thêm cash_voucher (+ _line): Phiếu thu, Phiếu chi, Thu tiền KH, Trả tiền NCC,
--     Nộp thuế, Nộp bảo hiểm, Trả lương; tab Thuế của phiếu chi nằm trên dòng.
--   * Thêm cash_count: Kiểm kê quỹ (mệnh giá, thành viên lưu JSON).
--   * Giữ item_unit_conversion.
--
--  v8: bỏ bảng cho dữ liệu tĩnh (đã duyệt) – 59 còn 38 bảng
--   Quy tắc: thuộc tính cố định, không phát sinh thêm, ít trường, không cần liên kết
--   -> không tạo bảng; cột lưu thẳng mã, frontend giữ danh sách để chọn
--   (xem mục DANH SÁCH TĨNH cuối file).
--   * Bỏ bảng currency, invoice_template, app_role, cash_flow_item, unit,
--     payment_term, expense_item. Giữ account.
--   * Cột đổi tên theo giá trị lưu: unit_id -> unit, main_unit_id -> main_unit,
--     payment_term_id -> payment_term, default_payment_term_id -> default_payment_term,
--     expense_item_id -> expense_item, cash_flow_item_id -> cash_flow_item,
--     app_user.role_id -> role_code. currency_code, invoice_form giữ tên, bỏ FK.
--   * voucher_sequence giữ bảng (bộ đếm số); bỏ FK từ cột doc_type (đã có CHECK).
--   * Bỏ tiếp bảng department, project, cost_object, stat_code, bank_account,
--     loan_agreement, sales_contract, purchase_contract, production_order:
--       department_id -> department, project_id -> project, cost_object_id -> cost_object,
--       stat_code_id -> stat_code, bank_account_id -> bank_account_no,
--       loan_agreement_id -> loan_agreement_no, sales_contract_id -> sales_contract_no,
--       purchase_contract_id -> purchase_contract_no, production_order_id -> production_order_no
--   * Bỏ hẳn vehicle và cột stock_issue.vehicle_id (phần mềm không dùng).
--   * Bỏ account_object_group (+ _member), item_category (+ _member):
--     thay bằng cột mảng account_object.group_codes, item.category_codes.
--
--  v7: gọn lại từ 69 còn 59 bảng (đã duyệt)
--   * Gộp 6 bảng 1-1 vào bảng cha:
--       sales_voucher_doc -> sales_voucher, purchase_voucher_doc -> purchase_voucher,
--       sales_return_doc -> sales_return, purchase_return_doc -> purchase_return
--         (cột doc_type, doc_no, posting_date, doc_date... của chứng từ tiền;
--          NULL cả cụm khi nghiệp vụ không sinh chứng từ tiền)
--       employee_profile -> account_object (cột hồ sơ NV, chỉ có khi is_employee)
--       stock_issue_transfer -> stock_issue (cột vận chuyển nội bộ, chỉ có ở loại 3)
--   * Bỏ sales_voucher_source (dòng chứng từ đã trỏ tới dòng ĐĐH / báo giá) và task_reminder.
--   * inventory_balance: bỏ bảng + trigger, thay bằng view v_inventory_balance.
--   * inventory_opening -> stock_receipt loại 0 "Tồn đầu kỳ" (+ stock_receipt_line);
--     stock_issue_allocation chỉ còn trỏ tới stock_receipt_line.
--   * Giữ nguyên toàn bộ danh mục.
-- =====================================================================

BEGIN;

-- =====================================================================
-- A. DANH MỤC
-- =====================================================================


CREATE TABLE account (                                -- Hệ thống tài khoản
    account_no      VARCHAR(20) PRIMARY KEY,          -- 131, 1111, 156, 152, 632, 621, 627, 642, 1368, 811...
    account_name    VARCHAR(255) NOT NULL,
    parent_no       VARCHAR(20) REFERENCES account(account_no),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE branch (                                 -- Chi nhánh (Nhập tại chi nhánh)
    branch_id       BIGSERIAL PRIMARY KEY,
    branch_code     VARCHAR(50)  NOT NULL UNIQUE,
    branch_name     VARCHAR(255) NOT NULL,
    tax_code        VARCHAR(20),                      -- Mã số thuế CN
    address         VARCHAR(500)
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
    nationality     VARCHAR(100),                     -- Quốc tịch
    tax_deduction_start_date DATE,                    -- Thời điểm tính giảm trừ
    group_codes     VARCHAR(50)[] NOT NULL DEFAULT '{}',  -- Nhóm KH / NCC (mã, danh sách tĩnh), 1 đối tượng nhiều nhóm
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT ck_object_kind CHECK (is_customer OR is_vendor OR is_employee),
    CONSTRAINT ck_employee_fields CHECK (is_employee OR num_nonnulls(birth_date, id_card_no,
        id_card_issue_date, id_card_issue_place, job_title, nationality, tax_deduction_start_date) = 0)
);

CREATE INDEX ix_ao_groups ON account_object USING GIN (group_codes);

CREATE TABLE account_object_delivery_address (       -- Địa điểm giao hàng (tab Khác)
    delivery_address_id BIGSERIAL PRIMARY KEY,
    account_object_id BIGINT NOT NULL REFERENCES account_object(account_object_id) ON DELETE CASCADE,
    address         VARCHAR(500) NOT NULL,
    is_default      BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE account_object_bank_account (            -- TK ngân hàng của KH / NCC / NV
    object_bank_account_id BIGSERIAL PRIMARY KEY,
    account_object_id BIGINT NOT NULL REFERENCES account_object(account_object_id) ON DELETE CASCADE,
    account_number  VARCHAR(50)  NOT NULL,            -- Số tài khoản
    bank_name       VARCHAR(255) NOT NULL,            -- Tên ngân hàng
    bank_branch     VARCHAR(255),                     -- Chi nhánh
    province        VARCHAR(100),                     -- Tỉnh/TP của ngân hàng
    is_default      BOOLEAN NOT NULL DEFAULT FALSE,
    CONSTRAINT uq_aoba UNIQUE (account_object_id, account_number)
);
CREATE UNIQUE INDEX uq_aoba_default ON account_object_bank_account(account_object_id) WHERE is_default;

CREATE TABLE employee_document (                      -- Giấy tờ, ảnh đính kèm của NV
    document_id     BIGSERIAL PRIMARY KEY,
    account_object_id BIGINT NOT NULL REFERENCES account_object(account_object_id) ON DELETE CASCADE,
    document_type   VARCHAR(50) NOT NULL,             -- CCCD mặt trước/sau, ảnh thẻ, hợp đồng...
    file_path       VARCHAR(1000) NOT NULL,           -- đường dẫn file lưu ngoài DB
    note            VARCHAR(500),
    uploaded_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_empdoc_emp ON employee_document(account_object_id);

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
    branch_id       BIGINT REFERENCES branch(branch_id),                  -- Chi nhánh
    role_code       VARCHAR(20) NOT NULL DEFAULT 'SALES'                  -- Vai trò (danh sách tĩnh)
                    CHECK (role_code IN ('ADMIN','ACCOUNTANT','WAREHOUSE','SALES','PURCHASING')),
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
    branch_id       BIGINT REFERENCES branch(branch_id),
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
    status          SMALLINT NOT NULL DEFAULT 0,      -- tạm: 0 Mới, 1 Đã gửi, 2 KH đồng ý, 3 Từ chối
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
-- CASH: quỹ tiền mặt (TK 1111), thường 1 quỹ / loại tiền / chi nhánh.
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
    branch_id       BIGINT REFERENCES branch(branch_id),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT ck_fund_bank CHECK (
        (fund_type = 'BANK' AND bank_account_number IS NOT NULL)
     OR (fund_type = 'CASH' AND bank_account_number IS NULL AND bank_name IS NULL AND bank_branch IS NULL))
);
CREATE UNIQUE INDEX uq_fund_bank_no ON fund_account(bank_account_number) WHERE bank_account_number IS NOT NULL;


-- =====================================================================
-- C. HÓA ĐƠN ĐẦU RA  (do mình phát hành)
--    Gồm HĐ bán hàng và HĐ xuất trả lại hàng cho NCC (CT trả lại hàng mua).
-- =====================================================================

CREATE TABLE sales_invoice (
    invoice_id      BIGSERIAL PRIMARY KEY,
    invoice_form    VARCHAR(20),                      -- Mẫu số
    invoice_series  VARCHAR(20),                      -- Ký hiệu
    invoice_no      VARCHAR(20),
    invoice_date    DATE,
    account_object_id BIGINT REFERENCES account_object(account_object_id),
    buyer_name      VARCHAR(255),
    tax_code        VARCHAR(20),
    address         VARCHAR(500),
    payment_method_text VARCHAR(50),                  -- Hình thức TT: TM, CK, TM/CK
    buyer_bank_account VARCHAR(100),                  -- TK ngân hàng của bên mua
    status          SMALLINT NOT NULL DEFAULT 0,      -- 0 Nháp, 1 Đã phát hành, 2 Hủy, 3 Thay thế/điều chỉnh
    total_amount    NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_discount  NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_vat       NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_payment   NUMERIC(18,2) NOT NULL DEFAULT 0,
    created_by      BIGINT REFERENCES app_user(user_id),     -- Người lập
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    modified_by     BIGINT REFERENCES app_user(user_id),     -- Người sửa
    modified_at     TIMESTAMPTZ,
    UNIQUE (invoice_form, invoice_series, invoice_no)
);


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
    invoice_id      BIGINT REFERENCES sales_invoice(invoice_id),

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
--    1 Bán hàng | 2 Sản xuất | 3 Xuất hàng cho chi nhánh khác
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

    -- Riêng loại 3: PHIẾU XUẤT KHO KIÊM VẬN CHUYỂN NỘI BỘ (trước v7 là bảng stock_issue_transfer)
    dispatch_order_no   VARCHAR(50),                  -- Lệnh điều động số
    dispatch_order_date DATE,                         -- Ngày
    dispatch_by         VARCHAR(255),                 -- Của
    purpose             VARCHAR(500),                 -- Về việc
    transporter_id  BIGINT REFERENCES account_object(account_object_id),  -- Người vận chuyển
    transporter_name VARCHAR(255),
    transport_contract_no VARCHAR(50),                -- Hợp đồng số
    from_warehouse_id BIGINT REFERENCES warehouse(warehouse_id),         -- Xuất tại kho
    from_address    VARCHAR(500),                                        -- Đc kho xuất
    to_branch_id    BIGINT REFERENCES branch(branch_id),                 -- Nhập tại chi nhánh
    to_branch_name  VARCHAR(255),
    to_branch_tax_code VARCHAR(20),                                      -- Mã số thuế CN
    to_warehouse_id BIGINT REFERENCES warehouse(warehouse_id),           -- Nhập tại kho
    to_address      VARCHAR(500),                                        -- Đc kho nhập
    invoice_form    VARCHAR(20),                      -- Mẫu số 04HGDL3/001 (PXK kiêm VCNB là HĐĐT)
    invoice_series  VARCHAR(20),                      -- Ký hiệu
    einvoice_status SMALLINT CHECK (einvoice_status IN (0,1,2)), -- 0 Chưa phát hành, 1 Đã phát hành, 2 Hủy
    einvoice_no     VARCHAR(20),                      -- số do hệ thống HĐĐT cấp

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
    CONSTRAINT ck_si_transfer  CHECK (issue_type <> 3 OR (account_object_id IS NULL
        AND from_warehouse_id IS NOT NULL AND to_branch_id IS NOT NULL AND einvoice_status IS NOT NULL)),
    CONSTRAINT ck_si_transfer_only CHECK (issue_type = 3 OR num_nonnulls(dispatch_order_no,
        dispatch_order_date, dispatch_by, purpose, transporter_id, transporter_name,
        transport_contract_no, from_warehouse_id, from_address, to_branch_id,
        to_branch_name, to_branch_tax_code, to_warehouse_id, to_address, invoice_form,
        invoice_series, einvoice_status, einvoice_no) = 0),
    CONSTRAINT ck_si_transfer_wh CHECK (to_warehouse_id IS NULL OR to_warehouse_id <> from_warehouse_id),
    CONSTRAINT uq_si_einvoice UNIQUE (invoice_form, invoice_series, einvoice_no),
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

    -- chỉ loại 3: giá bán nội bộ in trên PXK kiêm VCNB
    transfer_unit_price NUMERIC(18,4),                              -- Đơn giá bán
    transfer_amount NUMERIC(18,2),                                  -- Thành tiền (giá bán)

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


-- =====================================================================
-- G. HÓA ĐƠN ĐẦU VÀO  (tab "Hóa đơn" trên CT mua hàng / nút "Nhận HĐ")
--    Gồm cả HĐ trả lại hàng do khách hàng xuất (tab Hóa đơn của CT hàng bán bị trả lại).
--    1 hóa đơn có thể được nhận cho nhiều CT mua hàng (nhận HĐ sau, gộp HĐ)
-- =====================================================================

CREATE TABLE purchase_invoice (
    purchase_invoice_id BIGSERIAL PRIMARY KEY,
    account_object_id BIGINT REFERENCES account_object(account_object_id),  -- Nhà cung cấp
    vendor_name     VARCHAR(255),
    address         VARCHAR(500),                     -- Địa chỉ
    tax_code        VARCHAR(20),                      -- Mã số thuế
    invoice_form    VARCHAR(20),                                         -- Mẫu số HĐ (danh sách tĩnh)
    invoice_series  VARCHAR(20),                      -- Ký hiệu HĐ
    invoice_no      VARCHAR(20) NOT NULL,             -- Số hóa đơn
    invoice_date    DATE NOT NULL,                    -- Ngày hóa đơn
    reference_note  VARCHAR(500),                     -- Tham chiếu
    total_amount    NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_vat       NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_payment   NUMERIC(18,2) NOT NULL DEFAULT 0,
    created_by      BIGINT REFERENCES app_user(user_id),     -- Người lập
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    modified_by     BIGINT REFERENCES app_user(user_id),     -- Người sửa
    modified_at     TIMESTAMPTZ,
    CONSTRAINT uq_purchase_invoice UNIQUE (tax_code, invoice_series, invoice_no)   -- chặn nhập trùng HĐ
);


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
    purchase_invoice_id BIGINT REFERENCES purchase_invoice(purchase_invoice_id),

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

CREATE TABLE purchase_cost_allocation (
    link_id         BIGINT NOT NULL REFERENCES purchase_cost_link(link_id) ON DELETE CASCADE,
    line_id         BIGINT NOT NULL REFERENCES purchase_voucher_line(line_id) ON DELETE CASCADE,
    amount          NUMERIC(18,2) NOT NULL CHECK (amount >= 0),
    PRIMARY KEY (link_id, line_id)
);


-- =====================================================================
-- K. PHIẾU NHẬP KHO  (đối xứng với stock_issue)
--    0 Tồn đầu kỳ (v7, thay bảng inventory_opening) – nhập 1 lần khi bắt đầu dùng phần mềm,
--      số SDDK...; chỉ ghi sổ kho, số dư TK 156 ghi riêng ở phần số dư tài khoản
--    1 Mua hàng                 – sinh từ CT mua loại 1 hoặc 3 (trong nước / nhập khẩu)
--    2 Thành phẩm sản xuất
--    3 Hàng bán bị trả lại      – sinh từ CT hàng bán bị trả lại (tick "Kiêm phiếu nhập kho"
--                                 hoặc nút "Lập PN" sau)  NK020892
--    4 Nhập từ chi nhánh khác   – nhận hàng của PXK kiêm VCNB (stock_issue loại 3)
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
    -- 1 PXK kiêm VCNB chỉ được nhập 1 lần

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
    sales_invoice_id BIGINT REFERENCES sales_invoice(invoice_id),          -- HĐ bán bị trả lại
    return_invoice_id BIGINT REFERENCES purchase_invoice(purchase_invoice_id),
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
    CONSTRAINT ck_sret_fund CHECK ((doc_type = 'CASH_PAYMENT') = (fund_id IS NOT NULL)),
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
    sales_invoice_id BIGINT REFERENCES sales_invoice(invoice_id),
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
    CONSTRAINT ck_pret_fund CHECK ((doc_type = 'CASH_RECEIPT') = (fund_id IS NOT NULL)),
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
-- M. SỔ SÁCH – sinh khi Ghi sổ, xóa khi Bỏ ghi
--    ref_type: SALES_VOUCHER | STOCK_ISSUE | PURCHASE_VOUCHER | STOCK_RECEIPT
--              | SALES_RETURN | PURCHASE_RETURN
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
    branch_id       BIGINT REFERENCES branch(branch_id),
    debit_fund_id   BIGINT REFERENCES fund_account(fund_id),   -- bên Nợ là TK tiền (111x/112x) của quỹ nào
    credit_fund_id  BIGINT REFERENCES fund_account(fund_id)    -- bên Có là TK tiền của quỹ nào
);
CREATE INDEX ix_gl_dfund ON general_ledger(debit_fund_id, posting_date) WHERE debit_fund_id IS NOT NULL;
CREATE INDEX ix_gl_cfund ON general_ledger(credit_fund_id, posting_date) WHERE credit_fund_id IS NOT NULL;
CREATE INDEX ix_gl_ref      ON general_ledger(ref_type, ref_id);
CREATE INDEX ix_gl_debit    ON general_ledger(debit_account, posting_date);
CREATE INDEX ix_gl_credit   ON general_ledger(credit_account, posting_date);
CREATE INDEX ix_gl_object   ON general_ledger(account_object_id, posting_date) WHERE account_object_id IS NOT NULL;

CREATE TABLE inventory_ledger (                       -- Sổ kho
    inv_id          BIGSERIAL PRIMARY KEY,
    ref_type        VARCHAR(30) NOT NULL,
    ref_id          BIGINT NOT NULL,
    ref_line_id     BIGINT NOT NULL,
    posting_date    DATE NOT NULL,
    doc_no          VARCHAR(50) NOT NULL,
    warehouse_id    BIGINT NOT NULL REFERENCES warehouse(warehouse_id),
    item_id         BIGINT NOT NULL REFERENCES item(item_id),
    lot_no          VARCHAR(100),
    expiry_date     DATE,
    in_quantity     NUMERIC(18,4) NOT NULL DEFAULT 0, -- theo ĐVC
    out_quantity    NUMERIC(18,4) NOT NULL DEFAULT 0,
    in_amount       NUMERIC(18,2) NOT NULL DEFAULT 0,
    out_amount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    debit_account   VARCHAR(20) REFERENCES account(account_no),
    credit_account  VARCHAR(20) REFERENCES account(account_no)
);
CREATE INDEX ix_inv_ref  ON inventory_ledger(ref_type, ref_id);
CREATE INDEX ix_inv_item ON inventory_ledger(item_id, warehouse_id, posting_date);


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
--   Xử lý chênh lệch kiểm kê quỹ          -> cash_count.adjust_voucher_id
-- Thu / chi tiền ngay khi bán, mua, trả lại hàng vẫn nằm trên chứng từ đó (doc_type CASH_*).
-- BANK_RECEIPT / BANK_PAYMENT: khi chọn "Tiền gửi" ở màn Thu tiền KH / Trả tiền NCC
-- (màn Ngân hàng chưa có ảnh – dùng chung trường).
CREATE TABLE cash_voucher (
    cash_voucher_id BIGSERIAL PRIMARY KEY,
    doc_type        VARCHAR(25) NOT NULL
                    CHECK (doc_type IN ('CASH_RECEIPT','CASH_PAYMENT','BANK_RECEIPT','BANK_PAYMENT')),
                    -- Phiếu thu PT | Phiếu chi PC | Thu tiền gửi | Chi tiền gửi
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
             'VENDOR_PAYMENT','TAX_PAYMENT','INSURANCE_PAYMENT','SALARY_PAYMENT')))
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

-- Kiểm kê quỹ: 1 biên bản / lần kiểm. Mệnh giá (cố định) và thành viên tham gia lưu JSON:
--   denominations = [{"denomination":500000,"quantity":10,"amount":5000000,"note":""}, ...]
--   members       = [{"full_name":"...","job_title":"Thủ quỹ","representative":"..."}, ...]
CREATE TABLE cash_count (
    cash_count_id   BIGSERIAL PRIMARY KEY,
    doc_no          VARCHAR(50) NOT NULL UNIQUE,      -- Biên bản số KKQ00006
    count_date      DATE NOT NULL,                    -- Ngày
    count_time      TIME,                             -- Giờ
    count_to_date   DATE NOT NULL,                    -- Kiểm kê đến ngày
    fund_id         BIGINT NOT NULL REFERENCES fund_account(fund_id),
    currency_code   VARCHAR(3) NOT NULL DEFAULT 'VND' CHECK (currency_code ~ '^[A-Z]{3}$'),
    purpose         VARCHAR(500),                     -- Mục đích
    reference_note  VARCHAR(500),                     -- Tham chiếu
    book_balance    NUMERIC(18,2) NOT NULL,           -- I. Số dư theo sổ kế toán (chốt lúc kiểm)
    actual_amount   NUMERIC(18,2) NOT NULL DEFAULT 0, -- II. Số kiểm kê thực tế (= tổng denominations)
    difference      NUMERIC(18,2) GENERATED ALWAYS AS (book_balance - actual_amount) STORED, -- III. Chênh lệch
    denominations   JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(denominations) = 'array'),
    members         JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(members) = 'array'),
    reason          VARCHAR(500),                     -- Kết quả xử lý: Lý do
    conclusion      VARCHAR(500),                     -- Kết luận
    is_resolved     BOOLEAN NOT NULL DEFAULT FALSE,   -- Đã xử lý chênh lệch
    adjust_voucher_id BIGINT REFERENCES cash_voucher(cash_voucher_id), -- phiếu thu/chi xử lý chênh lệch
    created_by      BIGINT REFERENCES app_user(user_id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    modified_by     BIGINT REFERENCES app_user(user_id),
    modified_at     TIMESTAMPTZ,
    CONSTRAINT ck_cc_date CHECK (count_date >= count_to_date),
    CONSTRAINT ck_cc_adjust CHECK (adjust_voucher_id IS NULL OR is_resolved)
);
CREATE INDEX ix_cc_fund ON cash_count(fund_id, count_to_date);

-- Tồn quỹ / số dư từng TK ngân hàng ("Tồn quỹ đến hiện tại"):
CREATE VIEW v_fund_balance AS
SELECT f.fund_id, f.fund_code, f.fund_name, f.fund_type, f.account_no, f.currency_code,
       COALESCE((SELECT SUM(amount) FROM general_ledger g WHERE g.debit_fund_id  = f.fund_id), 0)
     - COALESCE((SELECT SUM(amount) FROM general_ledger g WHERE g.credit_fund_id = f.fund_id), 0) AS balance
FROM fund_account f;
-- Số dư đến ngày (kiểm kê quỹ, sổ quỹ): thêm điều kiện g.posting_date <= ?.

-- Chứng từ công nợ còn phải thu / phải trả (lưới "Chứng từ công nợ" của màn Thu tiền KH / Trả tiền NCC):
CREATE VIEW v_receivable_outstanding AS
SELECT sv.sales_voucher_id, sv.account_object_id, sv.doc_no, sv.doc_date, sv.due_date, sv.employee_id,
       sv.total_payment AS debt_amount,
       COALESCE(SUM(l.amount + l.discount_amount), 0) AS settled_amount,
       sv.total_payment - COALESCE(SUM(l.amount + l.discount_amount), 0) AS remaining_amount
FROM sales_voucher sv
LEFT JOIN cash_voucher_line l ON l.settle_sales_voucher_id = sv.sales_voucher_id
WHERE sv.payment_status = 'UNPAID'
GROUP BY sv.sales_voucher_id;

CREATE VIEW v_payable_outstanding AS
SELECT pv.purchase_voucher_id, pv.account_object_id, pv.doc_no, pv.doc_date, pv.due_date, pv.employee_id,
       pv.total_payment AS debt_amount,
       COALESCE(SUM(l.amount + l.discount_amount), 0) AS settled_amount,
       pv.total_payment - COALESCE(SUM(l.amount + l.discount_amount), 0) AS remaining_amount
FROM purchase_voucher pv
LEFT JOIN cash_voucher_line l ON l.settle_purchase_voucher_id = pv.purchase_voucher_id
WHERE pv.payment_status = 'UNPAID'
GROUP BY pv.purchase_voucher_id;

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
SELECT 'cash_count', cash_count_id, 'CASH_COUNT', doc_no, count_date, NULL, purpose,
       NULL, actual_amount, NULL, fund_id, NULL
FROM cash_count;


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

-- O3. Tồn hiện tại theo kho / vật tư / lô – view tính từ sổ kho (v7, thay bảng inventory_balance).
--     lot_no = '' khi không quản lý lô. Lô đã hết (SL = 0 và tiền = 0) không hiện.
--     Khi dữ liệu lớn có thể đổi thành MATERIALIZED VIEW mà không đổi chỗ dùng.
CREATE VIEW v_inventory_balance AS
SELECT warehouse_id, item_id, COALESCE(lot_no, '') AS lot_no,
       SUM(in_quantity - out_quantity) AS quantity,       -- được phép âm
       SUM(in_amount - out_amount)     AS amount,
       MAX(posting_date)               AS last_movement_date
FROM inventory_ledger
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

COMMIT;

-- =====================================================================
-- GHI CHÚ NGHIỆP VỤ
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
--   3 Chi nhánh (cột dispatch_*, transporter_*, to_*) 1368 / 156 – chi nhánh nhận lập phiếu nhập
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
--   purchase_cost_amount = SUM(purchase_cost_allocation.amount) của dòng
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
--   + tab Hóa đơn (HĐ đầu ra do mình xuất trả NCC -> sales_invoice).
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
-- DANH SÁCH TĨNH (v8) – frontend giữ danh sách, DB chỉ lưu mã
-- ---------------------------------------------------------------------
-- * currency_code : mã ISO 4217 – VND (mặc định), USD, EUR, CNY, JPY...
--                   DB kiểm tra định dạng 3 chữ in hoa.
-- * unit / main_unit (ĐVT): Kg, Gam, Thùng, Hộp, Gói, Chai, Lốc, Túi, Cái...
--                   item_unit_conversion vẫn là bảng (tỷ lệ quy đổi riêng từng vật tư).
-- * payment_term  : Thanh toán ngay | 7 ngày | 15 ngày | 30 ngày | 45 ngày...
--                   Số ngày nợ vẫn lưu ở due_days / due_date trên chứng từ.
-- * expense_item  : khoản mục chi phí – Lương, Vận chuyển, Thuê mặt bằng, Điện nước...
-- * cash_flow_item: mục thu/chi – Thu bán hàng, Chi mua hàng, Chi lương...
-- * invoice_form  : mẫu số HĐ – 1 (HĐ GTGT), 2 (HĐ bán hàng), 6 (PXK kiêm VCNB)...
-- * role_code     : ADMIN Quản trị | ACCOUNTANT Kế toán | WAREHOUSE Thủ kho |
--                   SALES Bán hàng | PURCHASING Mua hàng   (DB có CHECK)
-- * doc_type      : các loại chứng từ (CHECK trên từng bảng); số mới do backend sinh
--                   (prefix PT, PC, XK, NK... + số lớn nhất + 1).
-- * reason_code (cash_voucher – Lý do nộp / Lý do chi):
--     Phiếu thu: BANK_WITHDRAWAL Rút tiền gửi về nộp quỹ | VAT_REFUND Thu hoàn thuế GTGT |
--                ADVANCE_RETURN Thu hoàn ứng | OTHER_RECEIPT Thu khác |
--                CUSTOMER_PAYMENT Thu tiền khách hàng (màn Thu tiền KH / hàng loạt)
--     Phiếu chi: EMPLOYEE_ADVANCE Tạm ứng cho nhân viên | BANK_DEPOSIT Gửi tiền vào ngân hàng |
--                OTHER_PAYMENT Chi khác | CIT_PROVISIONAL Thuế TNDN tạm tính |
--                VENDOR_PAYMENT Trả tiền NCC | TAX_PAYMENT Nộp thuế |
--                INSURANCE_PAYMENT Nộp bảo hiểm | SALARY_PAYMENT Trả lương   (DB có CHECK)
-- * purchase_goods_group (Nhóm HHDV mua vào, tab Thuế phiếu chi): 1..5 theo tờ khai GTGT.
-- * cash_count.denominations: mệnh giá 1.000 ... 500.000 (frontend giữ danh sách).
-- * department    : đơn vị / bộ phận (mã) – Bán hàng, Kho, Kế toán...
-- * project, cost_object, stat_code: công trình, đối tượng THCP, mã thống kê (mã).
-- * group_codes   : mã nhóm KH / NCC (mảng) – vd {SI, LE}; frontend giữ danh sách nhóm
--                   (mã, tên, loại KH/NCC, nhóm cha).
-- * category_codes: mã nhóm VTHH (mảng) – vd {KHO, NS}; frontend giữ danh sách nhóm.
-- * loan_agreement_no, sales_contract_no, purchase_contract_no, production_order_no:
--                   số khế ước / hợp đồng / lệnh sản xuất, nhập tay.
-- =====================================================================
