# HANDOVER.md — Bàn giao cho Claude Code (VS Code)

> Bàn giao ngày 02/12/2026. Đây là file đọc đầu tiên, sau `CLAUDE.md`. Viết và trả lời bằng **tiếng Việt**.
> Đơn vị tên là **FoodlandJSC**. Các tài liệu cũ còn chữ "Tâm An" (FSD, SQL, ERD) là tên cũ của cùng dự án.

## 1. Dự án là gì, đang ở đâu

- Phần mềm quản lý nội bộ cho FoodlandJSC (thực phẩm, khoảng 55 nhân sự, khoảng 20 người dùng đồng thời), thay MISA SME 2022 bản offline. MISA vẫn chạy song song, hai hệ thống độc lập hoàn toàn. Phần mềm phục vụ **quản trị nội bộ**, không ra số liệu kế toán chính thức.
- Người dùng là web developer (NodeJS, React, TypeScript). Họ làm việc với Claude Code trên VS Code và tự quản lý git, tự push.
- **Giai đoạn hiện tại: dựng Frontend mã thật** (React + TypeScript, Ant Design, AG Grid Community, monorepo pnpm) với dữ liệu giả sau một lớp API giả. Chưa có backend, chưa có database.
- Ngày 02/12/2026 người dùng **chốt tạm** ba tài liệu dữ liệu (FSD, SQL v9, ERD) kèm danh sách thay đổi trong `docs/CHANGES_FSD_DB.md`, để quay lại dựng FE. SQL và ERD **chưa được sửa**; các thay đổi dự kiến chỉ áp dụng khi bắt đầu viết Backend. Nghĩa là: FE dựng theo FSD + CHANGES; đừng sửa SQL/ERD.

## 2. Thứ tự đọc và thứ tự ưu tiên khi các tài liệu mâu thuẫn

Đọc: `CLAUDE.md` → file này → `docs/ROADMAP.md` → `docs/CHANGES_FSD_DB.md` → `docs/FSD.md` → `docs/PROJECT_OVERVIEW.md` → `docs/BUSINESS_REQUIREMENTS.md` → `docs/TECHNICAL_ARCHITECTURE.md`. Tra `docs/database/accounting_schema.sql` khi cần tên cột.

Khi mâu thuẫn:
1. **Phạm vi** (làm gì, không làm gì, thứ tự dựng FE): `docs/ROADMAP.md` thắng. FSD không thay ROADMAP.
2. **Quy tắc nghiệp vụ** (giá, giá vốn, trạng thái đơn, công nợ, luồng bán/mua/kho): các quyết định ngày 02/12/2026 trong file này và `docs/CHANGES_FSD_DB.md` thắng FSD và các tài liệu cũ, vì FSD (bản chụp 02/12 trước khi áp dụng thay đổi) còn lỗi thời ở những chỗ đó.
3. Nhãn độ tin cậy: chỉ coi `[XÁC NHẬN]` là đã chốt. Chỗ nào trong CHANGES ghi "đề xuất, chờ xác nhận" thì **hỏi người dùng** trước khi làm thành quy tắc cứng.

## 3. Quy tắc làm việc (bắt buộc)

- Chức năng chưa có ảnh MISA hoặc thông tin về trường, tab, quy tắc: **hỏi, không tự bịa**. Phần nào buộc phải đặt tạm thì gắn nhãn `[GIẢ ĐỊNH]` trong mã và tài liệu.
- Quy trình: phân tích đầy đủ → nêu rõ điểm cần xác nhận → người dùng trả lời → chốt → làm → người dùng duyệt → sang phần kế tiếp. Mỗi phần làm dứt điểm.
- **Báo người dùng trước khi thêm bảng hoặc trường mới** vào dữ liệu. Tránh đẻ thêm bảng.
- **Không tự sửa** FSD, `accounting_schema.sql`, ERD. Không push git. Chỉ cập nhật tài liệu trong `docs/` khi có quyết định mới và nói rõ đã cập nhật gì.
- Giữ nguyên các quyết định công nghệ đã chốt (mục 7). Các đề xuất chưa xác nhận (Vite, React Hook Form + Zod, MSW, ECharts...) xem ROADMAP mục 4; hỏi trước khi coi là chốt. Repo đã dùng Vite, TanStack Query, react-router; chưa dùng RHF/Zod/MSW.

