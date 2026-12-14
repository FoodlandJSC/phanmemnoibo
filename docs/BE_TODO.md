# Việc cần làm cho Backend: cột và quy tắc FE đã dùng mà SQL chưa có

> Trích tự động từ `docs/HANDOVER.md` ngày 14/12/2026 (các mục "Khi làm BE", "chưa có cột trong SQL"). Số dòng là số dòng trong HANDOVER để tra lại.
> SQL v10 (`docs/database/accounting_schema_v10.sql`) **đã có**: bỏ chi nhánh, một bảng danh mục chung, CCDC, kiểm kê hàng hóa, vai trò, nhật ký, số dư đầu kỳ, `customer_price`, hóa đơn gộp một bảng, các sửa trong `CHANGES_FSD_DB.md`. Những dòng dưới đây nói "SQL v9 chưa có" mà v10 đã thêm thì coi như xong; **phần còn lại (các cột trên chứng từ, đối tượng, đơn hàng...) vẫn phải thêm khi viết Backend**, kèm báo người dùng duyệt từng nhóm cột.
> Danh sách đã được duyệt hay chưa: chưa. Đây là danh sách việc, không phải quyết định.


## Quyết định bổ sung khi làm Đơn mua hàng (02/12/2026) `[XÁC NHẬN]`

- (dòng 58) Trường FE đã thêm nhưng **SQL v9 chưa có cột** (xét khi viết Backend): `purchase_order` thiếu số ngày được nợ, địa điểm giao hàng, điều khoản khác, số chứng từ CUKCUK; `purchase_order_line` thiếu mã quy cách (đơn giá sau thuế tính được, không cần lưu). "Tham chiếu" mới có nút, chưa có dữ liệu.

## Danh mục Nhà cung cấp (FE dựng 03/12/2026, chờ duyệt)

- (dòng 62) Trường làm theo ảnh MISA. **Chưa có cột trong SQL v9** (`account_object`), xét khi viết Backend: diễn giải; NV mua hàng; số nợ tối đa (số tiền; `max_debt_days` là số ngày); xưng hô; ĐT cố định của cá nhân; quốc gia, tỉnh/TP, xã/phường; thông tin liên hệ ngoài họ tên và chức danh (xưng hô, ĐT di động, ĐTDĐ khác, ĐT cố định, email, địa chỉ); đại diện theo PL.

## Danh mục Khách hàng (FE dựng 03/12/2026, chờ duyệt)

- (dòng 81) **Chưa có cột trong SQL v9**, xét khi viết Backend: NV bán hàng của khách (cùng với NV mua hàng của NCC); người nhận hóa đơn (tên, điện thoại, địa chỉ, email). Các trường thiếu khác như mục Nhà cung cấp.

## Danh mục Vật tư hàng hóa, Nhóm vật tư, Đơn vị tính (FE dựng 03/12/2026, chờ duyệt)

- (dòng 90) **CSDL chưa có chỗ (xét khi viết Backend, chưa sửa SQL):**
- (dòng 91) `[XÁC NHẬN]` 03/12/2026: **thêm bảng mới** khi viết Backend cho: nhóm vật tư (SQL v9 và FSD đang coi là danh sách tĩnh, chỉ có `item.category_codes`); đơn vị tính (đang là danh sách tĩnh); bậc chiết khấu theo số lượng; cấu hình mã quy cách của từng vật tư (SQL chỉ có cờ `track_spec`).
- (dòng 92) Cần thêm cột ở `item`: mô tả; thời hạn BH; nguồn gốc; diễn giải khi mua, khi bán; giá bán là đơn giá sau thuế; nhóm HHDV chịu thuế TTĐB; có chiết khấu; đặc tính.
- (dòng 93) `item.main_unit` là NOT NULL, trong khi form MISA không bắt buộc ĐVT chính (dịch vụ có thể không có).
- (dòng 94) `item.item_type` ghi 1 Hàng hóa, 2 Thành phẩm, 3 NVL, 4 Dịch vụ; ô "Tính chất" của MISA là Vật tư hàng hóa, Thành phẩm, Dịch vụ, Chỉ là diễn giải.
- (dòng 95) Thêm cột cho đơn giá mua cố định theo loại tiền, đơn vị: không cần, `item_price` (PURCHASE_FIXED, có `unit`, `currency_code`) đủ dùng.
- (dòng 96) `[XÁC NHẬN]` 03/12/2026: form vật tư **không có ô số lô, hạn dùng**: danh mục là danh sách hàng đang bán, không phải tồn kho. SQL có `track_lot`, `expiry_warning_days` nhưng không đưa lên form. Khi làm Kho cần hỏi quy tắc nhập lô trên phiếu nhập (FSD đang dựa vào `track_lot`).
- (dòng 97) SQL có `cogs_account` (TK giá vốn) mà form MISA không có ô: chưa đưa lên form.

