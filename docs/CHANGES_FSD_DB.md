> Xuất từ tài liệu Claude Docs "Tổng hợp sửa, bỏ, thêm: FSD và CSDL so với ROADMAP (FoodlandJSC)", bản 15, ngày 02/12/2026. Nguồn gốc là bản trên Claude; sửa ở đó rồi xuất lại thay vì sửa tay file này. Người dùng đã chốt **tạm** danh sách này để quay lại dựng FE; SQL, ERD và FSD **chưa được sửa**.

> **Ghi chú 14/12/2026:** các thay đổi CSDL ở mục 5 đã được đưa vào `docs/database/accounting_schema_v10.sql`. Hai chỗ trong file này đã lỗi thời: (1) mục 7 "Chứng từ Kiểm kê hàng hóa không có bảng" (đã thay bằng biên bản kiểm kê, 03/12/2026) và (2) "Điều chuyển kho: phiếu xuất loại 3, chi nhánh nhận, phiếu nhập loại 4" (nay chuyển kho một bước giữa hai kho, không chi nhánh). Xem `docs/DB_REVIEW_TRUOC_BACKEND.md`.


# Tổng hợp sửa, bỏ, thêm: FSD và CSDL so với ROADMAP (FoodlandJSC)

2026-12-02 ·

## 1. Tóm tắt

Bản này liệt kê việc cần sửa, bỏ và thêm trong FSD và CSDL (SQL, ERD) để khớp ROADMAP và quy trình thật của FoodlandJSC. FSD cần thêm nhiều nhất. CSDL chỉ thêm 1 bảng (40 lên 41), vài cột, vài view và 2 ràng buộc. FSD, SQL và ERD chưa được sửa; đây là danh sách việc để bạn duyệt trước.

**Đã chốt ngày 02/12/2026**

| Chủ đề | Quyết định |
|---|---|
| Tên đơn vị | FoodlandJSC, thay "Tâm An" ở FSD, ERD và SQL |
| Phạm vi | Theo ROADMAP: giữ toàn bộ báo cáo và có Bàn làm việc. FSD bổ sung, không thay ROADMAP |
| Trạng thái đơn bán, đơn mua | 4 mức: 0 Chưa thực hiện, 1 Đang thực hiện, 2 Hoàn thành, 3 Đã hủy. Mức 0 đến 2 tự cập nhật theo số lượng nhận (giao); mức 3 bấm tay |
| Số lượng nhận, SL đã giao | Tính từ dòng chứng từ, không lưu |
| Kiểm kê hàng hóa | Không có chứng từ riêng; là báo cáo tồn theo ngày, tính từ sổ kho |
| Hàng thiếu | Tích "Chờ hàng về" trên dòng phiếu xuất; tồn được âm, hàng nhập về tự cộng lên |
| Giá nhập | Nhập giá gốc và thuế khi hàng về; giá nhập = giá gốc + thuế |
| Giá vốn | Bằng giá nhập (đã gồm thuế). Đích danh theo lô: người dùng chọn kho, lô, phiếu nhập khi lập phiếu |
| Giá bán | Giá trong báo giá của khách nếu có, không thì giá bán 1. Tổng thanh toán = giá bán + thuế |
| Báo giá khách | Một bảng riêng lưu giá đã báo và giá đã bán gần nhất cho từng khách |
| Phiếu xuất | Mang giá bán |
| Công nợ | Chỉ chứng từ chưa thanh toán. Tính từ sổ cái TK 131 và 331 theo kiểu màn Công nợ của MISA; không có bảng sổ công nợ riêng |
| Phí ship | Giai đoạn sau, lưu trên chứng từ bán |

## 2. Phạm vi theo ROADMAP: FSD còn thiếu

FSD hiện chỉ có 6 module (Hệ thống, Danh mục, Bán hàng, Mua hàng, Kho, Quỹ) và 8 báo cáo. ROADMAP và danh sách menu MISA rộng hơn. Bảng dưới là phần cần thêm vào FSD; mục nào ghi "đối chiếu PDF" thì phải xem tài liệu chức năng xem có đang ghi "Chưa sử dụng" không, vì mục đó không làm ở giai đoạn đầu.