## 4. Quy tắc nghiệp vụ đã chốt ngày 02/12/2026 `[XÁC NHẬN]`

| Chủ đề | Quyết định |
|---|---|
| Phạm vi | Theo ROADMAP: giữ **toàn bộ báo cáo** và có Bàn làm việc. |
| Trạng thái đơn bán, đơn mua | 4 mức: 0 Chưa thực hiện, 1 Đang thực hiện, 2 Hoàn thành, 3 Đã hủy. Mức 0 đến 2 **tự động** theo "Số lượng nhận" (đơn mua) hoặc "SL đã giao" (đơn bán): mọi dòng bằng 0 → 0; có dòng > 0 nhưng chưa đủ hết → 1; mọi dòng đủ hoặc vượt → 2. Mức 3 do người dùng bấm Hủy, giữ nguyên dù số lượng đổi. |
| Số lượng nhận / đã giao | **Tính từ dòng chứng từ**, không lưu thành cột. |
| Kiểm kê hàng hóa | Không có chứng từ, không có bảng. Là **báo cáo tồn theo ngày** (đầu kỳ, nhập, xuất, cuối kỳ), tính từ sổ kho. Nhập/xuất = cộng trong khoảng ngày. Tồn đầu kỳ = tổng (nhập − xuất) các ngày trước ngày bắt đầu; không lưu ảnh tồn. |
| Hàng thiếu | Cột tích **"Chờ hàng về"** trên dòng phiếu xuất để kho biết. Hàng còn tồn thì cứ trừ, **tồn được âm**; ai bán sau sẽ thấy tồn âm; hàng nhập về tự cộng lên và kho phân bổ vào dòng xuất đang chờ. |
| Giá nhập | Kho hoặc mua hàng nhập **giá gốc** và **thuế (VAT)** khi hàng về; **giá nhập = giá gốc + thuế** (tự tính). |
| Giá vốn | **Bằng giá nhập, đã gồm VAT.** Tính **đích danh**: khi lập phiếu xuất hoặc chứng từ bán, người dùng chọn kho, lô, phiếu nhập trong hộp thoại "Chọn chứng từ nhập"; lựa chọn lưu ở `stock_issue_allocation`. Không dùng bình quân hay FIFO tự động. |
| Giá bán | Giá trong **báo giá của khách** nếu có, không thì **giá bán 1**. Giá bán **chưa thuế**, sửa tay được. **Tổng thanh toán = giá bán + thuế.** Giá bán 1/2/3, cố định do bên bán, marketing, thị trường chỉnh. |
| Báo giá khách | Một bảng riêng (`customer_price`, mới) lưu giá đã báo và giá đã bán gần nhất cho từng khách và mặt hàng, để lần sau tự điền. |
| Phiếu xuất | Mang **giá bán** (phiếu xuất tổ bán lập trước). |
| Công nợ | Chỉ chứng từ ở trạng thái **chưa thanh toán** mới thành công nợ. Báo cáo và màn công nợ **theo kiểu màn Công nợ của MISA**, dựng từ sổ cái TK 131 và 331 theo khách hoặc NCC. **Không có bảng sổ công nợ riêng.** Phải theo dõi theo từng đơn và có lịch sử thay đổi. |
| Phí ship | Giai đoạn sau: trang theo dõi vận chuyển có thao tác "Đặt ship", lưu giá ship trên chứng từ bán. Chưa làm. |
| Điều chuyển kho | Thêm vào FSD: phiếu xuất loại 3 → phiếu nhập loại 4. |

### Quyết định bổ sung khi làm Đơn mua hàng (02/12/2026) `[XÁC NHẬN]`