## Danh mục Nhân viên (FE dựng 03/12/2026, chờ duyệt)

- (dòng 119) **CSDL chưa có chỗ (xét khi viết Backend, chưa sửa SQL):** giới tính; lương thỏa thuận; hệ số lương; lương đóng BH; loại hợp đồng; số người phụ thuộc; ĐT cố định. `[XÁC NHẬN]` 03/12/2026: **thêm bảng mới cho cơ cấu tổ chức** (hiện `account_object.department` chỉ lưu mã).
- (dòng 121) `[XÁC NHẬN]` 03/12/2026: **lương, CCCD, ngày sinh chỉ ADMIN và HR được xem.** SQL v9 chưa có vai trò HR (`role_code` có CHECK: ADMIN, ACCOUNTANT, WAREHOUSE, SALES, PURCHASING) nên **phải thêm vai trò HR** khi viết Backend. Áp dụng cả khi nhân viên hiện ở form khách hàng, NCC và khi xuất file. FE chưa chặn vì chưa có đăng nhập; làm ở phân hệ Hệ thống.

## Phiếu nhập kho (FE dựng 04/12/2026, chờ duyệt)

- (dòng 190) **Khi làm BE:** SQL v9 đã có `stock_receipt` (loại 2, 3, 5). `ck_sr_purchase` chỉ cho `employee_id` ở phiếu mua, trong khi phiếu hàng trả lại có "NV bán hàng"; chưa có cột lưu cách lấy đơn giá nhập.

## Chứng từ bán hàng (FE dựng 04/12/2026, chờ duyệt)

- (dòng 224) **Khi làm BE:** `sales_voucher` chưa có cột cho tab Khác (in kèm bảng kê, số, ngày, tên mặt hàng chung, địa điểm giao hàng, điều khoản khác), người nhận hóa đơn và TK ngân hàng nằm ở `sales_invoice`. `ck_sv_fund` bắt buộc chọn quỹ khi thu tiền ngay nhưng MISA không hỏi (đang hỏi người dùng). **Cho 4 loại bán còn thiếu:** `sales_voucher_line` chưa có giá tính thuế, thuế suất, tiền thuế, TK thuế xuất khẩu và số khế ước; `sales_voucher` chưa có đơn vị đại lý hoặc ủy thác, số và ngày hợp đồng, địa điểm nhận hàng, số vận đơn, số container, đơn vị vận chuyển.

## Chờ hàng về: phân bổ phiếu nhập (FE dựng 04/12/2026, người dùng đang thử)

- (dòng 258) **Khi làm BE:** không cần thêm bảng, trường. Dòng chờ lấy từ `v_issue_pending_allocation`; phân bổ ghi vào `stock_issue_allocation` (một dòng xuất nhận nhiều phiếu nhập, nên **không phải tách dòng bán** như FE giả lập). Trạng thái xuất hàng suy ra từ phiếu xuất và phân bổ, không lưu riêng. Khi đơn đủ hàng phải cập nhật ngày của `stock_issue` và sổ kho. "Bỏ phân bổ" cần biết dòng nào từng chờ hàng: giữ `stock_issue_line.is_waiting_stock` = TRUE cả sau khi phân bổ. Cần kiểm tra quyền và khóa dòng khi hai người cùng phân bổ.

## Trả lại hàng mua (FE dựng 05/12/2026, chờ người dùng duyệt)

- (dòng 284) **Khi làm BE:** không cần thêm bảng, trường (`purchase_return_line.purchase_voucher_line_id`, `stock_issue_allocation` đã đủ; chứng từ gốc ở header để trống được). `ck_pret_fund` bắt buộc có quỹ khi thu tiền mặt trong khi form MISA không có ô quỹ.

## Báo giá (FE dựng 07/12/2026, chờ người dùng duyệt)

