# Nạp dữ liệu ban đầu từ MISA (một lần)

Đọc dữ liệu từ CSDL MISA SME, quy đổi sang format của phần mềm, ghi vào một CSDL **trống** của phần mềm. Không phải tích hợp MISA: chỉ chạy một lần để khởi tạo.

Không đưa file dữ liệu MISA hay bất kỳ dữ liệu xuất từ đó vào repo.

## Cách chạy
1. Chạy SQL Server tạm (container `foodland-misa-tmp`, không mở cổng), chép bản sao `.smd`, `.sld` vào và `CREATE DATABASE misa ... FOR ATTACH`.
2. Tạo CSDL đích trống, chạy `db:migrate` và `db:seed` với `DATABASE_URL` trỏ vào đó.
3. Trong `backend/`: `MISA_TARGET_DATABASE_URL=<CSDL đích> npx tsx scripts/misa/import.ts` (thu nhỏ ảnh bằng `sips`, chỉ có trên macOS).
4. Xem bảng đối chiếu in ra, rồi xóa container SQL Server.

Toàn bộ chạy trong một giao dịch: lỗi giữa chừng thì CSDL đích không đổi.

## Kiểm đúng format sau khi nạp
`check.ts` đọc mọi bản ghi qua API, kiểm bằng schema của form nhập, rồi "mở và Lưu lại" một số bản ghi mỗi loại. Bước này **ghi vào CSDL**, nên chỉ chạy với máy chủ trỏ vào **bản sao** của CSDL vừa nạp:

```
CHECK_API=http://127.0.0.1:<cổng>/api CHECK_EMAIL=... CHECK_PASSWORD=... npx tsx scripts/misa/check.ts
```
Thêm `CHECK_VERBOSE=1` để in trường bị đổi.

Kết quả ngày 16/12/2026: mọi loại đạt, trừ các bản ghi vốn thiếu trên MISA:
- 11 đơn mua không có nhà cung cấp, 4 đơn bán không có khách hàng: form bắt chọn khi Lưu.
- 13 đơn mua, 2 đơn bán không có dòng hàng nhập được.
- 193 đơn mua, 21 đơn bán có tổng tiền lệch công thức của phần mềm (MISA làm tròn hoặc sửa tay; chỉ 6 đơn lệch quá 1.000đ). Giữ số của MISA; mở đơn rồi Lưu thì tính lại theo phần mềm.

## Nạp gì
- Danh mục: đơn vị tính và quy đổi, nhóm vật tư, vật tư (giá bán, giá mua cố định theo đơn vị, TK ngầm định và giá vốn, đặc tính, ảnh, mã quy cách, chiết khấu theo số lượng), kho, khách hàng, nhà cung cấp (kèm nhân viên phụ trách), nhóm, điều khoản, nhân viên (cả hồ sơ cá nhân, lương, CCCD: phần mềm chỉ cho một số vai trò xem), cơ cấu tổ chức, ngân hàng (kèm logo), tài khoản ngân hàng, khoản mục chi phí, loại công cụ dụng cụ, mục thu/chi, mã thống kê, biểu thuế tiêu thụ đặc biệt và tài nguyên, loại tiền và tỷ giá, toàn bộ hệ thống tài khoản.
- Cấu hình: tài khoản ngầm định (132 loại chứng từ; mục trùng tên lấy giá trị MISA), định khoản tự động (thay cả danh sách bằng 81 mục của MISA).
- Số dư đầu kỳ: mọi tài khoản; công nợ kèm hóa đơn và chi tiết theo nhân viên, đơn vị, đơn mua, đơn bán (cả khoản đã trả hết); tồn kho theo lô.
- Phát sinh: đơn mua (kèm số đã nhận), đơn đặt hàng (kèm số đã giao, giá trị đã xuất hóa đơn), báo giá, công cụ dụng cụ, giá bán gần nhất theo từng khách, đơn giá mua gần nhất theo vật tư.
- Chứng từ (`documents.ts`): bán hàng và mua hàng kèm hóa đơn, hàng bán trả lại, hàng mua trả lại, phiếu nhập, xuất kho (phân bổ theo lô), kiểm kê, thu chi tiền mặt và tiền gửi, chuyển tiền nội bộ. Số tiền lấy đúng của MISA, sổ cái lấy từ sổ cái MISA. Chứng từ MISA chưa ghi sổ giữ nguyên chưa ghi sổ.
- Đối trừ công nợ (`offsets.ts`, chạy sau khi nạp xong): tiền đã thu, chi trừ vào hóa đơn **cũ nhất trước** `[GIẢ ĐỊNH]`, vì MISA gần như không đối trừ theo hóa đơn. Số dư từng đối tượng không đổi; bỏ được ở "Bỏ đối trừ".

## Không nạp vì phần mềm chưa có chỗ chứa
Muốn có phải thêm bảng hoặc trường (cần người dùng duyệt):
- Trên dòng đơn hàng: phòng ban (77.095 dòng đơn mua, 5.720 dòng đơn bán), thời hạn bảo hành (7.780 dòng đơn bán, cả dòng báo giá và chứng từ bán), đặc tính (193 dòng đơn bán); số lô, hạn dùng trên 7 dòng chứng từ bán.
- Giá mua gần nhất theo từng nhà cung cấp (19.579 dòng).
- Định mức thành phẩm (65 dòng), công trình (2.016 dòng), mục đích mua hàng (5), loại tài sản cố định (16, phân hệ không dùng), nhóm ngành nghề tính thuế (410 vật tư), quận/huyện (đã nằm trong địa chỉ).
- Mẫu in, cấu hình và nhật ký của MISA.
- Dòng đơn có số lượng 0 (91 dòng đơn mua, 7 dòng đơn bán): CSDL bắt số lượng lớn hơn 0.