| Module | FSD còn thiếu | Việc làm |
|---|---|---|
| Bàn làm việc | Chưa có. MISA có 8 tab: Tổng quan tài chính, Doanh thu, Chi phí, Lãi lỗ, Công nợ, Tồn kho, Quy trình nghiệp vụ, Thông báo | Thêm module M7. Số liệu lấy từ sổ cái và các view, không thêm bảng. Làm sau cùng theo ROADMAP. Tab Công nợ: ROADMAP còn hỏi có làm không |
| Ngân hàng | Chỉ có loại chứng từ thu, chi tiền gửi | Thêm màn Ngân hàng dùng chung khuôn với Quỹ, kèm Chuyển tiền nội bộ (mục 5). Đối chiếu ngân hàng: cần ảnh. Ngân hàng điện tử: đề xuất không làm vì cần kết nối bên ngoài |
| Quỹ | Thiếu báo cáo Dự báo thu chi công nợ | Thêm báo cáo, tính từ hạn thanh toán và tồn quỹ (mục 6) |
| Mua hàng | Thiếu Hợp đồng mua, Giảm giá hàng mua, Nhận hóa đơn, Đối trừ chứng từ, Bù trừ công nợ, tab Công nợ | Nhận hóa đơn: CSDL đã có (`invoice_receipt_type` = 2), chỉ thiếu màn. Hợp đồng, giảm giá: đối chiếu PDF. Đối trừ, bù trừ: xem mục 9 |
| Bán hàng | Thiếu Giảm giá hàng bán, Xuất hóa đơn, Đề nghị ghi nhận doanh thu, Đối trừ, Bù trừ, tab Công nợ | Thêm vào FSD; tab Công nợ theo mục 3. Đợt thu nợ, Doanh thu nhận trước: chờ bạn xác nhận (mục 7, mục 9) |
| Kho | Điều chuyển kho mới là phiếu xuất loại 3, chưa có luồng đủ hai đầu. Chưa có Lệnh sản xuất, Lắp ráp tháo dỡ | Thêm luồng điều chuyển kho (mục 3). Lệnh sản xuất, lắp ráp: đối chiếu PDF, CSDL mới có production_order_no dạng chữ. Chứng từ Kiểm kê: bỏ, là báo cáo (mục 6, mục 7). Tính giá xuất kho: ẩn, chờ bạn xác nhận (mục 7) |
| Báo cáo | Mới có B1 đến B8 | ROADMAP giữ toàn bộ báo cáo trong tài liệu chức năng. Thêm các báo cáo thấy trong ảnh MISA (mục 6); danh sách đầy đủ lấy từ PDF |
| Công cụ dụng cụ | Chưa có | Thêm module theo PDF: khai báo đầu kỳ, ghi tăng, sổ theo dõi. CSDL chưa có bảng nào; cần ảnh và thông tin trường trước khi thiết kế |
| TSCĐ, Tiền lương, Khế ước vay | Chưa có | Danh mục (loại TSCĐ, ký hiệu chấm công, biểu tính thuế TNCN) thuộc phạm vi. Nhập liệu, báo cáo TSCĐ, Khế ước vay, Ngân sách: ROADMAP chờ bạn xác nhận |
| Danh mục | Thiếu Tài khoản kết chuyển, Tài khoản ngầm định, Định khoản tự động, Cơ cấu tổ chức, Ngân hàng | Chốt cách lưu khi làm danh mục: danh sách tĩnh trên FE hay bảng |
| Hệ thống | Chưa có Nhật ký. Khóa sổ chỉ nhắc ở bảng vai trò, chưa có đặc tả | Thêm Nhật ký (ROADMAP bước 4) và Khóa sổ (mục 5) |

## 3. Quy trình cần sửa trong FSD

