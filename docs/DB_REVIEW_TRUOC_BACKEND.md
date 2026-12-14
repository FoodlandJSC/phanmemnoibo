# Rà soát CSDL trước khi viết Backend (14/12/2026)

> Trạng thái: **người dùng đồng ý làm theo đề xuất (14/12/2026, "cứ làm theo bạn đi")**. Đã áp dụng vào `docs/database/accounting_schema_v10.sql`; v9 giữ nguyên để đối chiếu. Chưa sửa FSD, `CHANGES_FSD_DB.md`, ERD artifact v9. Các mục A, B bên dưới do tôi chọn mặc định, xem "Kết quả áp dụng".
> Căn cứ: SQL v9 (40 bảng), `CHANGES_FSD_DB.md`, mục "Khi làm BE" trong `HANDOVER.md`, mô hình dữ liệu FE ở `packages/shared/src`.

## 1. Kết luận ngắn

- SQL v8 đã gọn xuống 38 bảng bằng cách coi danh mục nhỏ là "danh sách tĩnh trên FE". **FE nay làm ngược lại**: người dùng tự thêm, sửa, xóa các danh mục đó. Nếu áp từng mục "cần bảng mới" trong HANDOVER theo đúng nghĩa đen, CSDL sẽ thành **khoảng 85 bảng**.
- Đề xuất: gom danh mục nhỏ vào **một bảng dùng chung**, gom các bảng con chỉ đọc kèm bảng cha thành JSONB, bỏ phần không còn dùng. Kết quả **khoảng 45 đến 46 bảng** (so với 85), bỏ được các quan hệ ở phía đối tượng, hóa đơn, kho, chi nhánh (số đường nối toàn bộ xem mục "Kết quả áp dụng": không giảm so với v9 vì phân hệ mới thêm khóa ngoại).
- Số bảng tuyệt đối vẫn cao hơn v9 (40 → 46) vì FE đã thêm phân hệ v9 không có: CCDC, vai trò, nhật ký, số dư đầu kỳ, kiểm kê hàng hóa.

## 2. Bỏ được vì FE không còn cần

| # | Bỏ | Lý do (nguồn) | Ảnh hưởng |
|---|---|---|---|
| 1 | Bảng `branch` + cột `branch_id` (app_user, warehouse) | Công ty không có chi nhánh (HANDOVER mục Chuyển kho; báo cáo đối chiếu chi nhánh luôn trống) | -1 bảng, 2 FK |
| 2 | Phiếu xuất **loại 3** (xuất chi nhánh) và phiếu nhập **loại 4**: các cột `dispatch_*`, `transporter_*`, `to_*`, ràng buộc `ck_si_transfer` | Chuyển kho nay **một bước giữa hai kho** (HANDOVER), không chi nhánh, không hóa đơn điện tử | ~10 cột, 1 CHECK. Chuyển kho thay bằng `stock_issue.transfer_to_warehouse_id` |
| 3 | `employee_document` | Form nhân viên không có giấy tờ đính kèm (HANDOVER mục Nhân viên) | -1 bảng |
| 4 | `account_object.nationality`, `tax_deduction_start_date` | Form MISA không có ô, FE không dùng | -2 cột |
| 5 | `purchase_cost_allocation` | Phần chi phí chia cho dòng đã nằm ở `purchase_voucher_line.purchase_cost_amount`; chia theo giá trị / số lượng là phép tính tất định (dư dồn dòng cuối), tính lại khi sửa `purchase_cost_link` | -1 bảng |
| 6 | `inventory_ledger` thành **view** | FE tính sổ kho từ dòng phiếu nhập + `stock_issue_allocation`, không có bước ghi sổ riêng. View `v_inventory_ledger` = UNION hai nguồn đó; `v_inventory_balance` đọc từ view | -1 bảng, bỏ cơ chế "xóa dòng sổ rồi ghi lại" khi sửa phiếu |
| 7 | `quotation.status` | FE không có ô trạng thái báo giá (HANDOVER mục Báo giá) | -1 cột |
| 8 | Cột `ck_*_fund` ép chọn quỹ khi thu/chi tiền mặt | Người dùng đã chốt không có ô quỹ (đã nằm trong CHANGES) | nới 3 CHECK |

### Cần bạn quyết (không tự bỏ)