- **Tình trạng đơn mua** (chốt 03/12/2026, **thay** quy tắc theo số lượng nhận ở bảng trên đối với đơn mua): 4 mức "Chưa thực hiện", "Đang thực hiện", "Đã thực hiện", "Đã hủy bỏ". Tự cập nhật chỉ hai mức: chưa có chứng từ mua tham chiếu tới đơn là "Chưa thực hiện", đã có là "Đã thực hiện". "Đang thực hiện" và "Đã hủy bỏ" do người mua tự đặt khi cần. Đơn bán: chưa hỏi.
- **Dòng đơn mua** có Kho và Ngày dự kiến nhận.
- **Lưới** có mật độ gần MISA: dòng thấp, kẻ dọc, dòng tổng thẳng dưới cột, ngày căn giữa, tình trạng là chữ thường.
- Danh sách có nút **Nhân bản**. Điều khoản thanh toán có thêm mục "TM" sau DK008.
- **Đơn giá sau thuế** tự tính = đơn giá (giá gốc) + tiền thuế.
- **Chữ trên nút** dùng cách nói dễ hiểu đang có ("Chi tiết", "Xuất excel"), không đổi theo MISA ("Xem", "Xuất khẩu"). Thanh công cụ danh sách giữ nguyên.
- **Form chứng từ** tham khảo MISA, được đổi nếu dễ nhìn, dễ thao tác hơn. Tạm giữ đủ các nút MISA có; không dùng thì bỏ sau.
- **Trường** thấy trong ảnh MISA thì làm giống, không cần hỏi từng trường; trường nào bỏ người dùng sẽ báo.
- Trường FE đã thêm nhưng **SQL v9 chưa có cột** (xét khi viết Backend): `purchase_order` thiếu số ngày được nợ, địa điểm giao hàng, điều khoản khác, số chứng từ CUKCUK; `purchase_order_line` thiếu mã quy cách (đơn giá sau thuế tính được, không cần lưu). "Tham chiếu" mới có nút, chưa có dữ liệu.

### Danh mục Nhà cung cấp (FE dựng 03/12/2026, chờ duyệt)

- Trường làm theo ảnh MISA. **Chưa có cột trong SQL v9** (`account_object`), xét khi viết Backend: diễn giải; NV mua hàng; số nợ tối đa (số tiền; `max_debt_days` là số ngày); xưng hô; ĐT cố định của cá nhân; quốc gia, tỉnh/TP, xã/phường; thông tin liên hệ ngoài họ tên và chức danh (xưng hô, ĐT di động, ĐTDĐ khác, ĐT cố định, email, địa chỉ); đại diện theo PL.
- `[XÁC NHẬN]` 03/12/2026: NCC cá nhân **cần** Số CMND, ngày cấp, nơi cấp. Cột `id_card_no`, `id_card_issue_date`, `id_card_issue_place` đã có nhưng `ck_employee_fields` chỉ cho nhân viên điền, nên **phải nới ràng buộc khi viết Backend**.
- `[XÁC NHẬN]` 03/12/2026: mã NCC tự sinh, sửa tay được cả khi thêm lẫn khi sửa.
- `[XÁC NHẬN]` 03/12/2026: cột "Ngừng theo dõi" trong danh sách là ô tích; tích hoặc bỏ tích đều hỏi lại rồi mới lưu.
- `[XÁC NHẬN]` 03/12/2026: **bỏ ô Quận/Huyện** (cấp huyện đã bỏ từ 01/07/2025).
- `[GIẢ ĐỊNH]` dạng mã tự sinh là `NCC` + số tiếp theo; xưng hô gợi ý Anh, Chị, Ông, Bà; địa danh gõ tay.
- Theo FSD: NCC đã có chứng từ thì không xóa, chỉ "Ngừng theo dõi" (và không còn hiện trong ô chọn trên chứng từ mới).

### Danh mục Nhóm khách hàng, nhà cung cấp (FE dựng 03/12/2026, chờ duyệt)