Các luồng dưới thay F1 đến F5 trong FSD và thêm luồng công nợ. (Sửa ngày 04/12/2026: **người bán lập chứng từ bán, phiếu xuất sinh kèm**; bản trước ghi nhầm là tổ bán lập phiếu xuất trước.)

### F1. Bán hàng (thay luồng cũ)

1. Người bán (SALES) lập chứng từ bán có "Kiêm phiếu xuất kho": chọn khách, thêm dòng hàng.
2. Ô mã hàng hiện bảng số lượng tồn và các giá bán; chọn xong tự mở hộp thoại tồn của mặt hàng theo phiếu nhập: số phiếu nhập, ngày, kho, ĐVT, SL nhập, SL tồn, đơn giá, giá trị tồn, số lô, hạn dùng. Người dùng chọn kho, lô, phiếu nhập lấy hàng (phím F8 như MISA). Giá vốn của dòng bằng đơn giá của lô đã chọn.
3. Đơn giá bán điền sẵn: giá trong báo giá của khách nếu có, không thì giá bán 1. Sửa tay được.
4. Hàng thiếu: tích "Chờ hàng về", để trống lô, giá vốn bằng 0 đến khi hàng nhập về. Hàng còn tồn mà chưa đủ vẫn trừ âm; người bán sau sẽ thấy tồn âm.
5. Chọn Chưa thu (vào công nợ, nhập hạn thanh toán) hoặc Thu tiền ngay (tiền mặt hoặc chuyển khoản). Cất: sinh phiếu xuất kho, giá vừa bán được ghi vào bảng báo giá khách.
6. Kho xuất hàng cho bên vận chuyển giao. Dòng đang chờ xem tại Kho → Chờ hàng về. Chứng từ còn dòng chờ (hoặc không kiêm phiếu xuất) ở trạng thái chưa xuất hàng; xuất đủ thì đã xuất.
7. Thuế theo thuế suất của hàng; tổng thanh toán = giá bán + thuế.
8. Chưa thu: khi tiền về (chuyển khoản có ủy nhiệm chi, tiền mặt do người nhận mang lên) kế toán lập phiếu thu qua Thu tiền khách hàng, chọn chứng từ công nợ để trừ.
9. Ghi sổ do kế toán hoặc ADMIN.

### F2. Mua hàng

1. Hàng về, kho hoặc bộ phận mua hàng lập chứng từ mua: nhập giá gốc và thuế từng dòng; giá nhập tự tính = giá gốc + thuế.
2. Loại 1 sinh phiếu nhập kho và lớp nhập (lô, hạn dùng). Giá nhập là giá vốn của lớp.
3. Dòng phiếu xuất đang "Chờ hàng về" hoặc tồn âm: khi cất phiếu nhập, hệ thống hiện các dòng đang chờ để phân bổ (ai cũng phân bổ được; đủ hàng thì điền sẵn, thiếu thì người dùng tự nhập từng đơn; đồng ý một lần). Phần để lại xem và phân bổ ở Kho → Chờ hàng về. Hệ thống cập nhật giá vốn và sổ kho. Đơn được xuất đủ thì phiếu xuất lấy ngày hoàn thành. Phân bổ nhầm thì "Bỏ phân bổ" trên phiếu nhập.
4. Chưa trả: vào công nợ phải trả với hạn thanh toán. Khi hàng về và có hóa đơn, kế toán lập phiếu chi (Trả tiền nhà cung cấp) hoặc ủy nhiệm chi.

Phần phân bổ chi phí mua hàng giữ nguyên.

### F3. Thu chi và công nợ