- (dòng 303) **Khi làm BE:** không thêm bảng, trường; `quotation` và `quotation_line` đã đủ cột. `customer_price` phải biết giá lấy từ báo giá nào để xóa báo giá thì bỏ giá đó (cột `source`, `source_doc_no` đã có trong đề xuất).

## Đơn đặt hàng (FE dựng 07/12/2026, chờ người dùng duyệt)

- (dòng 325) **Khi làm BE:** không thêm bảng, trường; `sales_order`, `sales_order_line`, `quotation_id` và `sales_order_line_id` đã đủ.

## Trả lại hàng bán (FE dựng 07/12/2026, chờ người dùng duyệt)

- (dòng 352) **Khi làm BE:** không thêm bảng, trường. `ck_sret_novat` khớp với loại 3 không thuế; `receipt_price_method` (1, 2) khớp "Đơn giá nhập kho". `ck_sret_fund` và `ck_pret_fund` bắt buộc quỹ khi trả/nhận tiền mặt trong khi form MISA không có ô quỹ và người dùng chốt bỏ ô này (07/12/2026): cần nới `fund_id` thành không bắt buộc, xem CHANGES_FSD_DB.md.

## Công nợ phải thu và phải trả (FE dựng 07/12/2026, chờ người dùng duyệt)

- (dòng 372) **Khi làm BE:** dùng view `v_receivable_outstanding`, `v_payable_outstanding` (CHANGES_FSD_DB.md đã nêu: thêm điều kiện ghi sổ, trừ hàng trả lại giảm trừ công nợ) và `v_customer_debt`.

## Quỹ: thu, chi tiền mặt (FE dựng 07/12/2026, chờ người dùng duyệt)

- (dòng 399) **BE:** `cash_voucher` cần phân biệt tiền mặt / tiền gửi (trường hoặc suy từ TK tiền); chưa sửa SQL, cần người dùng duyệt.

## Ngân hàng: thu, chi tiền gửi (FE dựng 07/12/2026, chờ người dùng duyệt)

- (dòng 427) **BE, cần người dùng duyệt (chưa sửa SQL):** `cash_voucher` thiếu chỗ lưu (1) phương thức chi tiền gửi (ủy nhiệm chi, séc chuyển khoản, séc tiền mặt; `sales_voucher`, `purchase_voucher` đã có `payment_method` giá trị `TRANSFER`, `CHEQUE_TRANSFER`, `CHEQUE_CASH`, nên dùng cùng tên giá trị); (2) tài khoản nhận (số, tên ngân hàng); (3) số CMND, ngày cấp, nơi cấp (người lĩnh tiền là `person_name`); (4) loại chứng từ `INTERNAL_TRANSFER` cho Chuyển tiền nội bộ (đã nằm trong CHANGES_FSD_DB) với tài khoản đi là `fund_id`, tài khoản đến là `cash_voucher_line.bank_fund_id`.

## Quỹ: Kiểm kê quỹ (FE dựng 07/12/2026, chờ người dùng duyệt)

- (dòng 450) **BE:** `cash_count.fund_id` NOT NULL cần nới (FE bỏ chọn quỹ); chưa sửa SQL, cần người dùng duyệt.
- (dòng 452) **Khi làm BE:** không cần thêm bảng, trường cho phần tiền mặt; phần trừ vào từng hóa đơn lấy từ `cash_voucher_line` kèm `settlement` nếu có (xem CHANGES_FSD_DB.md về "Số thu trước/giảm trừ khác"). Cần kiểm tra không thu vượt số còn nợ và khóa khi hai người cùng thu một hóa đơn.

## Danh mục Tài khoản: Hệ thống tài khoản, Tài khoản kết chuyển, Định khoản tự động, Tài khoản ngầm định (FE dựng 07/12/2026, chờ người dùng duyệt)

- (dòng 463) **BE, cần người dùng duyệt (chưa sửa SQL):** bảng `account` mới có `account_no`, `account_name`, `parent_no`, `is_active`; thiếu tên tiếng Anh, Trung, Hàn, tính chất, diễn giải, cờ hạch toán ngoại tệ, các cờ theo dõi chi tiết (đối tượng và loại đối tượng, tài khoản ngân hàng, và 6 mục có mức Chỉ cảnh báo / Bắt buộc nhập). **Ba bảng mới:** tài khoản kết chuyển, định khoản tự động, tài khoản ngầm định (kèm bảng chi tiết).