- Theo ảnh MISA: danh sách dạng cây (Mã, Tên, Diễn giải, Ngừng theo dõi); form gồm Mã, Tên, Thuộc, Diễn giải và chọn khách hàng, NCC vào nhóm.
- `[XÁC NHẬN]` 03/12/2026: khi viết Backend **thêm một bảng mới** cho nhóm (mã, tên, diễn giải, nhóm cha, đang theo dõi). Thay cho quyết định cũ coi nhóm khách, NCC là danh sách tĩnh (SQL v9, FSD). Chưa sửa FSD, SQL, ERD.
- Nhóm trong dữ liệu giả chỉ là dữ liệu mẫu (40 nhóm chép từ ảnh), không cần đủ `[XÁC NHẬN]`.
- `[GIẢ ĐỊNH]` không xóa nhóm còn nhóm con hoặc còn đối tượng; đổi mã nhóm thì đối tượng trong nhóm đổi theo; ngừng theo dõi nhóm cha không kéo theo nhóm con; nhóm đã ngừng không còn hiện trong ô chọn nhóm; "Thuộc" mặc định lấy theo dòng đang chọn.
- Thành viên nhóm gồm cả khách hàng và NCC.

### Danh mục Khách hàng (FE dựng 03/12/2026, chờ duyệt)

- Trường, cột làm theo ảnh MISA. Dùng chung form, danh sách, dữ liệu với Nhà cung cấp (`features/catalog/account-objects`), đúng với việc cả hai là một bảng `account_object`: một đối tượng có thể vừa là khách vừa là NCC, mã không trùng, "Ngừng theo dõi" áp dụng cho cả hai vai trò.
- **Chưa có cột trong SQL v9**, xét khi viết Backend: NV bán hàng của khách (cùng với NV mua hàng của NCC); người nhận hóa đơn (tên, điện thoại, địa chỉ, email). Các trường thiếu khác như mục Nhà cung cấp.
- `[GIẢ ĐỊNH]` mã tự sinh `KH` + số tiếp theo; tiêu đề cột "Chức danh", "Người liên hệ" (bị cắt chữ trong ảnh); lọc theo nhóm cha gồm cả nhóm con; đối tượng đã có đơn mua không bỏ được vai trò NCC.
- `[XÁC NHẬN]` 03/12/2026: xóa đối tượng vừa là khách vừa là NCC thì **chỉ mất ở danh sách đang xóa** (bỏ vai trò đó), có cảnh báo trước.
- Chưa có chứng từ bán nên khách hàng chưa bị chặn xóa; thêm khi làm phân hệ Bán.

### Danh mục Vật tư hàng hóa, Nhóm vật tư, Đơn vị tính (FE dựng 03/12/2026, chờ duyệt)

Trường, cột, tab làm theo ảnh MISA.

**CSDL chưa có chỗ (xét khi viết Backend, chưa sửa SQL):**
- `[XÁC NHẬN]` 03/12/2026: **thêm bảng mới** khi viết Backend cho: nhóm vật tư (SQL v9 và FSD đang coi là danh sách tĩnh, chỉ có `item.category_codes`); đơn vị tính (đang là danh sách tĩnh); bậc chiết khấu theo số lượng; cấu hình mã quy cách của từng vật tư (SQL chỉ có cờ `track_spec`).
- Cần thêm cột ở `item`: mô tả; thời hạn BH; nguồn gốc; diễn giải khi mua, khi bán; giá bán là đơn giá sau thuế; nhóm HHDV chịu thuế TTĐB; có chiết khấu; đặc tính.
- `item.main_unit` là NOT NULL, trong khi form MISA không bắt buộc ĐVT chính (dịch vụ có thể không có).
- `item.item_type` ghi 1 Hàng hóa, 2 Thành phẩm, 3 NVL, 4 Dịch vụ; ô "Tính chất" của MISA là Vật tư hàng hóa, Thành phẩm, Dịch vụ, Chỉ là diễn giải.
- Thêm cột cho đơn giá mua cố định theo loại tiền, đơn vị: không cần, `item_price` (PURCHASE_FIXED, có `unit`, `currency_code`) đủ dùng.
- `[XÁC NHẬN]` 03/12/2026: form vật tư **không có ô số lô, hạn dùng**: danh mục là danh sách hàng đang bán, không phải tồn kho. SQL có `track_lot`, `expiry_warning_days` nhưng không đưa lên form. Khi làm Kho cần hỏi quy tắc nhập lô trên phiếu nhập (FSD đang dựa vào `track_lot`).
- SQL có `cogs_account` (TK giá vốn) mà form MISA không có ô: chưa đưa lên form.