- Phiếu thu, phiếu chi do kế toán lập từ chứng từ, hóa đơn, ủy nhiệm chi, phiếu xuất hoặc phiếu nhập. Thu chi ngay trên chứng từ bán, mua là trường hợp phụ.
- Công nợ chỉ sinh ra từ chứng từ bán, mua ở trạng thái Chưa thanh toán.
- Màn Công nợ (tab Công nợ của Bán hàng và Mua hàng): mỗi khách hoặc NCC một dòng với số phải thu theo hóa đơn, số thu trước hoặc giảm trừ khác, số còn phải thu. Bên dưới là phân tích nợ theo tuổi (trước hạn; quá hạn 1-30, 31-60, 61-90, 91-120, trên 120 ngày) và danh sách chứng từ của đối tượng đang chọn (ngày, số CT, hạn thanh toán, phải thu, đã thu, còn phải thu, tình trạng).
- Công nợ theo từng đơn: theo đơn đặt hàng, đơn mua gắn trên dòng chứng từ.
- Lịch sử thay đổi công nợ: mở sổ chi tiết công nợ của đơn, khách hoặc NCC. Mỗi lần công nợ đổi (chứng từ bán chưa thu, phiếu thu, hàng trả lại giảm trừ công nợ) là một dòng có ngày, số chứng từ, số tiền. Bỏ ghi sổ thì dòng biến mất.
- Thêm Chuyển tiền nội bộ giữa quỹ và tài khoản ngân hàng, và báo cáo Dự báo thu chi công nợ.

### F4. Trả lại hàng

- Trả lại hàng **bán**: **bắt buộc** chứng từ bán gốc (`[XÁC NHẬN]` 07/12/2026), giữ đúng quy định 02/12. Chỉ hàng mua là không bắt buộc.
- Trả lại hàng bán và mua, trả/nhận tiền mặt: **bỏ ô chọn quỹ** (`[XÁC NHẬN]` 07/12/2026). Khi làm BE cần nới `ck_sret_fund`, `ck_pret_fund` (và FSD dòng "nhận tiền ngay bắt buộc có quỹ") để `fund_id` không bắt buộc; sửa SQL phải báo người dùng trước.
- Trả lại hàng **mua** (đổi ngày 05/12/2026): **không bắt buộc** chứng từ mua gốc. Hàng đã bán không trả lại được. Đổi hàng thì phiếu trả có tổng tiền bằng 0. Không đổi trạng thái đơn mua.
- Hàng bán bị trả lại nhập kho theo lô và hạn dùng của dòng xuất gốc, đơn giá nhập bằng giá vốn của lô đó (đề xuất, xem mục 9).

### F5. Kho

- Điều chuyển kho: kho xuất lập phiếu xuất loại 3 (kho xuất, chi nhánh nhận, kho nhập); kho nhận lập phiếu nhập loại 4 từ phiếu xuất đó, mỗi phiếu xuất chỉ nhập một lần. Chuyển giữa hai kho cùng chi nhánh thì chi nhánh nhận là chính chi nhánh đó, vì CSDL bắt buộc có chi nhánh nhận.
- Bỏ Tính giá xuất kho: giá vốn đã nằm sẵn theo lô được chọn.
- Kiểm kê hàng hóa là báo cáo (mục 6). Bỏ "kiểm kê hàng" khỏi dòng Thủ kho trong bảng vai trò ở FSD.

### Trạng thái đơn bán, đơn mua

- SL nhận (SL đã giao) bằng 0 ở mọi dòng: 0 Chưa thực hiện.
- Có dòng lớn hơn 0 nhưng chưa đủ hết: 1 Đang thực hiện.
- Mọi dòng đủ hoặc vượt: 2 Hoàn thành.
- Người dùng bấm Hủy: 3 Đã hủy, giữ nguyên dù SL thay đổi.

### Phân quyền cần sửa (mục 6 của FSD)

- SALES: lập chứng từ bán kèm phiếu xuất; sửa bảng giá bán 1/2/3 và báo giá khách (hiện chỉ xem danh mục hàng hóa); không ghi sổ.
- WAREHOUSE: tạo, sửa chứng từ mua chưa ghi sổ để nhập giá gốc, thuế khi hàng về (hiện chỉ xem mục Mua hàng).
- Giá vốn: **SALES được xem** (chốt 04/12/2026).

## 4. Quy tắc giá và ánh xạ vào CSDL