## Công cụ dụng cụ: Sổ theo dõi, Ghi tăng, Loại CCDC (FE dựng 08/12/2026, chờ người dùng duyệt)

- (dòng 480) **Khai báo CCDC đầu kỳ** `[XÁC NHẬN]` 08/12/2026 dựng từ form Ghi tăng (MISA đang khóa sổ nên không mở được form thật): menu trái mở hộp danh sách CCDC đầu kỳ (Thêm, Sửa, Xóa), không đổi trang đang đứng. Form giống Ghi tăng, bỏ hai nút lấy từ chứng từ và tab "Nguồn gốc hình thành", thêm Giá trị đã phân bổ, Giá trị còn lại (tự tính), Số kỳ còn lại; có "Cất & Thêm". `[GIẢ ĐỊNH]` số chứng từ "OPN", ngày mặc định 31/12 năm trước; chưa có khóa sổ nên không chặn theo kỳ khóa. Khi làm BE cần thêm số kỳ còn lại và giá trị đã phân bổ đầu kỳ vào bảng CCDC.
- (dòng 481) **BE, cần người dùng duyệt (chưa sửa SQL):** SQL v9 chưa có bảng nào cho phân hệ này. Cần: loại CCDC; CCDC (ghi tăng) kèm các bảng con đơn vị sử dụng, thiết lập phân bổ, mô tả chi tiết, nguồn gốc hình thành.

## Công cụ dụng cụ: Phân bổ chi phí (FE dựng 08/12/2026, người dùng đã duyệt 08/12/2026)

- (dòng 499) **BE, cần người dùng duyệt:** bảng chứng từ phân bổ kèm hai bảng con (mức chi phí theo CCDC; chia theo đối tượng).

## Danh mục Ngân hàng, Tài khoản ngân hàng, Khoản mục chi phí (FE dựng 08/12/2026, chờ người dùng duyệt)

- (dòng 506) **Khoản mục chi phí:** cây nhiều cấp: Mã, Tên, Diễn giải, Ngừng theo dõi; form: Mã (*), Tên (*), Thuộc, Diễn giải. Đã nối vào ô "Khoản mục CP" của thiết lập phân bổ và phân bổ chi phí CCDC (chứng từ khác chưa có cột này).
- (dòng 508) **BE, cần người dùng duyệt (chưa sửa SQL):** SQL v8/v9 coi `expense_item` là danh sách tĩnh trên FE; nay người dùng tự thêm được nên **cần bảng khoản mục chi phí** (đổi quyết định cũ). **Cần bảng ngân hàng** (chưa có). `fund_account` thiếu: liên kết ngân hàng, tỉnh/TP, địa chỉ chi nhánh, chủ tài khoản, ngầm định khi, diễn giải.

## Danh mục nhóm "Khác": 8 mục (FE dựng 08/12/2026, chờ người dùng duyệt)

- (dòng 519) **BE, cần người dùng duyệt (chưa sửa SQL):** SQL v8/v9 coi `payment_term`, `cash_flow_item`, `currency`, `invoice_template`, `stat_code` là **danh sách tĩnh trên FE**; nay người dùng tự thêm, sửa được nên **cần bảng** cho từng mục (đổi quyết định v8), cùng biểu thuế TTĐB, biểu thuế tài nguyên, hình thức thanh toán; loại tiền cần thêm bảng tỷ giá, mệnh giá.

## Nhập số dư ban đầu (FE dựng 08/12/2026, chờ người dùng duyệt)

- (dòng 542) **BE, cần người dùng duyệt:** SQL v9 đã có tồn đầu kỳ (`stock_receipt` loại 0). Chưa có bảng số dư tài khoản đầu kỳ: cần bảng mới (số TK, loại tiền, đối tượng, tài khoản ngân hàng, dư Nợ, dư Có); `general_ledger` bắt buộc đủ TK Nợ và TK Có nên không chứa được. Phiếu thu chi cần ghi được khoản trừ vào số dư đầu kỳ. Chi tiết công nợ đầu kỳ cần bảng con (dòng chi tiết, dòng hóa đơn). Người thực hiện tồn đầu kỳ: `stock_receipt.employee_id` đang bị ràng buộc `ck_sr_purchase` chỉ cho loại 1, cần nới cho loại 0 (hoặc dùng `created_by` khi có đăng nhập). `stock_receipt_line.quantity` đang `CHECK (quantity > 0)`, cần nới cho phiếu loại 0 để nhận tồn âm và số lượng 0.

