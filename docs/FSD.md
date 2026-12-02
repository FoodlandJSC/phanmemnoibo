> **Bản chụp FSD ngày 02/12/2026, trước khi áp dụng `docs/CHANGES_FSD_DB.md`.** Chỗ nào mâu thuẫn với CHANGES (giá, giá vốn, trạng thái đơn, luồng bán/mua, công nợ, điều chuyển kho, vai trò Thủ kho) thì theo CHANGES. Tên "Tâm An" là tên cũ, nay là FoodlandJSC. Xuất từ Claude Docs; đừng sửa tay file này. Bản gốc có thêm một sơ đồ luồng trong mục 3 (không xuất được sang markdown).

# Đặc tả chức năng & User flow – Phần mềm kế toán Tâm An

2026-12-02 ·

## 1. Tổng quan

Phần mềm quản lý bán hàng, mua hàng, kho và quỹ cho Cửa hàng thực phẩm Tâm An, theo màn hình của MISA SME. Dữ liệu theo CSDL v9 (40 bảng, PostgreSQL). Tài liệu này là bản làm nhanh: đủ để chia việc cho FE và BE, chi tiết sẽ chỉnh khi làm.

**Người dùng** (cột `role_code` của `app_user`):

| Vai trò | Mã | Làm gì chính |
|---|---|---|
| Quản trị | ADMIN | Người dùng, danh mục, mọi chứng từ, mở/khóa sổ |
| Kế toán | ACCOUNTANT | Ghi sổ, thu chi, báo cáo, sửa chứng từ đã ghi |
| Thủ kho | WAREHOUSE | Phiếu nhập/xuất kho, tồn kho, kiểm kê hàng |
| Bán hàng | SALES | Báo giá, đơn bán, chứng từ bán, trả lại hàng bán |
| Mua hàng | PURCHASING | Đơn mua, chứng từ mua, trả lại hàng mua |

**Thứ tự làm (MVP trước):**

1. Đăng nhập, phân quyền, danh mục: đối tượng, vật tư, kho, quỹ/ngân hàng, hệ thống tài khoản.
2. Bán hàng kèm xuất kho: chứng từ bán, phiếu xuất, thu tiền ngay.
3. Mua hàng kèm nhập kho: chứng từ mua, phiếu nhập, chi tiền ngay.
4. Quỹ: phiếu thu, phiếu chi, thu nợ khách, trả nợ NCC.
5. Sổ và báo cáo: tồn kho, công nợ, sổ quỹ, sổ cái.
6. Còn lại: báo giá, đơn bán/đơn mua, trả lại hàng, phân bổ chi phí mua, kiểm kê quỹ, import tồn đầu kỳ.

## 2. Quy ước chung

Mọi màn chứng từ dùng chung một khuôn: màn **danh sách** và màn **form chứng từ**. Quy tắc dưới đây áp dụng cho tất cả mô-đun ở mục 4.

**Màn danh sách** (mẫu: màn Thu, chi tiền)

- Bộ lọc trên: Kỳ (tháng này, quý này, tùy chọn), Từ ngày, Đến ngày, Trạng thái (tất cả, đã ghi sổ, chưa ghi sổ), Loại, nút Lấy dữ liệu.
- Lưới chính: Ngày hạch toán, Ngày chứng từ, Số chứng từ, Đối tượng, Diễn giải, Số tiền. Mỗi cột có ô lọc ngay dưới tiêu đề, sắp xếp, phân trang phía server.
- Lưới chi tiết dưới cùng: hiển thị các dòng của chứng từ đang chọn; thanh tổng (số dòng, tổng tiền).
- Thanh công cụ: Thêm, Xem, Xóa, Ghi sổ, Bỏ ghi, Xuất khẩu (Excel).

**Màn form chứng từ**

- Thanh công cụ: Trước, Sau, Thêm, Sửa, Cất (lưu), Xóa, Hoãn (hủy thay đổi), Ghi sổ, In, Đóng.
- Bố cục: khối Thông tin chung bên trái, khối Chứng từ (Ngày hạch toán, Ngày chứng từ, Số chứng từ) bên phải, lưới dòng chi tiết bên dưới, dòng trống "Bấm vào đây để thêm mới".
- Loại tiền mặc định VND, tỷ giá 1 (khóa khi là VND).