**Đã chốt `[XÁC NHẬN]` 03/12/2026:**
- Mã vật tư tự sinh `VT` + số, cho sửa tay.
- **Bỏ chức năng "Công thức tính số lượng"** khỏi phần mềm.
- Hộp giá theo ảnh MISA: "Nhập đơn giá bán" (bán 1, 2, 3, cố định); "Danh sách đơn giá mua cố định / gần nhất" (loại tiền, đơn vị tính, đơn giá).

**`[GIẢ ĐỊNH]`:**
- Đơn giá mua gần nhất chỉ xem (do chứng từ mua tính ra, SQL v9 không lưu), dù hộp thoại MISA trông như sửa được.
- Loại chiết khấu chỉ có "Theo %"; phép tính chuyển đổi là Nhân, Chia; 5 mã quy cách; thuế suất 0, 5, 8, 10%; ảnh tối đa 2 MB; tài khoản gợi ý vài số thường dùng.
- Không xóa vật tư đã có đơn mua; không xóa nhóm còn nhóm con hoặc vật tư; không xóa, không đổi tên đơn vị tính đang dùng.
- Chọn hàng trên đơn mua thì điền Kho ngầm định; hàng ngừng theo dõi không còn trong ô chọn.
- Số lượng tồn, giá trị tồn, đơn giá mua gần nhất là số giả, chờ phân hệ Kho và Mua.

**Chưa làm:** Sửa hàng loạt, In, Nhập excel, Danh sách chứng từ phát sinh mã quy cách, nhóm chịu thuế TTĐB; đơn mua chưa chọn được đơn vị chuyển đổi.

## 5. Quy trình thật của FoodlandJSC (thay F1 đến F5 trong FSD)

**Bán:** tổ bán lập **phiếu xuất** (chọn khách, dòng hàng, chọn lô, giá bán điền sẵn, tích "Chờ hàng về" nếu thiếu) → cất thì giá bán được ghi vào báo giá khách → kho xuất, vận chuyển giao → **kế toán** lập **chứng từ bán từ phiếu xuất** (thuế theo thuế suất của hàng) → chọn **Chưa thu** (vào công nợ) hoặc **Thu tiền ngay** (tiền mặt hoặc chuyển khoản, chọn quỹ) → khi tiền về (chuyển khoản có ủy nhiệm chi; tiền mặt do người nhận hàng mang lên kế toán) lập phiếu thu qua "Thu tiền khách hàng" → ghi sổ (kế toán hoặc ADMIN).

**Mua:** hàng về cùng hóa đơn → kho hoặc mua hàng lập chứng từ mua, nhập giá gốc và thuế → sinh phiếu nhập và lớp nhập (lô, hạn dùng) → kế toán lập phiếu chi (hoặc ủy nhiệm chi); chưa trả thì vào công nợ phải trả.

**Trả lại hàng:** loại "giảm trừ công nợ" **bắt buộc chọn chứng từ gốc** để trừ đúng đơn đang nợ. Hàng bán bị trả lại nhập kho theo lô, hạn dùng của dòng xuất gốc (đề xuất, chờ xác nhận).