## Danh mục Loại tài sản cố định (FE dựng 08/12/2026, chờ người dùng duyệt)

- (dòng 552) **BE, cần người dùng duyệt:** SQL v9 chưa có bảng loại tài sản cố định (mã, tên, loại cha, TK nguyên giá, TK khấu hao, ngừng theo dõi).

## Đăng nhập, đăng xuất (08/12/2026)

- (dòng 561) **BE:** phiên bằng cookie httpOnly, băm mật khẩu, giới hạn số lần đăng nhập, 2FA (`TECHNICAL_ARCHITECTURE.md`). FE mẫu lưu mã phiên ở trình duyệt, **không phải bảo mật thật**.

## Phân quyền, Vai trò, Quản lý người dùng (FE dựng 08/12/2026, người dùng đang thử)

- (dòng 578) **BE:** phải kiểm tra quyền ở **mọi API** và không trả lương, CMND, ngày sinh cho người không có quyền; chặn trên FE chỉ để ẩn giao diện. **Cần người dùng duyệt sửa CSDL:** thay CHECK cố định của `app_user.role_code` bằng bảng vai trò (có cờ xem thông tin riêng, cờ ghi sổ) và bảng quyền theo vai trò.

## Nhật ký truy cập (FE dựng 08/12/2026, chờ người dùng duyệt)

- (dòng 590) **BE:** server tự ghi nhật ký trong cùng giao dịch với thao tác (bỏ `mocks/audited.ts`, `auditDiff.ts`), không ghi mật khẩu. **Cần người dùng duyệt:** SQL chưa có bảng nhật ký (người dùng, thời điểm, đối tượng, hành động, tham chiếu, mô tả, tên máy, IP). Trình duyệt không đọc được **tên máy tính**; BE chỉ lấy được IP và thông tin trình duyệt.

## Tài khoản của tôi (08/12/2026)

- (dòng 606) **BE, cần người dùng duyệt:** `app_user` chưa có ảnh đại diện, ngày sinh, giới tính, số điện thoại và email phụ, địa chỉ, mã bưu chính, cờ đã xác thực. Chưa có bảng phiên/thiết bị đăng nhập và nhật ký hoạt động. `full_name` là một cột, màn hình tách "Họ và đệm" và "Tên".

## Yêu cầu mới từ marketing, thị trường, các sếp: các điểm đã chốt (09/12/2026)

- (dòng 726) **Khi làm BE:** cần thêm cột vùng miền cho đối tượng (SQL v9 chưa có). Ngưỡng cận date theo từng mặt hàng thì SQL đã có `item.expiry_warning_days`, FE chưa đưa lên form.

## Giao nhận: Đơn đi và Hàng về (FE dựng 09/12/2026, người dùng đang thử)

- (dòng 747) **Khi làm BE:** cần thêm cho chứng từ bán: người giao, thời điểm bắt đầu giao, thời điểm giao xong, ghi chú, người xác nhận (SQL v9 chưa có, chưa sửa) và quyền `delivery`. Người nhận hàng về dùng `purchase_voucher.created_by` đã có.

## Giá bán cố định và dòng tổng ở các lưới chi tiết (09/12/2026)

- (dòng 766) Cột "Giá cố định" ở Kho → Tồn kho đổi tên thành **Giá bán cố định** (là giá bán cố định của hàng hóa, không phải giá mua). Chưa có cột "Giá mua cố định"; nếu cần sẽ lấy từ giá mua của hàng hóa.

## Phiếu xuất kho và Chuyển kho (FE dựng 09/12/2026, chờ duyệt)

- (dòng 807) **Khi làm BE (chưa sửa SQL, cần người dùng duyệt):**
- (dòng 808) `stock_issue` loại 3 đang bắt buộc chi nhánh nhận và trạng thái hóa đơn điện tử (`ck_si_transfer`), không hợp với chuyển kho nội bộ. Cần một chỗ lưu chuyển kho nội bộ một bước: hoặc thêm cột phân biệt loại chuyển kho (`transfer_kind`) và nới ràng buộc, hoặc bảng riêng có kho xuất, kho nhập từng dòng.
- (dòng 809) Phiếu xuất khác (loại 4) dùng được `stock_issue` hiện có; cột "Số CT đối trừ", "Số khế ước", "Mã thống kê", Đối tượng/Khoản mục/Đơn vị của tab Thống kê cần đối chiếu với `stock_issue_line`.
- (dòng 810) Bảng kiểm kê → "Lập PX" cho phần thiếu chưa nối (cần chọn lô từng dòng).