Bốn loại giá chạy theo một chuỗi: giá gốc và thuế (kho, mua hàng nhập) → giá nhập → giá vốn của lô → giá bán (tổ bán, marketing chỉnh) → tổng thanh toán.

| Giá | Quy tắc đã chốt | Nơi lưu trong CSDL |
|---|---|---|
| Giá gốc | Kho hoặc mua hàng nhập khi hàng về, chưa thuế | purchase_voucher_line.unit_price_oc |
| Thuế | Thuế suất VAT của dòng | purchase_voucher_line.vat_rate, vat_amount |
| Giá nhập | Tự tính = giá gốc + thuế | purchase_voucher_line.unit_price_after_tax_oc |
| Giá vốn | Bằng giá nhập (đã gồm VAT) của lô được chọn, tính đích danh | stock_issue_line.unit_cost qua stock_issue_allocation (số lượng, đơn giá, thành tiền theo từng dòng nhập) |
| Giá bán | Ưu tiên giá trong báo giá của khách; không có thì giá bán 1. Giá bán chưa thuế, sửa tay được | stock_issue_line.sale_unit_price, sale_amount (mới); nguồn giá: customer_price, item_price (SALE_1/2/3, SALE_FIXED) |
| Tổng thanh toán | Giá bán + thuế | sales_voucher_line (thuế theo item.vat_rate) |

### Báo giá khách

- Bảng customer_price lưu giá theo khách và mặt hàng: giá đã báo hoặc giá bán lần gần nhất. Lần sau chứng từ bán tự điền giá này.
- Ghi hoặc ghi đè khi cất chứng từ bán. **Báo giá chính thức (bảng quotation) khi cất cũng ghi vào đây (`[XÁC NHẬN]` 07/12/2026)**; cái nào ghi sau thì thắng. Sửa giá trong báo giá thì đổi theo, xóa báo giá thì bỏ giá đó. Báo giá hết hạn không tự bỏ giá, người dùng tự sửa hoặc xóa.
- Khớp theo đơn vị tính: một dòng cho ĐVC (đơn vị tính chính), một dòng cho mỗi ĐVT quy đổi nếu đã từng bán theo ĐVT đó.

### Giá vốn gồm VAT

- Giá vốn gồm VAT nên lãi gộp trong phần mềm này thấp hơn MISA (MISA tách VAT đầu vào ra tài khoản 1331). Báo cáo ghi chú rõ điều này để không bị hiểu là sai số.
- Phía mua, giá trị nhập kho (value_amount) luôn gồm VAT; bỏ cách tách 1331 đang có trong ghi chú SQL.
- Hàng "Chờ hàng về": giá vốn bằng 0 tới khi được phân bổ lô sau khi hàng về; lúc đó giá vốn và sổ kho được cập nhật.

### Vận chuyển (giai đoạn sau)

- Khi có trang theo dõi vận chuyển, thao tác "Đặt ship" lưu giá ship vào chứng từ bán (cột sales_voucher.shipping_fee).
- Còn phải hỏi: tiền ship khách trả thêm hay cửa hàng chịu. Nếu khách trả thì cộng vào tổng thanh toán; nếu cửa hàng chịu thì tính vào chi phí bán hàng.

## 5. Thay đổi CSDL (SQL v9 và ERD)

Chỉ thêm một bảng (40 thành 41 bảng) và vài cột. Chưa sửa SQL hay ERD; việc này làm khi bắt đầu viết Backend, sau khi bạn duyệt danh sách dưới đây.

### Thêm mới