**Thu chi:** phiếu thu, phiếu chi do kế toán lập từ chứng từ, hóa đơn, ủy nhiệm chi, phiếu xuất, phiếu nhập. Thêm Chuyển tiền nội bộ giữa quỹ và tài khoản ngân hàng (đề xuất 1 phiếu, chờ xác nhận).

Chi tiết từng bước và bảng phân quyền chỉnh sửa: `docs/CHANGES_FSD_DB.md` mục 3.

## 6. Dữ liệu: bản đồ nhanh (đầy đủ ở `docs/database/accounting_schema.sql` v9)

PostgreSQL 14+, 40 bảng (CHANGES thêm 1 bảng lên 41). Mọi chứng từ là **header + lines**; "Ghi sổ" ghi `general_ledger` và `inventory_ledger`, "Bỏ ghi" xóa các dòng sổ đó (`is_posted`). Số chứng từ (`doc_type`, `doc_no`) nằm trên từng phiếu, backend sinh số mới.

| Nhóm | Bảng chính |
|---|---|
| Danh mục | `account`, `branch`, `account_object` (khách hàng, NCC, nhân viên chung một bảng, có cờ `is_customer`/`is_vendor`/`is_employee`), `account_object_delivery_address`, `account_object_bank_account`, `employee_document`, `app_user`, `warehouse`, `item`, `item_unit_conversion`, `item_price` (SALE_1/2/3, SALE_FIXED, PURCHASE_FIXED), `fund_account` (quỹ CASH, tài khoản ngân hàng BANK) |
| Đơn | `quotation`, `sales_order`, `purchase_order` (+ `_line`). `status` của đơn bán và đơn mua: 4 mức ở mục 4. `quotation.status` là bộ khác, còn tạm: 0 Mới, 1 Đã gửi, 2 KH đồng ý, 3 Từ chối |
| Bán | `sales_voucher` (+ `_line`), `sales_invoice`, `sales_return` (+ `_line`) |
| Mua | `purchase_voucher` (+ `_line`), `purchase_invoice`, `purchase_cost_link`, `purchase_cost_allocation`, `purchase_return` (+ `_line`) |
| Kho | `stock_issue` (+ `_line`; loại 1 bán, 2 sản xuất, 3 xuất chi nhánh/điều chuyển, 4 khác, 5 trả hàng mua), `stock_receipt` (+ `_line`; loại 0 tồn đầu kỳ, 1 mua, 2 thành phẩm, 3 hàng bán trả lại, 4 nhận từ chi nhánh, 5 khác), `stock_issue_allocation` (dòng xuất trừ vào dòng nhập nào) |
| Quỹ | `cash_voucher` (+ `_line`; phiếu thu/chi, thu tiền khách, trả tiền NCC, nộp thuế/bảo hiểm, trả lương), `cash_count` |
| Sổ | `general_ledger`, `inventory_ledger` |
| View | `v_stock_layer` (khớp hộp thoại chọn lô), `v_inventory_balance`, `v_stock_on_hand`, `v_issue_pending_allocation`, `v_fund_balance`, `v_receivable_outstanding`, `v_payable_outstanding`, `v_voucher_list` |

Hai điều dễ sai khi dựng FE:
- Danh sách tĩnh (đơn vị tính, điều khoản thanh toán, nhóm khách, nhóm vật tư, khoản mục chi phí, mục thu/chi, mẫu hóa đơn, loại tiền...) **không có bảng**; DB chỉ lưu mã, FE giữ danh sách để chọn.
- Nhập khẩu (mua loại 3, 4), bán loại 2 đến 4 là của MISA; FoodlandJSC chỉ dùng loại thường. **Ẩn ở giao diện, giữ trong CSDL.**

## 7. Quyết định công nghệ đã chốt `[XÁC NHẬN]`