- **A. Mua nhập khẩu (loại 3, 4)** `[CHƯA RÕ]`: FE tạm ẩn, giữ trong CSDL. Nếu công ty không nhập khẩu, bỏ được khoảng 15 cột ở `purchase_voucher` (tờ khai, tỷ giá tính thuế, thuế NK/TTĐB, phí trước hải quan) và khoảng 14 cột ở `purchase_voucher_line`, cùng `purchase_cost_link.cost_kind`. Công ty có nhập khẩu không?
- **B. Ghi sổ / Bỏ ghi (`is_posted`, `posting_date`)**: FE hiện coi mọi phiếu đã lập đều tính, chưa có bước ghi sổ (HANDOVER mục Kho: "mọi phiếu đã lập đều tính"). Nhưng FSD mục 6 có quyền ghi sổ cho Kế toán. Hai hướng:
  - B1 (gọn): bỏ ghi sổ. `general_ledger` thành **view** dựng từ các dòng chứng từ (như `mocks/generalLedger.ts` đang làm), nếu chậm thì đổi thành MATERIALIZED VIEW. -1 bảng nữa, bỏ ~12 cột `is_posted`.
  - B2: giữ ghi sổ như v9; `general_ledger` là bảng, Backend ghi trong cùng giao dịch khi lưu chứng từ.
  - Đề xuất B1 vì ứng dụng chỉ phục vụ quản trị nội bộ, 20 người dùng, và mọi lỗi lệch giữa chứng từ với sổ cái đều đến từ việc ghi sổ hai nơi.
- **C. Hai bảng hóa đơn**: `sales_invoice` và `purchase_invoice` giống nhau về cấu trúc. Đề xuất gộp thành **một bảng `invoice`** (cột `direction` S/P), -1 bảng; 4 bảng chứng từ trỏ chung một FK. Đồng ý không?

## 3. Làm gọn bằng cách gộp

### 3.1 Một bảng danh mục chung `catalog_entry` (thay khoảng 15 bảng)

```
catalog_entry(kind, code, name, parent_code, description, is_active, attrs JSONB)  -- khóa (kind, code)
```

| `kind` | `attrs` chứa |
|---|---|
| UNIT (đơn vị tính) | — |
| PAYMENT_TERM | creditDays, discountDays, discountRate |
| EXPENSE_ITEM, CASH_FLOW (thu/chi), STAT_CODE | recurring (mục thu/chi) |
| INVOICE_TEMPLATE, PAYMENT_FORM | — |
| TAX_RATE (TTĐB, tài nguyên) | unit, rate, provincePrice, ministryPrice |
| PARTNER_GROUP (C/V), ITEM_CATEGORY | — (cây qua `parent_code`) |
| DEPARTMENT (cơ cấu tổ chức) | level, salaryExpenseAccount |
| FIXED_ASSET_TYPE, TOOL_TYPE | tài khoản nguyên giá / khấu hao |
| BANK | tên viết tắt, tỉnh |

- Đúng tinh thần v8: bảng khác chỉ lưu **mã** (`item.category_codes`, `account_object.group_codes`, `expense_item`, `department`…), không FK cứng. Backend kiểm tra mã tồn tại và chặn xóa khi còn dùng (FE đã có đúng các luật này trong `createCatalogDb`).
- Cây dùng `parent_code`; kiểm tra vòng ở Backend.
- Chấp nhận mất: FK cứng và CHECK riêng từng danh mục. Bù lại thêm danh mục mới sau này không cần đổi CSDL.
- `currency` giữ trong `catalog_entry` (attrs: operator, cách đọc tiền, mệnh giá) kèm bảng `exchange_rate(currency_code, effective_date, buy, sell, note)` vì tỷ giá là chuỗi theo thời gian.

### 3.2 Bảng con chỉ đọc kèm cha → JSONB trên bảng cha

| Hiện / FE cần | Thành |
|---|---|
| `account_object_delivery_address` (-1 bảng) | `account_object.delivery_addresses JSONB` |
| `account_object_bank_account` (-1 bảng) | `account_object.bank_accounts JSONB` (chứng từ chỉ lưu chữ số TK, không FK tới bảng này) |
| Bậc chiết khấu theo số lượng, cấu hình 5 mã quy cách của vật tư (đang "cần bảng mới") | `item.discount_tiers JSONB`, `item.spec_codes JSONB` |
| CCDC: đơn vị sử dụng, thiết lập phân bổ, mô tả chi tiết, nguồn gốc | `tool.usages / allocations / descriptions / sources JSONB` |
| Thành viên kiểm kê (quỹ, kho, CCDC) | `members JSONB` trên biên bản (`cash_count` đã làm vậy) |
| Chia theo đối tượng ở chứng từ phân bổ CCDC | `tool_allocation_voucher.distributions JSONB` |

Điều kiện dùng JSONB: không cần JOIN, SUM hay khóa ngoại từ bảng khác vào. Riêng báo cáo "theo đơn vị sử dụng" của CCDC đọc `usages` bằng `jsonb_to_recordset`, đủ nhanh với quy mô này.

### 3.3 Ba loại biên bản kiểm kê → hai bảng