| Mục | Nội dung | Lý do |
|---|---|---|
| Bảng customer_price | Cột: account_object_id, item_id, unit (rỗng = ĐVC), unit_price, source (SALE, QUOTATION, MANUAL), source_doc_no, updated_by, updated_at. Khóa duy nhất: (account_object_id, item_id, COALESCE(unit, '')) | Lưu báo giá khách và giá bán lần gần nhất để lần sau tự điền |
| stock_issue_line.is_waiting_stock | BOOLEAN, mặc định FALSE | Cột tích "Chờ hàng về" |
| stock_issue_line.sale_unit_price, sale_amount | Chỉ dùng cho phiếu xuất loại 1 | Phiếu xuất mang giá bán |
| View v_debt_ledger | Sổ chi tiết công nợ dựng từ general_ledger, tài khoản 131 và 331, theo đối tượng, kèm sales_order_id, purchase_order_id | Lịch sử công nợ theo đơn, khách, NCC; không cần bảng sổ riêng |
| View v_customer_debt | Tổng hợp theo khách và NCC: phải thu theo hóa đơn, thu trước hoặc giảm trừ khác, còn phải thu, phân tích tuổi nợ | Màn Công nợ giống MISA |
| branch.locked_until | DATE, cho phép rỗng | Khóa sổ (chỉ làm nếu bạn duyệt ở mục 9) |

### Sửa

| Mục | Sửa gì | Lý do |
|---|---|---|
| v_receivable_outstanding, v_payable_outstanding | Thêm điều kiện is_posted; trừ thêm hàng trả lại giảm trừ công nợ đã ghi sổ | Hiện không lọc ghi sổ và bỏ qua hàng trả lại |
| sales_return | CHECK: settlement_method = 'OFFSET_DEBT' bắt buộc có chứng từ gốc (sales_voucher_id). Không áp cho purchase_return (05/12/2026); sales_return giữ bắt buộc (07/12/2026) | Trừ đúng đơn đang nợ |
| cash_voucher | Thêm INTERNAL_TRANSFER vào doc_type và reason_code; quỹ đích nằm ở cash_voucher_line.bank_fund_id | Chuyển tiền nội bộ |
| Trạng thái đơn bán, đơn mua (sales_order, purchase_order) | Ghi chú status: 0 Chưa thực hiện, 1 Đang thực hiện, 2 Hoàn thành, 3 Đã hủy. Số lượng nhận hoặc đã giao tính từ dòng chứng từ, không lưu. Báo giá (quotation) giữ bộ trạng thái riêng, còn tạm: 0 Mới, 1 Đã gửi, 2 KH đồng ý, 3 Từ chối | Đã chốt 4 trạng thái |
| Ghi chú giá vốn | Giá vốn đã gồm VAT; chỉ tính đích danh qua stock_issue_allocation; bỏ ghi chú "tính giá xuất kho" và bình quân | Đã chốt cách tính giá |
| Tên đơn vị | Đổi Tâm An thành FoodlandJSC ở đầu SQL và ERD | Đổi tên |

### Không thay đổi

- Tồn kho tại một ngày: tính từ inventory_ledger theo posting_date (đầu kỳ = tổng nhập trừ xuất của các ngày trước ngày bắt đầu). Không tạo bảng kiểm kê hay bảng tồn từng ngày. Nếu sau này chậm thì thêm bảng chốt tồn theo tháng làm bộ nhớ đệm.
- Không có bảng sổ công nợ riêng; công nợ lấy từ sổ cái.
- Giữ nguyên các loại chứng từ khác trong CSDL; bỏ ẩn ở giao diện (mục 7).

## 6. Báo cáo cần bổ sung hoặc sửa

ROADMAP giữ toàn bộ danh sách báo cáo MISA, FSD chỉ có B1 đến B8. Dưới đây là các báo cáo đã có ảnh MISA và quy tắc tính. Phần còn lại của danh sách sẽ đối chiếu với PDF Phân tích yêu cầu.