**Quy tắc chứng từ** (khớp ràng buộc trong CSDL)

| Quy tắc | Chi tiết |
|---|---|
| Cụm số chứng từ | `doc_type`, `doc_no`, `posting_date`, `doc_date` phải cùng có hoặc cùng trống. Trống = bản nháp / chứng từ không phát sinh thu chi. |
| Ngày | Ngày hạch toán không được nhỏ hơn ngày chứng từ. |
| Số chứng từ | UNIQUE theo (`doc_type`, `doc_no`) trong từng bảng. Backend sinh số mới = tiền tố + số lớn nhất cùng loại + 1; người dùng sửa tay thì kiểm trùng qua `v_voucher_list` (trùng giữa các bảng cũng chặn). Tiền tố đề xuất: PT, PC, XK, NK, BH, BTL, TLM (chốt khi làm BE). |
| Ghi sổ | `is_posted` = true thì ghi `general_ledger` (và `inventory_ledger` nếu có kho). Bỏ ghi thì xóa các dòng sổ đó. Chứng từ đã ghi sổ chỉ Kế toán/Quản trị được sửa, xóa. |
| Âm kho | Cho phép xuất khi tồn không đủ: chỉ cảnh báo, không chặn; phần thiếu chờ phiếu nhập về phân bổ sau. |
| Ghi nhận người sửa | `created_by/at`, `modified_by/at`, `row_version`: sửa chứng từ mà `row_version` đã đổi thì báo xung đột, không ghi đè. |
| Xóa | Không xóa được dòng nhập kho đã bị phiếu xuất phân bổ. Không xóa được chứng từ đã được phiếu thu/chi trả nợ tham chiếu. |

## 3. User flow

Sáu luồng chính. Mỗi luồng ghi rõ ai làm, màn nào, và bảng dữ liệu chạm tới. Nhánh rẽ viết ngay dưới bước liên quan.

> [Bản gốc có một hình/embed ở đây; xem tài liệu Claude Docs.]

Chưa thu và chưa trả là công nợ, đợi phiếu thu tiền khách hay trả tiền NCC; thu ngay và trả ngay đi thẳng vào quỹ. Hàng chỉ vào kho qua phiếu nhập và ra kho qua phiếu xuất.

### F1. Bán hàng (Bán hàng, Kế toán)

1. Bán hàng > Chứng từ bán hàng > Thêm. Hệ thống điền sẵn số chứng từ, ngày hạch toán, ngày chứng từ.
2. Chọn khách (`account_object`); thông tin tên, MST, địa chỉ, nhân viên bán, điều khoản thanh toán tự điền từ hồ sơ khách.
3. Thêm dòng hàng: chọn vật tư, kho, ĐVT. Đơn giá lấy từ giá bán 1 (`item_price`, loại SALE_1) theo ĐVT đã chọn, sửa tay được. Nhập SL, chiết khấu, thuế GTGT; tiền tự tính.
   - Tồn không đủ: cảnh báo đỏ ở dòng, vẫn cho lưu.
4. Chọn cách thanh toán.
   - Thu tiền ngay (tiền mặt / ngân hàng): bắt buộc chọn quỹ (`fund_id`).
   - Chưa thu: nhập hạn thanh toán, chứng từ thành công nợ phải thu.
5. Loại nghiệp vụ mặc định 1 (trong nước). Bật/tắt "Kiêm phiếu xuất kho" (`is_issue_stock`, mặc định bật) và "Kèm hóa đơn" (`is_with_invoice`, mặc định tắt).
6. Cất, rồi Ghi sổ. Hệ thống ghi `general_ledger` (doanh thu, thuế, tiền hoặc phải thu), nếu có xuất kho thì tạo phiếu xuất liên kết (`stock_issue.sales_voucher_id`), ghi giá vốn vào `inventory_ledger`.
7. In chứng từ; nếu kèm hóa đơn thì lập `sales_invoice` và đánh dấu đã xuất hóa đơn.

Biến thể: khách có báo giá hoặc đơn bán trước thì ở bước 2 bấm "Chọn đơn đặt hàng" để nạp các dòng. Khách trả lại: xem F4.

### F2. Mua hàng (Mua hàng, Thủ kho, Kế toán)