`cash_count` (quỹ, có sẵn), kiểm kê hàng hóa (FE đã làm, HANDOVER yêu cầu "bảng mới biên bản và dòng") và kiểm kê CCDC (mới) cùng một khung: số, ngày, thành viên, kết quả xử lý.

```
stocktake(id, kind CASH|STOCK|TOOL, doc_no, count_date, purpose, members JSONB, extra JSONB (mệnh giá quỹ...), …)
stocktake_line(stocktake_id, item_id | tool_id, warehouse_id/department_code, book_qty, counted_qty, good, bad, lost, action, handled_qty, note)
```

Thay vì 1 (cash_count) + 3 + 3 = 7 bảng thành 2 bảng.

### 3.4 Cấu hình dạng một-dòng → `app_setting(key, value JSONB)`

Tài khoản ngầm định, định khoản tự động, tài khoản kết chuyển, tùy chọn báo cáo: 3 đến 4 màn FE, mỗi màn là một danh sách nhỏ người dùng sửa. Một bảng khóa-giá trị thay 3 đến 4 bảng.

## 4. Bảng mới thật sự cần (không gộp được)

| Bảng | Vì sao |
|---|---|
| `customer_price` (đã nằm trong CHANGES) | giá báo / bán gần nhất theo khách và mặt hàng |
| `role` (quyền JSONB: chức năng → quyền, cờ xem lương / CCCD) | thay CHECK `role_code`; thêm HR |
| `audit_log` | nhật ký thao tác (người dùng, thời điểm, đối tượng, hành động, tham chiếu) |
| `opening_balance` | số dư đầu kỳ tài khoản (TK, đối tượng, tài khoản ngân hàng, dư Nợ / Có) |
| `tool` | CCDC ghi tăng |
| `tool_allocation_voucher` + `tool_allocation_item` | phân bổ CCDC hàng tháng (PBCC) và mức chi phí từng CCDC |
| `tool_decrease` + `tool_decrease_line` | ghi giảm CCDC |
| `exchange_rate` | xem 3.1 |
| `catalog_entry`, `stocktake`, `stocktake_line`, `app_setting` | xem mục 3 |

Khối CCDC cần thêm: SQL v9 **chưa có bảng nào** cho phân hệ này (xem HANDOVER mục CCDC).

## 5. Bảng đếm

| | Số bảng |
|---|---|
| SQL v9 | 40 |
| − bỏ hẳn: `branch`, `employee_document`, `purchase_cost_allocation` | −3 |
| − đổi thành JSONB: 2 bảng đối tượng | −2 |
| − đổi thành view: `inventory_ledger` | −1 |
| − gộp: 2 bảng hóa đơn → `invoice` | −1 |
| ↔ `cash_count` đổi thành `stocktake` (thay 1 bằng 1) | 0 |
| + mới thật sự cần: `customer_price`, `role`, `audit_log`, `opening_balance`, `exchange_rate`, `app_setting`, `catalog_entry` | +7 |
| + kiểm kê: `stocktake_line` | +1 |
| + CCDC: 5 bảng | +5 |
| **Tổng (giữ ghi sổ, hướng B2)** | **46** |
| Nếu chọn B1 (`general_ledger` thành view) | 45 |
| Nếu công ty không nhập khẩu (mục A): số bảng không đổi, bỏ ~30 cột | 46 hoặc 45 |
| Tham chiếu: áp mọi "cần bảng mới" theo nghĩa đen, không gộp | khoảng 85 |

Quan hệ (FK) bị bỏ: FK tới `branch`, FK từ 2 bảng con của đối tượng, FK tới 2 bảng hóa đơn gộp thành một, toàn bộ FK tới danh mục nhỏ (đã là mã chữ). Nhưng tổng số FK **không giảm** so với v9, xem mục 8.

## 6. Tài liệu có thể bỏ hoặc sửa khi áp dụng

| Tài liệu | Phần lỗi thời |
|---|---|
| `CHANGES_FSD_DB.md` | "Kiểm kê hàng hóa không có chứng từ, không có bảng" (đã thay 03/12); "Điều chuyển kho: phiếu xuất loại 3, chi nhánh nhận, phiếu nhập loại 4" (nay chuyển kho một bước, không chi nhánh); mục nói `inventory_ledger` là bảng |
| `accounting_schema.sql` | Phần lịch sử v1 đến v9 ở đầu file (~100 dòng, nhắc `voucher_registry`, `inventory_balance`, `app_role`… đã bỏ từ lâu) thu lại còn một đoạn; mục "DANH SÁCH TĨNH (v8)" cuối file đổi theo `catalog_entry`; tên "Tâm An" thành FoodlandJSC |
| FSD | Mục 6 (dữ liệu theo chi nhánh), phần nhập khẩu (nếu mục A bỏ), hồ sơ giấy tờ nhân viên |
| ERD | File markdown trong `docs/database/` gần như trống; ERD thật là artifact v9. Vẽ lại sau khi chốt bảng, không sửa bản cũ |
| `HANDOVER.md` | Đã 190 KB. Mỗi mục "Khi làm BE (cần người dùng duyệt)" nên chuyển hết sang một file `BE_TODO.md` khi bắt đầu viết Backend; phần còn lại giữ làm lịch sử |