| Báo cáo | Bộ lọc và cột chính | Cách tính |
|---|---|---|
| Kiểm kê hàng hóa (Tổng hợp tồn kho) | Lọc theo khoảng ngày, kho, nhóm hàng. Cột: tồn đầu kỳ, nhập, xuất, tồn cuối kỳ (số lượng và giá trị) | Nhập, xuất = tổng trong khoảng ngày, tách theo receipt_type và issue_type. Tồn đầu kỳ = tổng (nhập trừ xuất) các ngày trước ngày bắt đầu, từ inventory_ledger. Tồn cuối kỳ = đầu kỳ + nhập − xuất |
| Sổ chi tiết vật tư hàng hóa | Theo mặt hàng, khoảng ngày. Cột: ngày, số phiếu, diễn giải, đơn giá nhập, đơn giá bán, nhập, xuất, tồn | Từ inventory_ledger; đơn giá bán lấy từ dòng phiếu xuất |
| Sổ chi tiết bán hàng | Theo khách, mặt hàng, khoảng ngày. Cột: số lượng, giá bán, doanh thu, thuế, giá vốn, lãi gộp | Giá vốn đích danh gồm VAT; ghi chú trên báo cáo |
| Công nợ phải thu, phải trả | Theo khách hoặc NCC; phải thu theo hóa đơn, thu trước hoặc giảm trừ khác, còn phải thu; tuổi nợ theo hạn thanh toán | View v_customer_debt (mục 5) |
| Sổ chi tiết công nợ | Theo khách, NCC hoặc đơn; mỗi dòng là một lần công nợ đổi | View v_debt_ledger |
| Dự báo thu chi công nợ | Theo hạn thanh toán các chứng từ chưa thanh toán | Từ các view công nợ |

### Quy tắc chung

- Báo cáo chỉ lấy chứng từ đã ghi sổ.
- Xem lại đầu kỳ ở quá khứ luôn ra đúng số vì tính từ sổ theo ngày ghi sổ, không cần lưu ảnh tồn.
- Bỏ ghi sổ thì số liệu trên mọi báo cáo tự điều chỉnh.

## 7. Bỏ, ẩn, để giai đoạn sau

### Bỏ khỏi FSD (không làm)

- Chứng từ Kiểm kê hàng hóa: kiểm kê là báo cáo tồn theo ngày, không có phiếu, không có bảng.
- Chức năng Tính giá xuất kho: giá vốn tính đích danh theo lô được chọn. Menu Kho trong FE hiện vẫn có mục này; ẩn đi cho tới khi bạn xác nhận.
- Bảng sổ công nợ riêng: dùng sổ cái 131, 331.
- Đợt thu nợ và Doanh thu nhận trước: chưa kết luận. Bản trước của tài liệu này ghi "Chưa sử dụng" nhưng điều hướng FE hiện vẫn có hai mục này, nên cần bạn xác nhận có làm hay không.

### Ẩn ở giao diện, giữ trong CSDL

- Phiếu bán hàng loại 2 đến 4 và phiếu mua hàng loại 3, 4: FoodlandJSC chỉ dùng loại thường. Khi cần bật lại thì không phải đổi CSDL.
- NH điện tử: FSD đề xuất, ROADMAP chưa chốt; không dựng cho đến khi bạn xác nhận.

### Giai đoạn sau

- Theo dõi vận chuyển và đặt ship (giá ship trên chứng từ bán).
- Khóa sổ, nếu chưa chốt ở mục 9.
- Bảng chốt tồn theo tháng, chỉ khi truy vấn tồn kho chậm.
- Nhật ký hệ thống (nằm ở cuối thứ tự FE của ROADMAP).
- Kết nối hóa đơn điện tử.

## 8. Ảnh hưởng tới Frontend

Thứ tự dựng FE theo ROADMAP giữ nguyên: khung chung, danh mục, Mua, Bán, Kho, Quỹ và Ngân hàng, Báo cáo, Bàn làm việc, Hệ thống. Các quy tắc mới đưa vào đúng lúc làm tới từng phần.