1. Mua hàng > Chứng từ mua hàng > Thêm, chọn NCC, nhập dòng hàng, số lượng, giá mua, thuế.
2. Chọn thanh toán ngay (chọn quỹ) hoặc ghi công nợ phải trả với hạn thanh toán.
3. Chọn loại nghiệp vụ (`business_type`): 1 mua trong nước nhập kho (mặc định), 2 mua trong nước không qua kho, 3 và 4 nhập khẩu. Loại 1 và 3 tự tạo phiếu nhập kho khi ghi sổ, tạo lớp nhập (`stock_receipt_line`) để theo dõi giá và lô.
   - Phần xuất âm đang chờ: hệ thống gợi ý phân bổ phiếu xuất còn thiếu vào lớp nhập mới.
4. Có chi phí mua (vận chuyển, bốc xếp): đánh dấu chi phí mua hàng, chọn phân bổ vào dòng hàng (`purchase_cost_link`, `purchase_cost_allocation`).
5. Ghi sổ, lưu hóa đơn đầu vào (`purchase_invoice`) nếu có.

### F3. Thu chi quỹ (Kế toán)

1. Quỹ > Thu tiền / Chi tiền: mở form phiếu, chọn quỹ, đối tượng, lý do nộp/chi, hạch toán từng dòng (TK Nợ, TK Có, số tiền).
2. Phiếu chi có thêm tab Thuế cho hóa đơn đầu vào của khoản chi.
3. Thu tiền khách hàng / Trả tiền nhà cung cấp: chọn đối tượng + phương thức (Tiền mặt / Tiền gửi) + ngày, bấm Lấy dữ liệu, hệ thống liệt kê chứng từ còn nợ; nhập Số thu / Số trả (và chiết khấu thanh toán nếu có); bấm Thu tiền / Trả tiền để sinh phiếu.
   - Thu hàng loạt: nhiều khách trong một lần, mỗi khách sinh một phiếu.
4. Nộp thuế, Nộp bảo hiểm, Trả lương: chọn khoản phải nộp, nhập số nộp lần này, phương thức thanh toán, hệ thống sinh phiếu chi.
5. Ghi sổ phiếu: ghi `general_ledger` kèm quỹ bên Nợ/Có, tồn quỹ cập nhật ngay trên màn danh sách.

### F4. Trả lại hàng (Bán hàng / Mua hàng)

1. Mở chứng từ trả lại hàng bán (hoặc mua), chọn chứng từ gốc để nạp dòng.
2. Nhập SL trả, chọn hình thức: giảm công nợ hay trả/nhận tiền ngay (bắt buộc chọn quỹ khi trả/nhận tiền ngay).
3. Ghi sổ: trả lại hàng bán sinh phiếu nhập kho; trả lại hàng mua sinh phiếu xuất kho (`stock_issue.purchase_return_id`).

### F5. Kho (Thủ kho)

1. Nhập/xuất kho độc lập: Kho > Nhập kho / Xuất kho > Thêm, chọn loại phiếu, nhập dòng hàng, kho, lô, hạn dùng.
2. Xuất điều chuyển (loại 3): bắt buộc kho xuất, chi nhánh nhận, kho nhập khác kho xuất.
3. Tồn đầu kỳ: nhập bằng phiếu nhập loại 0.
4. Xem tồn kho: lưới theo vật tư, kho, cảnh báo tồn âm, dưới mức tối thiểu, sắp hết hạn.

### F6. Kiểm kê quỹ (Thủ quỹ, Kế toán)

1. Quỹ > Kiểm kê: hộp thoại chọn đến ngày và loại tiền, Đồng ý.
2. Form Bảng kiểm kê quỹ có 3 tab: Kiểm kê (nhập số tờ từng mệnh giá 1.000 đến 500.000), Thành viên tham gia, Kết quả xử lý.
3. Hệ thống tự tính: I. số dư theo sổ, II. số thực tế, III. chênh lệch.
4. Có chênh lệch: nhập lý do, kết luận, bấm Xử lý chênh lệch để sinh phiếu thu hoặc chi và gắn vào biên bản.

## 4. Đặc tả theo module

Mỗi module: màn hình, trường chính (tên cột trong CSDL), quy tắc riêng. Quy tắc chung ở mục 2 không nhắc lại.

### M1. Hệ thống