Ant Design + AG Grid **Community** (không dùng tính năng Enterprise), monorepo pnpm, kiến trúc FE feature-based. Giao diện bám sát MISA (bố cục, thanh công cụ, lưới có hàng lọc theo cột, tab, phím tắt F9/F3), hiện đại hơn về hình thức, tông xanh lá dịu. Trang danh sách: vào trang chỉ **Thêm** sáng; chọn một dòng thì Sửa, Xóa, Nhân bản sáng theo dòng đó; dòng đang chọn bị bộ lọc cột ẩn đi thì bỏ chọn (chốt 02/12/2026). Mục "Chưa sử dụng" trong tài liệu chức năng không làm ở giai đoạn đầu.

Luật mã (đã có trong `apps/web/CLAUDE.md`): chỉ `src/shared/ui` được import `antd`; `shared` không import `features`/`app`; feature khác chỉ import nhau qua `index.ts`; hook gọi `api/<tên>Api.ts` trỏ vào `src/mocks`, khi có backend chỉ thay thân hàm trong `api/`, giữ chữ ký.

## 8. Hiện trạng mã FE (kiểm tra lại trên repo thực, đừng tin hoàn toàn)

Khi bàn giao, bản mã đã đọc gồm: khung chung (thanh menu, ô tìm tính năng Ctrl+Q, menu con, tab theo module, `nav.tsx` lấy từ PDF phân tích yêu cầu), `DataGrid`, `Toolbar`, `PeriodFilterBar`, và **một trang thật**: Mua hàng → Đơn mua hàng (lưới master/detail, form Thêm/Sửa/Chi tiết, tự tính tiền). `features/catalog/items` và `suppliers` mới có API giả và hook, chưa có trang. Mọi đường dẫn khác hiện trang giữ chỗ. README FE từng ghi **chưa được biên dịch hay chạy thử**: việc đầu tiên là `pnpm install && pnpm typecheck && pnpm lint && pnpm dev` và sửa lỗi nếu có.

Điểm lệch so với quyết định 02/12 cần sửa khi làm tới Mua hàng (`packages/shared/src/purchasing.ts`, `apps/web/src/mocks/purchaseOrdersDb.ts`):
- `PurchaseOrderStatus` đang 2 mức (`pending`, `completed`) → đổi sang 4 mức theo mục 4.
- `receivedQuantity` đang là dữ liệu lưu → là số **tính từ dòng chứng từ mua** (trong mock, dựng từ mock chứng từ).
- Dòng đơn mua chưa có kho và ngày dự kiến nhận theo từng dòng; đầu đơn chưa có nhân viên mua, điều khoản thanh toán (`purchase_order` / `purchase_order_line` trong SQL có `warehouse_id`, `expected_date`). Trường của form hiện là tạm, chưa đối chiếu ảnh MISA: hỏi người dùng ảnh trước khi chỉnh.
- `computeLine` (công thức làm tròn) vẫn là `[GIẢ ĐỊNH]`. `unitPriceAfterTax = unitPrice × (1 + VAT/100)` trùng với "giá nhập = giá gốc + thuế".
- Điều hướng (`nav.tsx`): "Kiểm kê" ở Kho là **báo cáo tồn theo ngày**, không phải chứng từ; "Tính giá xuất kho" ẩn tới khi người dùng xác nhận.

## 9. Việc FE tiếp theo (theo thứ tự ROADMAP, mỗi phần xin ảnh/thông tin rồi mới làm)

