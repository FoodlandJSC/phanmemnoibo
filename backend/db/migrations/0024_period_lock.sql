-- Khóa sổ: chứng từ có ngày hạch toán từ ngày khóa trở về trước không thêm, sửa, xóa được.
-- Ngày khóa lưu ở app_setting (key 'lock_date', chuỗi yyyy-mm-dd; không có hoặc rỗng = chưa khóa). Không thêm bảng, cột.
-- Chặn ở CSDL để mọi đường ghi (API, nhập Excel, tập lệnh) đều bị chặn như nhau; lỗi trả về là câu tiếng Việt (mã P0001).

CREATE FUNCTION period_lock_date() RETURNS date
LANGUAGE sql STABLE AS $$
    SELECT NULLIF(setting_value #>> '{}', '')::date FROM app_setting WHERE setting_key = 'lock_date'
$$;

-- Tham số đầu tiên của trigger: tên cột ngày của bảng.
CREATE FUNCTION trg_period_lock() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    locked date := period_lock_date();
    col    text := TG_ARGV[0];
    d      date;
BEGIN
    IF locked IS NOT NULL THEN
        IF TG_OP <> 'INSERT' THEN
            d := (to_jsonb(OLD) ->> col)::date;
            IF d <= locked THEN
                RAISE EXCEPTION 'Đã khóa sổ đến ngày %. Không thêm, sửa, xóa được chứng từ có ngày hạch toán từ ngày này trở về trước.', to_char(locked, 'DD/MM/YYYY');
            END IF;
        END IF;
        IF TG_OP <> 'DELETE' THEN
            d := (to_jsonb(NEW) ->> col)::date;
            IF d <= locked THEN
                RAISE EXCEPTION 'Đã khóa sổ đến ngày %. Không thêm, sửa, xóa được chứng từ có ngày hạch toán từ ngày này trở về trước.', to_char(locked, 'DD/MM/YYYY');
            END IF;
        END IF;
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_lock_sales_voucher    BEFORE INSERT OR UPDATE OR DELETE ON sales_voucher            FOR EACH ROW EXECUTE FUNCTION trg_period_lock('posting_date');
CREATE TRIGGER trg_lock_purchase_voucher BEFORE INSERT OR UPDATE OR DELETE ON purchase_voucher         FOR EACH ROW EXECUTE FUNCTION trg_period_lock('posting_date');
CREATE TRIGGER trg_lock_sales_return     BEFORE INSERT OR UPDATE OR DELETE ON sales_return            FOR EACH ROW EXECUTE FUNCTION trg_period_lock('posting_date');
CREATE TRIGGER trg_lock_purchase_return  BEFORE INSERT OR UPDATE OR DELETE ON purchase_return         FOR EACH ROW EXECUTE FUNCTION trg_period_lock('posting_date');
CREATE TRIGGER trg_lock_stock_receipt    BEFORE INSERT OR UPDATE OR DELETE ON stock_receipt           FOR EACH ROW EXECUTE FUNCTION trg_period_lock('posting_date');
CREATE TRIGGER trg_lock_stock_issue      BEFORE INSERT OR UPDATE OR DELETE ON stock_issue             FOR EACH ROW EXECUTE FUNCTION trg_period_lock('posting_date');
CREATE TRIGGER trg_lock_cash_voucher     BEFORE INSERT OR UPDATE OR DELETE ON cash_voucher            FOR EACH ROW EXECUTE FUNCTION trg_period_lock('posting_date');
CREATE TRIGGER trg_lock_tool_allocation  BEFORE INSERT OR UPDATE OR DELETE ON tool_allocation_voucher FOR EACH ROW EXECUTE FUNCTION trg_period_lock('posting_date');
CREATE TRIGGER trg_lock_tool_decrease    BEFORE INSERT OR UPDATE OR DELETE ON tool_decrease           FOR EACH ROW EXECUTE FUNCTION trg_period_lock('doc_date');
CREATE TRIGGER trg_lock_debt_netting     BEFORE INSERT OR UPDATE OR DELETE ON debt_netting            FOR EACH ROW EXECUTE FUNCTION trg_period_lock('doc_date');
CREATE TRIGGER trg_lock_debt_offset      BEFORE INSERT OR UPDATE OR DELETE ON debt_offset             FOR EACH ROW EXECUTE FUNCTION trg_period_lock('offset_date');
-- Sổ cái: chặn cả bút toán sinh ra từ chứng từ khác (vd. giá vốn).
CREATE TRIGGER trg_lock_general_ledger   BEFORE INSERT OR UPDATE OR DELETE ON general_ledger          FOR EACH ROW EXECUTE FUNCTION trg_period_lock('posting_date');

-- Ngày bắt đầu dùng phần mềm = ngày của số dư đầu kỳ (tồn kho, công nợ). Trước đây suy từ năm hiện tại nên sang năm mới sẽ lệch.
-- Mặc định 31/12 năm trước lúc cập nhật CSDL; quản trị viên sửa ở Hệ thống → Khóa sổ.
INSERT INTO app_setting (setting_key, setting_value)
VALUES ('opening_date', to_jsonb(to_char(date_trunc('year', CURRENT_DATE) - INTERVAL '1 day', 'YYYY-MM-DD')))
ON CONFLICT (setting_key) DO NOTHING;