| Màn hình | Trường / chức năng | Quy tắc |
|---|---|---|
| Đăng nhập | email, mật khẩu (`app_user`) | Sai mật khẩu báo lỗi chung; lưu `last_login_at`. `status`: 0 chưa kích hoạt, 1 đang hoạt động, 2 ngừng; chỉ tài khoản đang hoạt động mới đăng nhập được. |
| Người dùng | `user_code`, `full_name`, `email`, `phone`, `job_title`, `role_code`, `branch_id`, liên kết nhân viên (`employee_id`) | Chỉ ADMIN thêm/sửa. `role_code` chỉ nhận 5 vai trò ở mục 1. Mật khẩu lưu dạng băm (`password_hash`). |
| Chi nhánh | `branch_code`, `branch_name`, `tax_code`, `address` | Mã chi nhánh duy nhất. |
| Phân quyền | Theo ma trận mục 6 | Kiểm tra ở backend mỗi API, FE chỉ ẩn/hiện nút. |

### M2. Danh mục

| Màn hình | Trường chính | Quy tắc |
|---|---|---|
| Đối tượng (khách hàng, NCC, nhân viên dùng chung `account_object`) | `object_code`, `object_name`, cờ `is_customer` / `is_vendor` / `is_employee` / `is_organization`, `tax_code`, `address`, `phone`, `email`, người liên hệ, `default_payment_term`, `max_debt_days`, `group_codes` (nhóm, chọn nhiều), `is_active` | Mã duy nhất. Ít nhất một cờ vai trò. Tab con: địa chỉ giao hàng (một địa chỉ mặc định), tài khoản ngân hàng (một TK mặc định). Danh sách có bộ lọc Khách hàng / NCC / Nhân viên. Không xóa đối tượng đã phát sinh chứng từ: chỉ ngừng theo dõi. |
| Nhân viên (cùng bảng `account_object`) | Thêm: ngày sinh, số CCCD + ngày/nơi cấp, chức danh, quốc tịch, ngày bắt đầu giảm trừ, tài liệu đính kèm (`employee_document`) | Chỉ nhân viên mới có các trường này (CSDL chặn nếu không phải nhân viên). |
| Vật tư hàng hóa | `item_code`, `item_name`, `item_type`, `main_unit` (ĐVT chính), `default_warehouse_id`, `category_codes` (nhóm, chọn nhiều), `vat_rate`, thuế nhập khẩu/xuất khẩu, `purchase_discount_rate`, 7 TK ngầm định (kho, doanh thu, chiết khấu, giảm giá, hàng bán trả lại, giá vốn, chi phí), `track_lot`, `track_spec`, `min_stock_quantity`, `expiry_warning_days`, `image_path`, `is_active` | Mã duy nhất. Tab "Đơn vị chuyển đổi" (`item_unit_conversion`): ĐVT, hệ số, phép nhân/chia; tab "Bảng giá" (`item_price`): loại giá, ĐVT, tiền tệ, giá (không trùng cùng loại + ĐVT + tiền tệ). Đơn giá bán mặc định là giá bán 1. |
| Kho | `warehouse_code`, `warehouse_name`, `address`, `branch_id`, `inventory_account` | Mã kho duy nhất. Không xóa kho đã có phiếu nhập xuất. |
| Hệ thống tài khoản | `account_no`, `account_name`, `parent_no` (cây), `is_active` | Hiển thị dạng cây. Không xóa TK đã có hạch toán. |
| Quỹ / tài khoản ngân hàng | `fund_type` (CASH hoặc BANK), `fund_code`, `fund_name`, `account_no` (1111 hoặc 1121), `currency_code`, số TK, ngân hàng, chi nhánh NH, `branch_id`, `is_active` | BANK bắt buộc nhập số TK; CASH không được có thông tin ngân hàng. |

Danh sách tĩnh do FE giữ sẵn (không có bảng): ĐVT, điều khoản thanh toán, nhóm khách / nhóm vật tư, đơn vị (phòng ban), khoản mục chi phí, mục thu/chi, công trình, đối tượng THCP, mã thống kê, mẫu hóa đơn, loại tiền. Chỉ có định dạng kiểm ở DB (ví dụ loại tiền đúng 3 chữ in hoa).

### M3. Bán hàng