| Phần | Việc cần làm | Khi nào |
|---|---|---|
| Đơn mua hàng (mock đang có) | Đổi sang 4 trạng thái; cột "Số lượng nhận" tính từ dòng chứng từ; kho và ngày dự kiến nhận theo từng dòng | Ngay khi làm Mua hàng |
| Hộp thoại Chọn chứng từ nhập | Component dùng chung: số phiếu nhập, ngày, kho, ĐVT, SL nhập, SL tồn, đơn giá, giá trị tồn, số lô, hạn dùng, ĐVC. Phím F8 chọn, Ctrl+F2 xem số tồn | Trước phiếu xuất và chứng từ bán |
| Phiếu xuất kho | Cột "Chờ hàng về", giá bán, thành tiền; cột danh sách: Đã lập CT bán hàng, Ngày ghi sổ kho, Loại chứng từ; lọc nhanh dòng đang chờ hàng | Khi làm Kho và Bán |
| Chứng từ mua hàng | Bố cục giá gốc, thuế, giá nhập (tự tính) | Khi làm Mua hàng |
| Chứng từ bán hàng | Nút "Lập từ phiếu xuất"; chọn Chưa thu hoặc Thu tiền ngay; tổng thanh toán = giá bán + thuế | Khi làm Bán hàng |
| Tab Công nợ và hộp thoại Thu tiền khách hàng | Màn giống MISA: bảng đối tượng, tuổi nợ, danh sách chứng từ | Khi làm Bán và Mua |
| Báo cáo | Các báo cáo ở mục 6, có bộ lọc theo ngày và ghi chú giá vốn gồm VAT | Khi làm Báo cáo |
| Mock API | Thêm dữ liệu giả cho báo giá khách, lô nhập, phân bổ xuất, để giao diện chạy đúng quy tắc giá | Trước Kho và Bán |

Logic phân bổ xuất, giá vốn, tồn âm và công nợ phải được giả lập trong mock API, để khi viết Backend chỉ việc thay lớp gọi.

## 9. Việc còn mở

### Mặc định đang đề xuất, chờ bạn xác nhận

| Điểm | Đề xuất |
|---|---|
| Báo giá khách | Ghi khi cất chứng từ bán hoặc cất báo giá, cái nào sau thì thắng; không tự hết hạn; xóa báo giá thì bỏ giá của nó |
| Giá vốn | Gồm VAT của lô được chọn |
| Ai thấy giá vốn | **Đã chốt 04/12/2026:** SALES cũng được xem, cùng kế toán, kho, ADMIN |
| Ai nhập giá nhập | WAREHOUSE (và bộ phận mua hàng) nhập giá gốc, thuế |
| Hàng trả lại | Nhập kho theo lô, hạn dùng và giá vốn của dòng xuất gốc |
| Nợ khó đòi | Không làm ở giai đoạn đầu |
| Đối trừ, bù trừ công nợ từng chứng từ | Để sau; trước mắt giảm trừ qua hàng trả lại và thu trước |
| Khóa sổ | Có hay không; nếu có thì dùng branch.locked_until |
| NH điện tử | Không dựng |

### Cần bạn chốt thêm

- Chuyển tiền nội bộ: một phiếu (quỹ nguồn, quỹ đích) hay hai phiếu thu và chi nối nhau. Đề xuất một phiếu.
- Tiền ship: khách trả thêm hay cửa hàng chịu.
- Đợt thu nợ và Doanh thu nhận trước: có làm không. Điều hướng FE hiện vẫn có hai mục.
- Tính giá xuất kho: ẩn hẳn khỏi menu Kho (đề xuất, vì giá vốn đích danh) hay giữ trang giữ chỗ.
- Ở "Chọn chứng từ nhập" bạn viết "chứng từ mua"; mình hiểu là hộp thoại chọn lô khi lập phiếu xuất và chứng từ bán. Nếu là chứng từ mua thì báo lại.

### Còn phải đối chiếu với PDF Phân tích yêu cầu

Hợp đồng mua, Giảm giá, Lệnh sản xuất, Lắp ráp tháo dỡ, trường dữ liệu CCDC; các dòng nào trong bảng mục 2 ghi "đối chiếu PDF".

### Chưa động đến

FSD, SQL v9, ERD, repo và git đều giữ nguyên. Khi bạn duyệt xong mục 5 mình mới sửa SQL và ERD (lúc bắt đầu Backend), và chỉ sửa FSD khi bạn đồng ý.