## Thống kê bán hàng và Nhân viên bán hàng (FE dựng 09/12/2026, sửa lại cùng ngày theo góp ý, chờ duyệt)

- (dòng 829) **Quyền (mới, FE mock):** hai chức năng `salesAnalytics` (Thống kê bán hàng) và `staffAnalytics` (Phân tích nhân viên bán hàng), thêm nhóm "Thống kê" ở trang Vai trò và quyền. Ba vai trò mới `[GIẢ ĐỊNH]` để thử, tài khoản mẫu mật khẩu như cũ: MARKETING (`marketing@`), MARKET "Thị trường" (`thitruong@`), BOARD "Ban giám đốc" (`giamdoc@`). Marketing và thị trường chỉ xem Thống kê bán hàng, **không xem Nhân viên bán hàng**. Ban giám đốc xem cả hai. Kế toán xem Thống kê bán hàng, không xem Nhân viên bán hàng. Vai trò khác (thủ kho, bán hàng...) không thấy mục Bàn làm việc. **Khi làm BE:** thêm hai quyền và ba vai trò vào bảng quyền, cần người dùng duyệt. **Thêm cột `created_at` (ngày thêm) vào `account_object`** để tính khách mới (SQL v9 chưa có cột này; có thể dùng audit log nhưng không nên phụ thuộc vào nó), cũng cần người dùng duyệt.

## Phí vận chuyển khi mua hàng (FE dựng 10/12/2026, chờ duyệt)

- (dòng 882) **Khi làm BE (cần người dùng duyệt, chưa sửa SQL):** `purchase_voucher` thêm `shipping_fee`, `shipping_payee`; từ 14/12/2026 chứng từ không hiện phần chia, nhưng BE vẫn phải tính phần phí chia theo dòng (`purchase_voucher_line.purchase_cost_amount`) để ra giá vốn lô; phí hạch toán Nợ 1562 rồi chuyển vào TK kho (Có 1562). Nếu sau này làm tab "Chi phí" (`purchase_cost_link`) thì phải tránh cộng phí hai lần.

## Bàn làm việc → Tổng quan (FE dựng 10/12/2026, chờ duyệt)

- (dòng 913) `[GIẢ ĐỊNH]` Lợi nhuận chỉ tính trên doanh thu đã có giá nhập (công thức xem mục sửa theo phản hồi bên dưới). Quyền xem trang: ai có Thống kê bán hàng, Quỹ hoặc Ngân hàng; từng khung ẩn theo quyền tương ứng. **Khi làm BE:** backend phải bỏ số mà người dùng không có quyền xem.

## Báo cáo → Bán hàng → Công nợ (10/12/2026, chờ duyệt)

- (dòng 928) Báo cáo dùng bảng HTML riêng, không dùng AG Grid (bản Community không nhóm hàng, và phải in được). Khi làm BE cần phân trang cho báo cáo lớn.

## Tab Chi phí của chứng từ mua hàng, báo cáo Tình hình phân bổ chi phí mua hàng

- (dòng 1244) **Khi làm BE (cần người dùng duyệt):** bảng liên kết chứng từ chi phí ↔ chứng từ mua (`purchase_cost_link` đã có trong SQL v9, kiểm tra cột số tiền), cột `purchase_cost_amount` của dòng chứng từ giữ phần chi phí chia cho dòng; thêm cách chia (giá trị/số lượng) nếu chưa có.

## Cập nhật 14/12/2026 (Công cụ dụng cụ: Ghi giảm, Kiểm kê, Ghi tăng hàng loạt)

- (dòng 1266) **Khi làm BE (cần người dùng duyệt, SQL v9 chưa có bảng CCDC):** chứng từ ghi giảm (+ dòng), phiếu kiểm kê (+ dòng, thành viên); `decreasedValue` ở chứng từ phân bổ đã có sẵn trong mô hình.