| Màn hình | Trường chính | Quy tắc |
|---|---|---|
| Báo giá (`quotation` + dòng) | `quotation_no`, `quotation_date`, `valid_until`, khách (tên, địa chỉ, MST, người liên hệ), nhân viên, `status`, tiền tệ, tổng tiền, chiết khấu, thuế | Hiệu lực không được trước ngày báo giá. Trạng thái tạm: 0 mới, 1 đã gửi, 2 khách đồng ý, 3 từ chối (chốt khi làm BE). Chuyển thành đơn bán bằng nút. Không ghi sổ, không ảnh hưởng tồn kho, công nợ. |
| Đơn bán (`sales_order` + dòng) | `order_no`, `order_date`, `quotation_id`, khách, `delivery_date`, `delivery_address`, `payment_term`, `status`, tổng tiền | Trạng thái tạm: 0 chưa thực hiện, 1 đang thực hiện, 2 hoàn thành, 3 đã hủy. Không ghi sổ. Hiển thị "SL đã giao" từng dòng, tính từ các dòng chứng từ bán đã tham chiếu, không lưu. |
| Chứng từ bán hàng (`sales_voucher` + dòng) | Đầu: `business_type`, `payment_status`, `payment_method`, `fund_id`, `is_issue_stock`, `is_with_invoice`, khách, nhân viên, `payment_term`, `due_days`, `due_date`, tiền tệ + tỷ giá, 6 tổng tiền (hàng, chiết khấu, thuế, phải thu, mỗi loại có số gốc ngoại tệ và quy đổi). Dòng: vật tư, kho, ĐVT, SL, đơn giá (trước và sau thuế), thành tiền, % và tiền chiết khấu, TK nợ, TK doanh thu, TK chiết khấu, thuế suất, tiền thuế, TK thuế, dòng khuyến mãi (`is_promotion`), tham chiếu đơn bán | Loại nghiệp vụ: 1 trong nước (cửa hàng dùng), 2 xuất khẩu, 3 đại lý bán đúng giá, 4 ủy thác xuất khẩu. Thanh toán ngay: tiền mặt hoặc ngân hàng. Đã thanh toán bắt buộc có quỹ, chưa thanh toán không được có quỹ. Chưa thu: bắt buộc hạn thanh toán, còn nợ hiển thị ở màn Thu tiền khách. SL nhập theo ĐVT dòng, quy về ĐVT chính khi xuất kho. Thuế và chiết khấu tính phía FE, backend tính lại và chỉ nhận nếu lệch không quá 1 đồng làm tròn. |
| Hóa đơn (`sales_invoice`) | mẫu số, ký hiệu, số hóa đơn, ngày, người mua, MST, hình thức thanh toán, `status`, tổng tiền | Tạo khi chứng từ bán kèm hóa đơn; chứng từ đánh dấu đã xuất. Kết nối nhà cung cấp hóa đơn điện tử: ngoài phạm vi bản đầu. |
| Trả lại hàng bán (`sales_return`) | `settlement_method` (giảm công nợ hay trả tiền ngay), `is_stock_in`, `receipt_price_method`, chứng từ bán gốc, hóa đơn gốc, `fund_id` | Trả tiền ngay bắt buộc có quỹ. Nhập kho lại theo giá chọn ở `receipt_price_method`. SL trả không vượt SL đã bán. |

### M4. Mua hàng

| Màn hình | Trường chính | Quy tắc |
|---|---|---|
| Đơn mua (`purchase_order` + dòng) | `order_no`, `order_date`, NCC, nhân viên, ngày giao, `status`, tổng tiền | Không ghi sổ. Hiển thị SL đã nhập theo dòng, tính từ chứng từ mua. Trạng thái đang để tạm. |
| Chứng từ mua hàng (`purchase_voucher` + dòng) | `business_type`, `payment_status`, `payment_method`, `fund_id`, `is_stock_in`, `is_purchase_cost`, `invoice_receipt_type`, hóa đơn mua, NCC, hạn thanh toán, tiền tệ, các tổng tiền, trường nhập khẩu (`is_import`, tờ khai hải quan, thuế nhập khẩu, thuế TTĐB) | Quy tắc thanh toán giống chứng từ bán. `Loại nghiệp vụ: 1 mua trong nước nhập kho, 2 mua trong nước không qua kho, 3 và 4 nhập khẩu (loại 1 và 3 tự sinh phiếu nhập kho). Cách thanh toán ngay: tiền mặt, ủy nhiệm chi, séc chuyển khoản, séc tiền mặt. Nhận hóa đơn: 1 kèm hóa đơn, 2 nhận sau, 3 không có. Trường hải quan và thuế nhập khẩu chỉ hiện ở loại 3, 4 (cửa hàng thường không dùng,` ẩn mặc định). |
| Chi phí mua hàng | `purchase_cost_link`: chi phí loại gì, chứng từ chi phí, số tiền phân bổ, cách phân bổ; `purchase_cost_allocation`: phân bổ vào từng dòng hàng | Tổng phân bổ theo dòng phải bằng số tiền phân bổ. Phân bổ làm đổi giá nhập kho của dòng. |
| Hóa đơn mua vào (`purchase_invoice`) | Thông tin hóa đơn NCC | Gắn vào chứng từ mua. |
| Trả lại hàng mua (`purchase_return`) | `settlement_method`, `is_stock_out`, chứng từ mua gốc, `fund_id` | Nhận tiền ngay bắt buộc có quỹ. Xuất kho trả hàng sinh phiếu xuất liên kết. |