## 7. Rủi ro khi gộp

- `catalog_entry` và JSONB mất kiểm tra ràng buộc của CSDL: phải có tầng validate ở Backend (FE mock đã có sẵn luật, chuyển sang gần như nguyên văn).
- Báo cáo nặng (sổ cái, sổ kho) thành view: kiểm tra tốc độ với dữ liệu 1 năm; dự phòng bằng MATERIALIZED VIEW làm mới sau mỗi lần lưu chứng từ.
- Gộp `invoice` hai chiều: ràng buộc duy nhất khác nhau (bán: mẫu số + ký hiệu + số; mua: thêm mã số thuế NCC); dùng hai chỉ mục duy nhất có điều kiện theo `direction`.

## 8. Kết quả áp dụng (14/12/2026)

SQL v10 nạp được vào PostgreSQL 16 (đã chạy thử, không lỗi), kèm thử dữ liệu mẫu cho sổ kho, chuyển kho, kiểm kê, CCDC.

| | v9 | v10 |
|---|---|---|
| Bảng | 40 | **46** |
| Khóa ngoại | 186 | 194 |
| Cặp bảng có quan hệ | 130 | 137 |
| View | 8 | 11 |

Nói thẳng: tổng bảng và quan hệ **tăng nhẹ** so với v9, vì v10 thêm cả phân hệ CCDC (5 bảng), vai trò, nhật ký, số dư đầu kỳ, giá theo khách, kiểm kê hàng hóa. So với cách làm "mỗi danh mục một bảng" (khoảng 85 bảng) thì gọn hơn nhiều. Phần v9 đã gọn lại: bỏ `branch`, `employee_document`, `purchase_cost_allocation`, hai bảng con của đối tượng, `inventory_ledger` thành view, hai hóa đơn thành một, `cash_count` dùng chung `stocktake`.

### Lựa chọn tôi đã chốt thay bạn (nói rõ để bạn sửa nếu không đồng ý)

- **A. Nhập khẩu: giữ.** Quyết định cũ ở `CHANGES_FSD_DB.md` mục 7 là "ẩn ở giao diện, giữ trong CSDL, bật lại không phải đổi CSDL". Tôi không bỏ ~30 cột khi chưa có xác nhận công ty không nhập khẩu.
- **B. Ghi sổ: giữ như v9 (hướng B2), chưa đổi `general_ledger` thành view.** Lý do thay đổi so với đề xuất ban đầu: view sổ cái phải chuyển toàn bộ logic của `mocks/generalLedger.ts` (khoảng 20 KB, mọi loại chứng từ) sang SQL và đối chiếu với 748 phép kiểm FE đã làm. Việc đó nên làm lúc viết Backend, có test, chứ không viết vội trong file SQL. Hợp đồng đầu ra của `general_ledger` giữ nguyên nên chuyển sang view sau này không đổi API. `inventory_ledger` thì đã đổi thành view vì suy ra đơn giản.
- **C. Hóa đơn: gộp một bảng `invoice`** (cột `direction` S hoặc P).
- **Danh mục nhỏ: gộp `catalog_entry`**, mã chữ, không FK cứng.
- Chuyển kho nội bộ: dùng sẵn cặp phiếu xuất loại 3 + phiếu nhập loại 4 của v9 (nhập sinh tự động cùng lúc), bỏ các cột chi nhánh, lệnh điều động, hóa đơn điện tử. `[GIẢ ĐỊNH]` cách biểu diễn lô ở kho nhận.

### Chưa làm (còn lại cho lúc viết Backend)

- Danh sách cột FE đã dùng mà SQL chưa có: `docs/BE_TODO.md` (trích từ HANDOVER, 41 mục).
- `general_ledger` thành view (hướng B1) nếu muốn.
- Sửa FSD và `CHANGES_FSD_DB.md` cho khớp (mục 6); vẽ lại ERD artifact từ `docs/database/ERD_v10.md`.
- View `v_customer_debt`, `v_debt_ledger`, `v_receivable_outstanding`, `v_payable_outstanding` mới chỉ chạy thử trên dữ liệu rỗng (đã biên dịch được), chưa thử số liệu thật.