1. Chạy và sửa lỗi bản hiện có; người dùng so trang Đơn mua hàng với ảnh MISA và chỉnh theme (mật độ, màu, vị trí nút).
2. Khung chung và component dùng chung còn thiếu: form chứng từ chuẩn, dropdown tìm kiếm nhiều cột, hộp thoại, cây nhóm; điều khiển bằng cấu hình.
3. Danh mục (theo `catalogGroups` trong `nav.tsx`).
4. Mua → Bán → Kho → Quỹ/Ngân hàng → Báo cáo → Bàn làm việc → Hệ thống (người dùng, phân quyền, nhật ký).
5. Làm sớm trước phiếu xuất và chứng từ bán: component dùng chung **"Chọn chứng từ nhập"** (cột: số phiếu nhập, ngày CT, kho, ĐVT, SL nhập, SL tồn, đơn giá, giá trị tồn, số lô, hạn dùng, ĐVC; F8 chọn, Ctrl+F2 xem số tồn). Nguồn dữ liệu tương ứng `v_stock_layer`.
6. Mock API phải **giả lập đúng logic** để sau chỉ thay lớp gọi: phân bổ xuất, giá vốn, tồn âm, công nợ, giá bán lấy từ báo giá khách rồi đến giá bán 1.
7. Phiếu xuất: cột "Chờ hàng về", giá bán, thành tiền; cột danh sách "Đã lập CT bán hàng", "Ngày ghi sổ kho", "Loại chứng từ". Chứng từ mua: bố cục giá gốc, thuế, giá nhập (tự tính). Chứng từ bán: nút "Lập từ phiếu xuất", chọn Chưa thu hoặc Thu tiền ngay. Tab Công nợ và hộp thoại "Thu tiền khách hàng" giống MISA.

## 10. Việc còn mở (hỏi người dùng, đừng tự quyết)

- Báo giá khách ghi lúc cất phiếu xuất, không đặt hạn hiệu lực; báo giá chính thức "KH đồng ý" có ghi vào bảng giá khách không.
- Giá vốn hiển thị cho ai (đề xuất ẩn với SALES); WAREHOUSE nhập giá nhập. Lưu ý hộp thoại chọn lô làm lộ giá nhập.
- Khóa sổ có làm không (nếu có: cột `branch.locked_until`).
- Chuyển tiền nội bộ: 1 phiếu hay 2 phiếu nối nhau. Tiền ship: khách trả thêm hay cửa hàng chịu.
- "Đợt thu nợ", "Doanh thu nhận trước": có làm không (nav hiện vẫn có). "Tính giá xuất kho": ẩn hẳn hay giữ trang giữ chỗ.
- Đối trừ, bù trừ theo từng chứng từ: để sau. Nợ khó đòi: chưa làm.
- Còn phải đối chiếu PDF "Phân tích yêu cầu phần mềm": hợp đồng mua, giảm giá, lệnh sản xuất, lắp ráp tháo dỡ, trường dữ liệu CCDC.
- Việc mở ở ROADMAP mục 5: phạm vi mở rộng (báo cáo TSCĐ, Khế ước vay, Ngân sách), "Công nợ" ở Bàn làm việc, cách khởi tạo danh mục và số dư đầu kỳ.
- Một số dòng trong tài liệu cũ còn chữ "Tâm An"; khi cập nhật thì đổi thành FoodlandJSC nhưng chỉ khi người dùng cho phép sửa FSD, SQL, ERD.

## 11. Danh sách tài liệu trong bộ bàn giao

| File | Nội dung | Ghi chú |
|---|---|---|
| `CLAUDE.md` | Hướng dẫn gốc cho Claude Code | Bản cập nhật kèm gói này |
| `docs/HANDOVER.md` | File này | |
| `docs/ROADMAP.md` | Lộ trình, quyết định công nghệ (20/11/2026) | Nguồn về phạm vi |
| `docs/CHANGES_FSD_DB.md` | Việc sửa, bỏ, thêm cho FSD và CSDL (02/12/2026) | Nguồn về quy tắc nghiệp vụ mới |
| `docs/FSD.md` | Đặc tả chức năng và user flow (bản chụp 02/12/2026, chưa áp dụng CHANGES) | Chỉ đọc, đừng sửa |
| `docs/database/accounting_schema.sql` | SQL v9, 40 bảng | Chỉ đọc, đừng sửa |
| `docs/database/ERD` | ERD v9 (xuất từ Claude artifact "Database") | Chỉ đọc, đừng sửa |
| `docs/PROJECT_OVERVIEW.md`, `BUSINESS_REQUIREMENTS.md`, `TECHNICAL_ARCHITECTURE.md` | Bối cảnh, yêu cầu, kiến trúc | `BUSINESS_REQUIREMENTS` thiếu phụ lục A, B |