### M5. Kho

| Màn hình | Trường chính | Quy tắc |
|---|---|---|
| Phiếu nhập kho (`stock_receipt` + dòng) | `receipt_type` (0 tồn đầu kỳ, 1 mua hàng, 2 thành phẩm sản xuất, 3 hàng bán bị trả lại, 4 nhận từ chi nhánh khác, 5 khác), người giao, nguồn (`purchase_voucher_id`, `sales_return_id`, `transfer_issue_id`). Dòng: vật tư, kho, TK nợ/có, ĐVT, SL, đơn giá, thành tiền, quy đổi về ĐVT chính (`main_*`), `lot_no`, `expiry_date` | Tồn đầu kỳ là phiếu nhập loại 0. Vật tư bật `track_lot` thì bắt buộc nhập lô. Phiếu sinh từ chứng từ mua/trả lại thì chỉ xem, sửa ở chứng từ gốc. |
| Phiếu xuất kho (`stock_issue` + dòng) | `issue_type`, kho, người nhận, nguồn (`sales_voucher_id`, `purchase_return_id`, `production_order_no`). Loại 3 (điều chuyển nội bộ): lệnh điều động, người vận chuyển, kho xuất, chi nhánh + kho nhận, đơn giá chuyển kho. Dòng: vật tư, kho, SL, `unit_cost`, `cost_amount`, `lot_no` | Loại phiếu xuất: 1 bán hàng, 2 sản xuất, 3 xuất cho chi nhánh khác, 4 khác (sử dụng, biếu tặng), 5 trả lại hàng mua. Loại 2, 4, 5 (xuất) và 2, 4, 5 (nhập) chưa có ảnh màn hình MISA, làm theo mẫu phiếu chính, cần đối chiếu. Cho phép xuất khi tồn không đủ. Loại 3 bắt buộc kho xuất và chi nhánh nhận, kho nhập khác kho xuất; các loại khác không được có thông tin vận chuyển. Giá xuất: **chưa chốt phương pháp**; CSDL cho phép trừ thẳng vào từng lớp nhập (`stock_issue_allocation`). |
| Phân bổ xuất kho | Chọn dòng xuất, chọn lớp nhập để trừ, nhập SL trừ | Tổng SL trừ của một lớp nhập không vượt SL nhập; không xóa dòng nhập đã bị trừ; dòng xuất còn thiếu hiển thị ở danh sách chờ. |
| Tồn kho | Lưới theo vật tư x kho: SL, giá trị, SL xuất chờ hàng; bộ lọc kho, nhóm vật tư | Cảnh báo tồn âm, tồn dưới mức tối thiểu, SL 0 nhưng còn giá trị, sắp hết hạn (theo `expiry_warning_days`). Lấy từ view `v_stock_on_hand`. |

### M6. Quỹ