## Bộ dữ liệu 2026 (bản sao lưu `.mbk`, nạp 16/12/2026 vào `foodland_misa26`)
Số dư đầu kỳ 31/05/2026, chứng từ từ 06/2026 đến 11/2026. Đối chiếu: số lượng tồn theo mã và kho khớp 100%; công nợ khớp trừ một đối tượng lệch 40.000đ (MISA ghi sổ dòng khuyến mại nhưng không cộng vào tổng phiếu); số dư mọi tài khoản khớp.

Cách chạy: `RESTORE DATABASE misa` từ file `.mbk` (bản sao, gắn chỉ đọc) thay cho bước `ATTACH`.

**File sao lưu này bị hỏng trang dữ liệu** (`DBCC CHECKDB` báo lỗi ở `GeneralLedger`, `InventoryLedger`, `PUOrderDetail`, `AccountObjectLedger`, `PurchaseLedger`, nhật ký). Đã sửa trên bản khôi phục tạm: chép dữ liệu còn trong chỉ mục phụ, `DBCC CHECKTABLE (..., REPAIR_ALLOW_DATA_LOSS)` cho 3 bảng cần đọc, chèn lại dòng mất, bỏ dòng trùng. Mất hẳn 9 dòng đơn mua cũ (2018–2024, không nối với chứng từ nào). Khôi phục lại từ file này thì phải sửa lại; nên kiểm tra, bảo trì dữ liệu trên máy MISA rồi sao lưu lại.

Giới hạn của bản nạp này:
- Bút toán chứng từ nghiệp vụ khác và kết chuyển có trong sổ cái, công nợ, báo cáo nhưng phần mềm chưa có màn hình xem chứng từ.
- Bút toán bù trừ hai đối tượng 131/331 tách qua TK 3388 `[GIẢ ĐỊNH]`.
- Dòng chứng từ bán có số lượng 0 (662 dòng, tiền 0) giữ như MISA; muốn Lưu lại chứng từ phải xóa dòng đó.
- 5 lô có giá trị còn lại âm (khoảng −2,2 triệu) vì MISA tính giá bình quân, phần mềm tính theo lô; Lưu lại chứng từ xuất lô đó sẽ báo giá vốn âm.
- Giá trị tồn đầu kỳ lệch +5.771.512đ (bỏ giá trị lẻ của mã đã hết hàng).
- 2 báo giá không có khách hàng bị bỏ. Hóa đơn mua số "0000" (số tạm) không tạo bản ghi hóa đơn.
- Số đã nhận, đã giao trên vài dòng đơn thấp hơn tổng chứng từ (chứng từ vượt số MISA đếm trên đơn).

Người dùng đồng ý đóng đơn trước 2024 còn dở ở `foodland_misa26` (12.594 đơn mua, 727 đơn bán); nạp lại thì chạy lại hai lệnh ở mục "Sau khi nạp".

## Phạm vi của file MISA 2025
Bộ dữ liệu 2025: chứng từ bán có dòng hàng chỉ từ tháng 01/2025. Bán, mua trước đó chỉ còn dạng hóa đơn công nợ đầu kỳ (21.264 phải thu, 8.384 phải trả: số, ngày, số tiền; xem ở Công nợ → Chi tiết) và đơn đặt hàng, đơn mua. `[GIẢ ĐỊNH]` Chi tiết từng dòng hàng của các năm trước nằm trong file dữ liệu MISA của năm đó.

Không tạo tài khoản đăng nhập từ người dùng MISA (29): tài khoản và quyền do quản trị viên cấp trong phần mềm.

## Cách quy đổi `[GIẢ ĐỊNH]`
- Trạng thái đơn giữ nguyên như MISA.
- Số dư âm ghi sang bên đối ứng.
- Tồn kho: dòng chỉ có giá trị hoặc số lượng âm gộp vào các lô cùng mã, cùng kho; mã đã hết hàng thì bỏ giá trị lẻ.
- Giá trị lô tồn đầu kỳ lấy đúng số MISA, **chưa gồm thuế GTGT**.
- Thuế suất "không chịu thuế" của MISA để trống.
- Dòng đơn có tiền chiết khấu mà không có tỷ lệ thì suy tỷ lệ; có thuế suất mà tiền thuế bằng 0 thì để trống thuế suất.
- Đơn chỉ ghi tên đối tượng thì nối theo đúng tên (nếu chỉ một đối tượng tên đó).
- Ảnh vật tư thu nhỏ còn tối đa 480 điểm ảnh, JPEG.
- CCCD trùng chỉ giữ ở hồ sơ đầu tiên.
- Mã đối tượng, số đơn, số chứng từ trùng thì thêm đuôi `-2`, `-3`.
- Dòng đơn hàng không có mặt hàng hoặc số lượng 0 thì bỏ.
- Số đã giao: MISA đếm riêng theo chứng từ bán và theo phiếu xuất, lấy số lớn hơn; số âm (hàng trả) đưa về 0, cả với số đã nhận.
- Đơn giá mua gần nhất chỉ lấy giá VND theo đơn vị chính.

## Sau khi nạp (đã làm với CSDL thử ngày 16/12/2026)
Người dùng đồng ý đóng các đơn cũ còn dở để "Đang về", "Khách đặt" sát thực tế. Nạp lại thì chạy lại:

```sql
UPDATE purchase_order SET status = 2 WHERE status IN (0,1) AND order_date < DATE '2024-01-01';  -- 12.594 đơn
UPDATE sales_order SET status = 2 WHERE status IN (0,1) AND order_date < DATE '2024-01-01';     -- 727 đơn
```