| Màn hình | Trường chính | Quy tắc |
|---|---|---|
| Thu, chi tiền (danh sách) | Gộp phiếu thu chi và chứng từ bán, mua, trả lại có thu chi ngay (`v_voucher_list`); đầu trang hiển thị **Tồn quỹ đến hiện tại** (`v_fund_balance`) | Bộ lọc Loại: phiếu thu, phiếu chi. Cột Ngày ghi sổ quỹ, Loại chứng từ, Số chứng từ CUKCUK. |
| Phiếu thu / Phiếu chi (`cash_voucher`) | `doc_type` (CASH_RECEIPT, CASH_PAYMENT, BANK_RECEIPT, BANK_PAYMENT), `fund_id`, đối tượng + tên, người nộp/nhận, địa chỉ, `reason_code`, diễn giải, nhân viên, số chứng từ gốc kèm theo, tham chiếu, tiền tệ + tỷ giá, `cash_book_date`, `cukcuk_doc_no` | Lý do nộp: Rút tiền gửi về nộp quỹ, Thu hoàn thuế GTGT, Thu hoàn ứng, Thu khác, Thu tiền khách hàng. Lý do chi: Tạm ứng cho nhân viên, Gửi tiền vào ngân hàng, Chi khác, Thuế TNDN tạm tính, Trả tiền NCC, Nộp thuế, Nộp bảo hiểm, Trả lương. Phiếu thu chỉ nhận lý do của phiếu thu, phiếu chi chỉ nhận lý do của phiếu chi (CSDL chặn). |
| Dòng hạch toán (`cash_voucher_line`, tab 1) | Diễn giải, TK Nợ, TK Có, số tiền, đối tượng + tên, TK ngân hàng (`bank_fund_id`), khoản mục CP, đơn vị, đối tượng THCP, công trình, đơn đặt hàng, đơn mua hàng, hợp đồng mua/bán, mục thu/chi, số khế ước, mã thống kê | TK Nợ và TK Có bắt buộc, phải có trong hệ thống tài khoản. Rút tiền gửi về quỹ: Nợ 1111, Có 1121 và chọn TK ngân hàng ở cột `bank_fund_id`. |
| Dòng thuế (tab 2, chỉ phiếu chi) | TK thuế GTGT, tiền thuế, % thuế, giá trị HHDV chưa thuế, ngày và số hóa đơn, nhóm HHDV mua vào (1 đến 5), mã + tên + MST NCC | Có tiền thuế thì bắt buộc TK thuế. |
| Thu tiền khách hàng / Trả tiền NCC | Phương thức, loại tiền, khách (NCC), ngày, nhân viên bán/mua, số tiền; lưới chứng từ công nợ: ngày, số chứng từ, số hóa đơn, diễn giải, hạn thanh toán, số phải thu (tổng nợ), số chưa thu (còn nợ), số thu (số trả), TK phải thu/trả, điều khoản TT, tỷ lệ và tiền chiết khấu, TK chiết khấu | Lấy từ `v_receivable_outstanding` / `v_payable_outstanding`. Nhập "Số tiền" trên đầu thì tự phân bổ theo hạn cũ trước. Số thu cộng chiết khấu không vượt số còn nợ. Thành công sinh phiếu thu/chi, mỗi dòng trỏ tới đúng một chứng từ công nợ. |
| Nộp thuế / Nộp bảo hiểm / Trả lương | Loại thuế, ngày, phương thức (tiền gửi, tiền mặt); lưới khoản phải nộp: số phải nộp, số nộp lần này | Chỉ là màn chọn nhanh, kết quả là một phiếu chi. Số phải nộp tính từ sổ cái (ví dụ dư có TK 3331). |
| Kiểm kê quỹ (`cash_count`) | `doc_no`, ngày, giờ, kiểm kê đến ngày, quỹ, loại tiền, mục đích, tham chiếu; mệnh giá (JSON, 9 mức 1.000 đến 500.000, SL tờ, số tiền, diễn giải); thành viên (JSON: họ tên, chức danh, đại diện); `reason`, `conclusion`, `is_resolved`, `adjust_voucher_id` | Số dư theo sổ chốt lúc kiểm (`book_balance`), thực tế = tổng mệnh giá, chênh lệch tự tính. Chỉ gắn phiếu xử lý khi đã đánh dấu đã xử lý. Ngày kiểm không nhỏ hơn ngày kiểm kê đến. |

## 5. Báo cáo

Tất cả báo cáo chỉ đọc, lọc theo kỳ, chi nhánh, xuất Excel hoặc PDF, và chỉ lấy chứng từ đã ghi sổ. Dữ liệu lấy thẳng từ các view và sổ đã có trong CSDL v9, không cần thêm bảng.

| Mã | Báo cáo | Nguồn dữ liệu | Bộ lọc | Cột chính |
|---|---|---|---|---|
| B1 | Tồn kho hiện tại | `v_stock_on_hand`, `v_inventory_balance` | Kho, nhóm hàng, đến ngày | Mã hàng, tên, ĐVT, SL tồn, giá trị tồn |
| B2 | Sổ chi tiết vật tư (thẻ kho) | `inventory_ledger` | Hàng hóa, kho, kỳ | Ngày, số chứng từ, SL nhập, SL xuất, SL tồn |
| B3 | Xuất kho chờ phân bổ lớp nhập | `v_issue_pending_allocation`, `v_stock_layer` | Kho, kỳ | Phiếu xuất, hàng, SL chưa phân bổ, lớp nhập còn lại |
| B4 | Công nợ phải thu | `v_receivable_outstanding` | Khách hàng, đến ngày | Chứng từ bán, hạn thanh toán, còn nợ, số ngày quá hạn |
| B5 | Công nợ phải trả | `v_payable_outstanding` | Nhà cung cấp, đến ngày | Chứng từ mua, hạn thanh toán, còn nợ, số ngày quá hạn |
| B6 | Sổ quỹ tiền mặt, sổ tiền gửi ngân hàng, tồn quỹ | `v_fund_balance`, `general_ledger` (`debit_fund_id`, `credit_fund_id`) | Quỹ hoặc tài khoản ngân hàng, kỳ | Ngày, số chứng từ, thu, chi, tồn |
| B7 | Sổ cái và nhật ký chung | `general_ledger` | Tài khoản, đối tượng, kỳ | Ngày, số chứng từ, diễn giải, TK nợ, TK có, số tiền |
| B8 | Bảng kê chứng từ | `v_voucher_list` | Loại chứng từ, kỳ, người lập | Loại, số, ngày hạch toán, đối tượng, diễn giải |

Ghi chú khi làm: tên cột của view cần đối chiếu lại trong CSDL lúc viết API, vì CSDL còn được chỉnh khi làm BE. Báo cáo doanh thu và mua hàng theo kỳ, theo mặt hàng chưa nằm trong MVP, làm sau từ `sales_voucher` và `purchase_voucher`.

## 6. Ma trận phân quyền

Đ: xem, tạo, sửa, xóa và ghi sổ theo quy tắc mục 2. X: chỉ xem. Dấu gạch: không thấy menu. Đây là đề xuất, chủ cửa hàng cần xác nhận.

| Module | ADMIN | ACCOUNTANT | WAREHOUSE | SALES | PURCHASING |
|---|---|---|---|---|---|
| Hệ thống (người dùng, chi nhánh, cấu hình) | Đ | - | - | - | - |
| Danh mục khách hàng | Đ | Đ | X | Đ | X |
| Danh mục nhà cung cấp | Đ | Đ | X | X | Đ |
| Danh mục hàng hóa, đơn vị quy đổi | Đ | Đ | Đ | X | X |
| Danh mục tài khoản, quỹ | Đ | Đ | - | - | - |
| Bán hàng (báo giá, đơn bán, chứng từ bán, trả lại hàng bán) | Đ | Đ | X | Đ | - |
| Mua hàng (đơn mua, chứng từ mua, trả lại hàng mua) | Đ | Đ | X | - | Đ |
| Kho (phiếu nhập, phiếu xuất) | Đ | Đ | Đ | X | X |
| Quỹ (thu, chi, kiểm kê quỹ) | Đ | Đ | - | - | - |
| Ghi sổ và bỏ ghi sổ | Đ | Đ | - | - | - |
| Báo cáo tồn kho (B1, B2, B3) | Đ | Đ | Đ | X | X |
| Báo cáo công nợ phải thu (B4) | Đ | Đ | - | X | - |
| Báo cáo công nợ phải trả (B5) | Đ | Đ | - | - | X |
| Báo cáo quỹ, sổ cái, bảng kê (B6, B7, B8) | Đ | Đ | - | - | - |

Quy tắc kèm theo: người dùng chỉ thấy dữ liệu của chi nhánh được gán. SALES và PURCHASING chỉ sửa chứng từ do chính mình lập khi chứng từ chưa ghi sổ. Chứng từ đã ghi sổ chỉ ADMIN hoặc ACCOUNTANT bỏ ghi sổ để sửa.
