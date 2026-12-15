# HANDOVER.md — Bàn giao cho Claude Code (VS Code)

> Bàn giao ngày 02/12/2026. Đây là file đọc đầu tiên, sau `CLAUDE.md`. Viết và trả lời bằng **tiếng Việt**.
> Đơn vị tên là **FoodlandJSC**. Các tài liệu cũ còn chữ "Tâm An" (FSD, SQL, ERD) là tên cũ của cùng dự án.

## 1. Dự án là gì, đang ở đâu

- Phần mềm quản lý nội bộ cho FoodlandJSC (thực phẩm, khoảng 55 nhân sự, khoảng 20 người dùng đồng thời), thay MISA SME 2022 bản offline. MISA vẫn chạy song song, hai hệ thống độc lập hoàn toàn. Phần mềm phục vụ **quản trị nội bộ**, không ra số liệu kế toán chính thức.
- Người dùng là web developer (NodeJS, React, TypeScript). Họ làm việc với Claude Code trên VS Code và tự quản lý git, tự push.
- **Giai đoạn hiện tại: dựng Frontend mã thật** (React + TypeScript, Ant Design, AG Grid Community, monorepo pnpm) với dữ liệu giả sau một lớp API giả. Chưa có backend, chưa có database.
- Ngày 02/12/2026 người dùng **chốt tạm** ba tài liệu dữ liệu (FSD, SQL v9, ERD) kèm danh sách thay đổi trong `docs/CHANGES_FSD_DB.md`, để quay lại dựng FE. SQL và ERD **chưa được sửa**; các thay đổi dự kiến chỉ áp dụng khi bắt đầu viết Backend. Nghĩa là: FE dựng theo FSD + CHANGES; đừng sửa SQL/ERD.

### Hiện trạng 15/12/2026 (thay cho mô tả "chưa có backend" ở các phần khác)

- Đã có Backend (`backend/`, NestJS + PostgreSQL, xem `backend/README.md`) và FE đã nối vào API thật.
- FE **không còn dữ liệu giả** (`frontend/apps/web/src/mocks` đã xóa) `[XÁC NHẬN]`; cần dữ liệu thử thì chạy `pnpm db:seed:demo` trong `backend/`.
- Chưa kết nối ngân hàng điện tử và nguồn tỷ giá ngân hàng.
- Triển khai `[ĐỀ XUẤT]`: Docker trên một máy chủ Linux, sao lưu CSDL mỗi đêm, xem `deploy/README.md`. Chưa chốt máy chủ, địa chỉ truy cập và nơi chép bản sao lưu.

## Nhập và xuất Excel (15/12/2026)

- `[XÁC NHẬN]` Nhập Excel làm theo cách riêng, không cần giống hộp nhập khẩu của MISA; mục đích là đưa dữ liệu vào phần mềm.
- `[XÁC NHẬN]` Xuất Excel theo đúng bảng chính đang hiện: bảng có gì thì xuất ra như thế.
- Xuất (`shared/grid/exportGrid.ts`, `shared/lib/excel.ts`): file `.xlsx` thật; cột đang hiện theo thứ tự trên màn hình, dòng sau khi lọc và sắp xếp, dòng tổng; báo cáo giữ tiêu đề hai tầng, dòng nhóm, dòng cộng. Mọi trang danh sách đều có nút Xuất excel (kể cả Người dùng, các tab Số dư đầu kỳ); hộp Nhập tồn kho có nút riêng, xuất cả cột thuế. Chưa có nút xuất: màn Vai trò và quyền, lịch sử hoạt động và thiết bị trong Tài khoản cá nhân `[ĐỀ XUẤT]` (không phải bảng dữ liệu nghiệp vụ).
- Nhập (`shared/import/`, backend `modules/import`): Khách hàng, Nhà cung cấp, Vật tư hàng hóa, Tồn kho đầu kỳ. Xem trước rồi mới ghi; dòng lỗi bị bỏ, dòng khác vẫn ghi. Nhận tên cột của file mẫu, file xuất từ phần mềm và file xuất từ MISA.
- `[ĐỀ XUẤT]` cần xác nhận: đơn vị tính, nhóm chưa có thì tự tạo (nhập vật tư còn tự tạo kho); mã đã có thì bỏ qua, trừ khi chọn "Cập nhật cả mã đã có" (chỉ ghi các cột có dữ liệu trong file); điện thoại dài hơn 50 ký tự thì cắt và ghi đủ vào Diễn giải.
- `[XÁC NHẬN]` 15/12/2026: giá trị tồn đầu kỳ **phải gồm thuế GTGT** để lãi lỗ và giá bán tính đúng (không theo MISA). Lô lưu giá trị gồm thuế và phần thuế riêng (`stock_receipt_line.amount`, `vat_amount`); đối chiếu với số dư TK kho và báo cáo sổ cái vẫn lấy phần chưa thuế, như cách A.
  - Hộp "Nhập tồn kho": cột Đơn giá và Giá trị là **chưa thuế**, thêm % GTGT, Tiền thuế GTGT (sửa tay được), Giá trị gồm thuế. % GTGT điền theo mặt hàng.
  - Nhập Excel: mặc định coi giá trị trong file là chưa thuế (file MISA) rồi cộng thuế; chọn "Đã gồm thuế" cho file xuất từ trang Tồn kho. Thuế suất lấy cột trong file, không có thì theo mặt hàng; cả hai đều trống thì lô không có thuế và được cảnh báo.
  - Lô tồn đầu kỳ đã nhập trước đó không tự cộng thêm thuế; mở hộp nhập tay gõ % GTGT, hoặc nhập lại file với "Cập nhật cả mã đã có".
- `[GIẢ ĐỊNH]` Dịch vụ, dòng diễn giải nhập từ Excel mà trống đơn vị tính thì đặt là "Lần" (có cảnh báo trong bản xem trước).

## Kỳ kế toán, khóa sổ và sao lưu theo năm (15/12/2026)

- `[XÁC NHẬN]` Khác MISA (mỗi năm một bộ dữ liệu), phần mềm này dùng **một CSDL chạy liên tục qua các năm**. Cuối năm **khóa sổ ngày 31/12**; số dư đầu năm sau tự lấy từ cuối năm trước, không nhập lại. Số dư ban đầu chỉ nhập một lần lúc bắt đầu dùng.
- **Khóa sổ** (Hệ thống → Khóa sổ, chỉ quản trị viên): chứng từ có ngày hạch toán **từ ngày khóa trở về trước** không thêm, sửa, xóa được, kể cả đưa chứng từ mới về kỳ đã khóa. Chặn ở CSDL (migration 0024, trigger trên chứng từ bán, mua, trả hàng, kho, quỹ, bù trừ công nợ, công cụ dụng cụ và sổ cái) nên nhập Excel và mọi đường ghi khác đều bị chặn; thông báo "Đã khóa sổ đến ngày dd/mm/yyyy...". Không khóa tới ngày chưa tới. Mở khóa và đổi ngày khóa đều ghi vào Nhật ký truy cập. Đơn đặt hàng, báo giá không bị khóa (không ghi sổ).
- `[GIẢ ĐỊNH]` Tồn kho đầu kỳ (phiếu nhập OPN ngày 31/12) cũng nằm trong kỳ khóa: khóa tới 31/12 thì không sửa được số dư đầu kỳ của năm đó. Số dư ban đầu (tab Nhập số dư ban đầu) chưa bị chặn khi khóa sổ.
- **Ngày của số dư đầu kỳ** lưu ở `app_setting` key `opening_date` (mặc định 31/12 năm trước lúc cập nhật CSDL, sửa ở Khóa sổ khi chưa khóa). Trước đây suy từ năm hiện tại nên sang năm mới tuổi nợ đầu kỳ bị lệch một năm; nay dùng ngày đã lưu cho tuổi nợ, ngày mặc định khi nhập tồn đầu kỳ và khai báo CCDC đầu kỳ.
- Bỏ nút "Cập nhật từ DL năm trước" ở các tab số dư: chỉ là số mô phỏng và không còn ý nghĩa khi dùng một CSDL liên tục.
- **Sao lưu chia theo năm** (`deploy/backup.sh`): `backups/<năm>/foodland-<ngày giờ>.dump` (hằng ngày, xóa sau `BACKUP_KEEP_DAYS`) và `backups/<năm>/chot-nam-<năm>.dump` (bản chốt năm, lập một lần ở lần sao lưu đầu tiên sau khi khóa sổ hết 31/12, **không tự xóa**). Mỗi file là bản đầy đủ, khôi phục riêng được (`./restore.sh 2026/chot-nam-2026.dump`). Thư mục một năm chép đi lưu riêng được. Quy trình cuối năm: khóa sổ 31/12 → `docker compose run --rm backup now`.
- Đã dựng thử bằng Docker trên máy phát triển 15/12/2026 (`deploy/`, cổng 8080): migrate, tạo quản trị viên, đăng nhập, sao lưu theo năm, bản chốt năm, `restore.sh` đều chạy được. Chưa chạy trên máy chủ thật. Bản Cloudflare Pages ở mục trên vẫn là bản FE dữ liệu giả cũ (không có backend), chưa cập nhật.

- **Link Cloudflare cho người khác dùng (15/12/2026)**: `https://foodland-noibo.pages.dev` nay là bản có backend thật (thay bản FE dữ liệu giả cũ 09–11/12). `deploy/cloudflare-pages.sh` mở tunnel `cloudflared` về Docker trên máy chạy, sinh Pages Function chuyển `/api/*` qua tunnel rồi `wrangler pages deploy`. Địa chỉ tunnel nhanh đổi khi khởi động lại; chạy lại script để cập nhật. `[CHƯA RÕ]` Máy chủ công ty thật và tên miền cố định chưa có; nên bật Cloudflare Access. Chi tiết ở `deploy/README.md`. Cùng ngày: cookie đăng nhập đặt `Secure` (`COOKIE_SECURE=true`), thêm header bảo mật gồm CSP chỉ cho phép tài nguyên cùng nguồn (đã thử mọi màn hình và xuất excel dưới CSP, không lỗi). `[CHƯA LÀM]` Giới hạn tốc độ request theo IP (cần đọc IP thật từ `CF-Connecting-IP`), 2FA, Cloudflare Access (người dùng tự bật trên Cloudflare).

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
| Kiểm kê hàng hóa | **ĐÃ THAY ngày 03/12/2026: có biên bản kiểm kê**, xem mục "Tồn kho và Kiểm kê". (Quyết định cũ: Không có chứng từ, không có bảng. Là **báo cáo tồn theo ngày** (đầu kỳ, nhập, xuất, cuối kỳ), tính từ sổ kho. Nhập/xuất = cộng trong khoảng ngày. Tồn đầu kỳ = tổng (nhập − xuất) các ngày trước ngày bắt đầu; không lưu ảnh tồn.) |
| Hàng thiếu | Cột tích **"Chờ hàng về"** trên dòng phiếu xuất để kho biết. Hàng còn tồn thì cứ trừ, **tồn được âm**; ai bán sau sẽ thấy tồn âm; hàng nhập về tự cộng lên và được phân bổ vào dòng xuất đang chờ; **ai phân bổ cũng được** (kho, mua hàng, bán hàng) (04/12/2026). |
| Giá nhập | Kho hoặc mua hàng nhập **giá gốc** và **thuế (VAT)** khi hàng về; **giá nhập = giá gốc + thuế** (tự tính). |
| Giá vốn | **Bằng giá nhập, đã gồm VAT.** Tính **đích danh**: khi lập phiếu xuất hoặc chứng từ bán, người dùng chọn kho, lô, phiếu nhập trong hộp thoại "Chọn chứng từ nhập"; lựa chọn lưu ở `stock_issue_allocation`. Không dùng bình quân hay FIFO tự động. |
| Giá bán | Giá trong **báo giá của khách** nếu có, không thì **giá bán 1**. Giá bán **chưa thuế**, sửa tay được. **Tổng thanh toán = giá bán + thuế.** Giá bán 1/2/3, cố định do bên bán, marketing, thị trường chỉnh. |
| Báo giá khách | Một bảng riêng (`customer_price`, mới) lưu giá đã báo và giá đã bán gần nhất cho từng khách và mặt hàng, để lần sau tự điền. |
| Phiếu xuất | Mang **giá bán**. Phiếu xuất bán hàng **sinh kèm chứng từ bán** ("Kiêm phiếu xuất kho"); đổi ngày 04/12/2026, xem mục 5. |
| Công nợ | Chỉ chứng từ ở trạng thái **chưa thanh toán** mới thành công nợ. Báo cáo và màn công nợ **theo kiểu màn Công nợ của MISA**, dựng từ sổ cái TK 131 và 331 theo khách hoặc NCC. **Không có bảng sổ công nợ riêng.** Phải theo dõi theo từng đơn và có lịch sử thay đổi. |
| Phí ship | Giai đoạn sau: trang theo dõi vận chuyển có thao tác "Đặt ship", lưu giá ship trên chứng từ bán. Chưa làm. |
| Điều chuyển kho | Thêm vào FSD: phiếu xuất loại 3 → phiếu nhập loại 4. |

### Giá vốn và thuế GTGT trên sổ cái (15/12/2026) `[XÁC NHẬN]`

- **Sổ cái** ghi giá vốn theo giá **chưa thuế** (bán, xuất khác, khách trả lại): thuế đầu vào đã ở TK 1331, nên TK 156 khớp với hàng tồn chưa thuế.
- **Giá lô, giá vốn trên chứng từ, tồn kho, báo cáo bán hàng và Bàn làm việc** giữ nguyên **gồm thuế** (quyết định 02/12/2026), dùng cho phân tích lãi lỗ và định giá bán.
- Vì vậy giá vốn trên báo cáo tài chính (lấy từ sổ cái) thấp hơn giá vốn trên báo cáo bán hàng đúng bằng phần thuế.
- Tồn kho đầu kỳ và phiếu nhập lập tay (sản xuất, khác) ghi sổ đúng giá người dùng nhập `[GIẢ ĐỊNH]`.
- Trả lại hàng mua: phí vận chuyển, chi phí mua hàng đã tính vào lô của hàng trả được chuyển vào giá vốn (Nợ 632 / Có 1562) vì nhà cung cấp không hoàn lại.
- Đơn giá trả khác giá mua `[XÁC NHẬN]` 15/12/2026: công nợ (hoặc tiền thu lại) giảm theo giá trả; TK 156 giảm đúng giá lúc mua; phần chênh vào giá vốn (trả thấp hơn: Nợ 632 / Có 156; trả cao hơn: Nợ 331 / Có 632).
- Chọn lô trên phiếu trả thì đơn giá trả tự lấy giá mua (chưa thuế, chưa phí) của lô đó, người nhập vẫn sửa được.

### Quyết định bổ sung khi làm Đơn mua hàng (02/12/2026) `[XÁC NHẬN]`

- **Tình trạng đơn mua** (**ĐÃ THAY ngày 04/12/2026**, xem mục "Chứng từ mua hàng": quay lại tính theo số lượng nhận. Nội dung cũ: 4 mức "Chưa thực hiện", "Đang thực hiện", "Đã thực hiện", "Đã hủy bỏ". Tự cập nhật chỉ hai mức: chưa có chứng từ mua tham chiếu tới đơn là "Chưa thực hiện", đã có là "Đã thực hiện". "Đang thực hiện" và "Đã hủy bỏ" do người mua tự đặt khi cần. Đơn bán: chưa hỏi.
- **Dòng đơn mua** có Kho và Ngày dự kiến nhận.
- **Lưới** có mật độ gần MISA: dòng thấp, kẻ dọc, dòng tổng thẳng dưới cột, ngày căn giữa, tình trạng là chữ thường.
- Danh sách có nút **Nhân bản**. Điều khoản thanh toán có thêm mục "TM" sau DK008.
- **Đơn giá sau thuế** tự tính = đơn giá (giá gốc) + tiền thuế.
- **Chữ trên nút** dùng cách nói dễ hiểu đang có ("Chi tiết", "Xuất excel"), không đổi theo MISA ("Xem", "Xuất khẩu"); mọi nút xuất đều ghi "Xuất excel" `[XÁC NHẬN]` 15/12/2026. Thanh công cụ danh sách giữ nguyên.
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

### Danh mục Nhân viên (FE dựng 03/12/2026, chờ duyệt)

- Trường theo ảnh MISA. Nhân viên là `account_object` (cờ `is_employee`), dùng chung dữ liệu với khách hàng, NCC; có ô "Là khách hàng", "Là nhà cung cấp". Xóa ở một danh sách chỉ bỏ vai trò đó.
- `[XÁC NHẬN]` 03/12/2026: **loại hợp đồng cố định 4 loại**: 1 năm, 2 năm, vô thời hạn, cộng tác viên.
- `[XÁC NHẬN]` 03/12/2026: danh sách có cột **Mã số thuế** và vẫn giữ Giới tính.
- `[XÁC NHẬN]` 03/12/2026: **Cơ cấu tổ chức** là cây nhiều cấp, người dùng tự thêm (Danh mục → Cơ cấu tổ chức, và nút "+" ở ô Đơn vị). "Cấp tổ chức" gõ tự do, có gợi ý. `[GIẢ ĐỊNH]` cột danh sách (mã, tên, cấp, ngừng theo dõi) vì chưa có ảnh; không xóa đơn vị gốc, đơn vị còn đơn vị con hoặc nhân viên.
- **CSDL chưa có chỗ (xét khi viết Backend, chưa sửa SQL):** giới tính; lương thỏa thuận; hệ số lương; lương đóng BH; loại hợp đồng; số người phụ thuộc; ĐT cố định. `[XÁC NHẬN]` 03/12/2026: **thêm bảng mới cho cơ cấu tổ chức** (hiện `account_object.department` chỉ lưu mã).
- SQL có `nationality`, `tax_deduction_start_date`, bảng `employee_document` mà form trong ảnh không có: chưa đưa lên form.
- `[XÁC NHẬN]` 03/12/2026: **lương, CCCD, ngày sinh chỉ ADMIN và HR được xem.** SQL v9 chưa có vai trò HR (`role_code` có CHECK: ADMIN, ACCOUNTANT, WAREHOUSE, SALES, PURCHASING) nên **phải thêm vai trò HR** khi viết Backend. Áp dụng cả khi nhân viên hiện ở form khách hàng, NCC và khi xuất file. FE chưa chặn vì chưa có đăng nhập; làm ở phân hệ Hệ thống.
- `[GIẢ ĐỊNH]` mã tự sinh `NV` + số; thứ tự các cột đầu danh sách (ảnh đã cuộn ngang); số CMND không được trùng (theo SQL); không xóa nhân viên đã đứng tên NV mua hàng; nhân viên ngừng theo dõi không còn trong ô chọn.

### Tồn kho và Kiểm kê (03/12/2026)

**Kiểm kê `[XÁC NHẬN]`, thay quyết định 02/12:** thủ kho đếm số thực tế, so với phần mềm; có chênh lệch thì **lập biên bản kiểm kê**. Hệ quả: cần **bảng mới** (biên bản và dòng) khi viết Backend. `CHANGES_FSD_DB.md` và FSD còn ghi theo quyết định cũ, chưa sửa. Đã dựng bản FE ngày 04/12/2026 (Kho → Kiểm kê), xem dưới.

**Trang Tồn kho (Kho → Tồn kho; bản mẫu FE, chờ duyệt):** xem tồn tập trung, thay cho việc ghép Tổng hợp tồn kho, Sổ chi tiết vật tư và Sổ chi tiết bán hàng. Mỗi mặt hàng một dòng; ô cảnh báo bấm để lọc; chi tiết theo kho, theo lô, thẻ kho, đã bán cho ai, đang về và khách đặt. Không cần bảng mới (dựa trên `v_stock_on_hand`, `v_stock_layer` và các dòng chứng từ).

`[XÁC NHẬN]` 03/12/2026:
- Phiếu nhập **cho nhập hạn sử dụng, được bỏ trống**.
- "Khách đặt" chỉ có số khi có đơn đặt hàng; chứng từ bán có thể tham chiếu đơn đặt hàng hoặc không.
- **Giá trị tồn** (kèm giá nhập theo lô) cho mua hàng, bán hàng, kế toán, **thủ kho** (04/12: thủ kho toàn quyền nghiệp vụ kho) xem. Chưa chặn trên FE vì chưa có đăng nhập.
- Cảnh báo sắp hết hạn khi còn **3 tháng** (một ngưỡng chung, không dùng `item.expiry_warning_days`).
- Hàng chậm bán: để tới khi làm báo cáo, thống kê.

`[GIẢ ĐỊNH]`: ADMIN cũng xem giá trị tồn; có thể bán = tồn − khách đặt; đủ bán = tồn / (lượng xuất bán 30 ngày / 30); đang về = số chưa nhận của đơn mua "Chưa thực hiện" và "Đang thực hiện"; lô sắp theo hạn gần nhất trước; thẻ "Đã hết hạn" tách riêng; mức tối thiểu lấy từ vật tư.

"Hàng cần đẩy" trong ảnh chỉ là tên một kho.

Dữ liệu kho trong FE là **số giả** (`mocks/inventoryDb.ts`), chưa sinh từ chứng từ. Nút "Đặt mua", "Chuyển kho" chưa làm.

**Bảng kiểm kê (FE dựng 04/12/2026, chờ duyệt):** theo ảnh MISA: danh sách và chi tiết; form có tab Kiểm kê, Thành viên tham gia, Kết quả xử lý; lưới Số lượng (sổ, kiểm kê, chênh lệch), Phẩm chất (còn tốt, kém, mất), Xử lý. Chưa có bảng trong CSDL.
- "Lập PN" đã làm (04/12), xem mục "Phiếu nhập kho".
- **Chưa làm:** "Lập PX" (chờ ảnh form phiếu xuất kho; phiếu xuất phải chọn lô đích danh), Kiểm kê giá trị, Nhập excel kết quả, Đính kèm, In, Tham chiếu. Tích "Đã xử lý chênh lệch" hiện không đổi tồn.
- `[GIẢ ĐỊNH]`: số `BBKK` + 5 chữ số; thêm dòng bằng cách chọn từng mặt hàng; số kiểm kê mặc định bằng số sổ; còn tốt = kiểm kê − kém − mất; Xử lý tự ghi Nhập kho / Xuất kho theo dấu chênh lệch; đã xử lý vẫn sửa, xóa được.

### Chứng từ mua hàng (FE dựng 04/12/2026, chờ duyệt)

**`[XÁC NHẬN]` 04/12/2026:**
- Nhà cung cấp giao thiếu thì đơn mua là **"Đang thực hiện"**; nhập đủ mọi dòng thì **"Đã thực hiện"**. Một đơn mua được **tham chiếu tới nhiều phiếu nhập**. Chưa nhận gì là "Chưa thực hiện"; "Đã hủy bỏ" do người mua đặt.
- Trang Tồn kho **bỏ cột "Bán 30 ngày", "Đủ bán (ngày)"**; thống kê theo dõi để vào Bàn làm việc khi làm. (10/12/2026: bỏ hẳn, không làm.)

Đã dựng (Mua hàng → Mua hàng hóa/dịch vụ): danh sách; form theo ảnh cho loại 1 (nhập kho) và 2 (không qua kho); chưa thanh toán / thanh toán ngay; tab Phiếu nhập hoặc Chứng từ ghi nợ, Phiếu chi, Hóa đơn; tab dòng Hàng tiền, Thuế, Thống kê, Chi phí. Chọn đơn mua của nhà cung cấp để lấy phần chưa nhận. Chứng từ loại 1 sinh lô (số lô, hạn dùng) vào Tồn kho; số nhận và tình trạng đơn mua tính từ chứng từ. Loại 3, 4 (nhập khẩu) vẫn ẩn theo mục 6 dù đã nhận ảnh.

`[GIẢ ĐỊNH]`:
- `[XÁC NHẬN]` 04/12/2026: tồn kho đổi **ngay khi Cất**.
- Giá trị nhập kho = thành tiền − chiết khấu + thuế (theo "giá vốn gồm VAT"); **chưa cộng chi phí mua hàng**.
- Người mua đặt "Đang thực hiện" tay thì khi nhận đủ vẫn tự chuyển "Đã thực hiện". Cho nhận vượt số đặt.
- Số tự sinh `NK` + 6 số, phiếu chi `PC` + 5 số; TK công nợ 331, thanh toán ngay 1111, TK thuế 1331.
- Cột danh sách chứng từ mua, cột lưới loại 2, hộp "Chọn đơn mua hàng" (chưa có ảnh). Hình thức thanh toán: Tiền mặt, Chuyển khoản; hóa đơn: kèm, không kèm.
- Chứng từ có lô đã xuất thì không sửa, xóa.
- Mock: chứng từ mẫu sinh từ đơn mua mẫu nhưng không cộng vào tồn mẫu.

**Chưa làm:** Ghi sổ, Nhận HĐ, Sửa nhanh, phân bổ chi phí và chiết khấu, Xem công nợ, nhắc việc, lập phiếu chi thật (chờ phân hệ Quỹ), đơn vị chuyển đổi trên dòng.

### Phiếu nhập kho (FE dựng 04/12/2026, chờ duyệt)

**`[XÁC NHẬN]` 04/12/2026:**
- Phiếu nhập sinh từ chứng từ mua **khác** phiếu nhập lập trực tiếp ở Kho; phiếu xuất cũng vậy.
- Hàng bán bị trả lại **tạo lô mới** theo số phiếu nhập.
- "Đơn giá nhập kho" như bản đang dựng.
- Lệnh sản xuất: MISA có form nhưng công ty chưa từng dùng, **tạm bỏ qua**, cần thì phát triển sau.
- **"Cất" chính là lưu**: tồn kho đổi ngay khi cất.

Đã dựng (Kho → Nhập/xuất kho):
- Danh sách cột theo MISA, gồm cả phiếu nhập mua hàng. Phiếu mua hàng mở bằng form chứng từ mua; sửa, xóa tại Mua hàng.
- Form lập trực tiếp, 3 loại theo ảnh: Thành phẩm sản xuất, Hàng bán bị trả lại, Khác. Mỗi loại đúng bộ trường và cột Hàng tiền, Thống kê.
- Phiếu sinh lô vào Tồn kho; số phiếu `NK` dùng chung dãy với chứng từ mua.
- Bảng kiểm kê: "Lập PN" lập phiếu "Khác" cho phần thừa, tham chiếu số bảng kiểm kê, mỗi bảng một lần.

`[GIẢ ĐỊNH]`:
- TK Có điền sẵn: 154 (thành phẩm), 632 (hàng trả lại), 3381 (khác).
- Đơn giá điền sẵn = giá mua của hàng gồm thuế. Với hàng trả lại, chọn "Số phiếu xuất" thì lấy giá vốn, kho, hạn dùng của lô đã xuất.
- "Đơn giá nhập kho" có hai lựa chọn: Lấy từ giá xuất kho, Nhập đơn giá bằng tay.
- "Người giao hàng" của thành phẩm sản xuất chọn từ nhân viên; "Đối tượng" của loại Khác là khách, NCC hoặc nhân viên.
- Số lệnh sản xuất, số CT hàng trả lại gõ tay (chưa có hai chức năng này).
- Chỉ đổi loại khi thêm mới; lô đã xuất thì không sửa, xóa phiếu.

**Khi làm BE:** SQL v9 đã có `stock_receipt` (loại 2, 3, 5). `ck_sr_purchase` chỉ cho `employee_id` ở phiếu mua, trong khi phiếu hàng trả lại có "NV bán hàng"; chưa có cột lưu cách lấy đơn giá nhập.

**Chưa làm:** phiếu xuất kho (chờ ảnh), phiếu nhập từ chuyển kho (loại 4), Ghi sổ, Sửa nhanh, thêm nhanh đối tượng ở loại Khác, thành phẩm và mã quy cách trên dòng.

### Chứng từ bán hàng (FE dựng 04/12/2026, chờ duyệt)

Đã dựng (Bán hàng → Bán hàng), theo ảnh MISA:
- Danh sách (lọc Kỳ, Trạng thái, Lập HĐ) và lưới dòng hàng bên dưới.
- Form: Kiêm phiếu xuất kho, Lập kèm hóa đơn, Chưa thu tiền hoặc Thu tiền ngay; tab Chứng từ ghi nợ hoặc Phiếu thu, Phiếu xuất, Hóa đơn; tab dòng Hàng tiền, Thuế, Giá vốn, Thống kê, Khác. Đủ cả 4 loại: loại 2 và 4 có thuế xuất khẩu, thông tin hợp đồng, vận đơn và không thu tiền ngay; loại 3, 4 có đơn vị giao đại lý hoặc ủy thác.
- **"Chọn chứng từ nhập"** (dùng chung, sẽ dùng cho phiếu xuất): chọn đích danh lô; F8 chọn, Ctrl+F2 xem số tồn.
- "Kiêm phiếu xuất kho": trừ đúng lô, hoặc "Chờ hàng về" (tồn được âm); phiếu xuất hiện ở Nhập/xuất kho. Sửa, xóa chứng từ thì tồn trả lại.
- Giá bán điền sẵn: giá đã bán gần nhất cho khách (giả lập `customer_price`), chưa có thì giá bán 1.
- **"Chọn chứng từ tham chiếu"** theo ảnh, gắn ở chứng từ bán và phiếu nhập kho.

**`[XÁC NHẬN]` 04/12/2026:**
- **Người bán lập chứng từ bán**, phiếu xuất sinh kèm (không phải tổ bán lập phiếu xuất trước).
- **Cần dùng cả 4 loại bán** (thay mục 6 về phần bán).
- **Tổ bán được xem giá vốn (giá gốc) và tồn kho** để bán tốt hơn (người dùng đổi ý trong ngày; thay quyết định ẩn giá vốn trước đó). FE không ẩn theo vai trò.
- Hộp "Chọn chứng từ nhập" cho **chọn một lần nhiều phiếu nhập**; phần mềm tách dòng theo thứ tự trong danh sách, phần còn thiếu thành dòng riêng.
- Mua hàng loại 3, 4 (nhập khẩu) **tạm ẩn**.
- TK điền sẵn xem lại khi làm phân hệ Kế toán.
- "Lô" ở công ty tính theo **số phiếu nhập**; giao diện gọi là "Số phiếu nhập".

`[GIẢ ĐỊNH]`:
- Cột "Số phiếu nhập" và "Chờ hàng về" thêm ngay ở tab Hàng tiền để thao tác nhanh.
- Mỗi dòng lấy từ một phiếu nhập. Không cho xuất quá số còn, không cho chọn phiếu nhập có ngày sau ngày xuất.
- Số tự sinh: chứng từ `B` + 6 số, phiếu thu `PT` + 5, chuyển khoản `BC` + 5 (tab "Báo có"), phiếu xuất `XK` + 6.
- TK: công nợ 131, thu ngay 1111 hoặc 1121, giá vốn 632, thuế 33311, thuế xuất khẩu 3333; TK Có của đại lý 331, của ủy thác 3388.
- Xuất khẩu: thuế GTGT điền sẵn 0, thuế xuất khẩu lấy theo hàng và không cộng vào tổng thanh toán. Mới có VND.
- Bên giao đại lý, bên ủy thác chọn trong khách hàng và nhà cung cấp. Chỉ đổi loại khi thêm mới.
- Thêm cột "Loại chứng từ" ở danh sách.
- "Hàng KM": đơn giá 0, vẫn trừ kho. Đổi khách thì lấy lại giá bán cho các dòng.
- Hình thức TT trên hóa đơn: TM/CK (chưa thu), Tiền mặt, CK. Trạng thái lọc: Chưa thu tiền, Đã thu tiền.

**Khi làm BE:** `sales_voucher` chưa có cột cho tab Khác (in kèm bảng kê, số, ngày, tên mặt hàng chung, địa điểm giao hàng, điều khoản khác), người nhận hóa đơn và TK ngân hàng nằm ở `sales_invoice`. `ck_sv_fund` bắt buộc chọn quỹ khi thu tiền ngay nhưng MISA không hỏi (đang hỏi người dùng). **Cho 4 loại bán còn thiếu:** `sales_voucher_line` chưa có giá tính thuế, thuế suất, tiền thuế, TK thuế xuất khẩu và số khế ước; `sales_voucher` chưa có đơn vị đại lý hoặc ủy thác, số và ngày hợp đồng, địa điểm nhận hàng, số vận đơn, số container, đơn vị vận chuyển.

**Chưa làm:** lập từ báo giá và đơn đặt hàng, Ghi sổ, Lập HĐ, Lập phiếu xuất, Sửa nhanh, phân bổ chiết khấu, Xem công nợ, nhắc việc, In, gửi email/Zalo.

**Chọn mã hàng và phiếu nhập** (`[XÁC NHẬN]` 04/12/2026): ô "Mã hàng" mở bảng Mã hàng, Tên hàng, Số lượng tồn (có "+" thêm nhanh, tìm không dấu); **chỉ chứng từ bán hàng** có thêm Giá bán 1, 2, 3, Giá bán cố định; chọn xong tự mở hộp "Chọn chứng từ mua, nhập VTHH" để chọn lô. Bảng chọn mã hàng này dùng cho **mọi chứng từ** (bán, đơn mua, chứng từ mua, phiếu nhập kho, kiểm kê), giá bán chỉ hiện khi bán; hộp chọn lô chỉ ở nơi xuất hàng.

**Lấy từ nhiều phiếu nhập** (`[XÁC NHẬN]` 04/12/2026): dùng hết phiếu không đủ số trước, phần thiếu lấy từ phiếu đủ; tích thêm không làm mất phiếu đã tích.
`[GIẢ ĐỊNH]`: số lượng gõ ngay trong hộp chọn lô; hộp có nút "Chờ hàng về"; gõ số vượt phiếu đang lấy thì hộp mở lại; dịch vụ hoặc không "Kiêm phiếu xuất kho" thì không mở. Số lượng tồn là tổng các kho. Nhiều phiếu cùng không đủ số thì lấy theo thứ tự tích. Hộp không tự tích phiếu nào, trừ phiếu dòng đang lấy hoặc khi chỉ có một phiếu.

### Chờ hàng về: phân bổ phiếu nhập (FE dựng 04/12/2026, người dùng đang thử)

**`[XÁC NHẬN]` 04/12/2026:**
- **Ai phân bổ cũng được**: kho, mua hàng, bán hàng (không giới hạn quyền). Không phải mở sửa từng chứng từ bán.
- **Không ưu tiên đơn cũ**: hiện hết đơn đang cần hàng, người dùng tự quyết đơn nào xuất trước. FE: đủ hàng cho mọi đơn thì điền sẵn, thiếu thì để trống cho người dùng nhập.
- Bỏ tích "Kiêm phiếu xuất kho" thì **không sinh phiếu xuất**, chỉ lưu chứng từ bán.
- Chứng từ bán không "Kiêm phiếu xuất kho" hoặc còn dòng "Chờ hàng về" thì ở trạng thái **chưa xuất hàng**; xuất đủ thì **đã xuất**, đơn xong. Người bán chỉ cần nhìn trạng thái này, không cần thông báo riêng.
- Thử phương án: hỏi phân bổ ngay khi cất phiếu nhập, kèm trang "Chờ hàng về" (không tự động hoàn toàn).
- **Phiếu xuất lấy ngày đơn được xuất đủ** (ngày hạch toán và ngày chứng từ của phiếu xuất; ngày chứng từ bán không đổi). Áp dụng cả khi đơn đủ hàng nhờ sửa tay.
- **Có nút "Bỏ phân bổ"** trên phiếu nhập kho và chứng từ mua qua kho.

Đã dựng:
- Cất phiếu nhập kho hoặc chứng từ mua qua kho mà mặt hàng đang có đơn chờ ở đúng kho: hiện hộp thoại điền sẵn, sửa số được, **Đồng ý** một lần cho nhiều chứng từ, hoặc **Để sau**.
- Kho → **Chờ hàng về**: mọi dòng còn chờ; chọn nhiều dòng để phân bổ, đổi được phiếu nhập nguồn. Con số đơn đang chờ hiện ở menu Kho.
- Chứng từ bán: nhãn "Chưa xuất hàng" hoặc "Đã xuất hàng"; cột "Đã xuất hàng" ở danh sách theo cùng quy tắc.
- Phân bổ chỉ bổ sung phiếu nhập và giá vốn; giá bán, tổng tiền không đổi. Dòng được đáp ứng một phần hoặc từ nhiều phiếu nhập thì tách dòng.

`[GIẢ ĐỊNH]`:
- Danh sách đơn chờ xếp theo ngày chứng từ (chỉ để dễ xem, không phải thứ tự ưu tiên).
- Trang "Chờ hàng về" điền sẵn lấy phiếu có hạn dùng gần nhất trước; người dùng xem số phiếu nhập và bấm Đồng ý mới ghi.
- Ngày hoàn thành là ngày bấm phân bổ (không trước ngày phiếu nhập đã lấy). Đơn mới đủ một phần thì phiếu xuất giữ ngày cũ. Một chứng từ bán có một phiếu xuất, nên cả dòng giao trước cũng theo ngày hoàn thành.
- "Bỏ phân bổ" chỉ gỡ các đơn lấy hàng của phiếu đó **qua phân bổ**; đơn chọn phiếu ngay lúc bán giữ nguyên. Đơn bị gỡ thì phiếu xuất trở về ngày chứng từ bán.
- Chứng từ không kiêm phiếu xuất không nằm trong danh sách chờ (chưa có phiếu xuất để phân bổ).
- Phiếu nhập đã được phân bổ thì không sửa, xóa được; bấm "Bỏ phân bổ" trước.

**Khi làm BE:** không cần thêm bảng, trường. Dòng chờ lấy từ `v_issue_pending_allocation`; phân bổ ghi vào `stock_issue_allocation` (một dòng xuất nhận nhiều phiếu nhập, nên **không phải tách dòng bán** như FE giả lập). Trạng thái xuất hàng suy ra từ phiếu xuất và phân bổ, không lưu riêng. Khi đơn đủ hàng phải cập nhật ngày của `stock_issue` và sổ kho. "Bỏ phân bổ" cần biết dòng nào từng chờ hàng: giữ `stock_issue_line.is_waiting_stock` = TRUE cả sau khi phân bổ. Cần kiểm tra quyền và khóa dòng khi hai người cùng phân bổ.

### Trả lại hàng mua (FE dựng 05/12/2026, chờ người dùng duyệt)

Mua hàng → Trả lại hàng mua. Danh sách và form theo ảnh MISA.

`[XÁC NHẬN]` 05/12/2026:
- Chứng từ mua gốc không bắt buộc; ô "Tham chiếu" dẫn tới hóa đơn trả lại hàng mua.
- **Hàng đã bán thì không trả lại được**, không lấy lô khác bù vào, không để tồn âm.
- Đổi hàng (giao hỏng, đổi lô): lập phiếu trả với tổng tiền bằng 0, chỉ quản lý số lượng. Nhà cung cấp giao bù thế nào phần mềm không theo dõi.
- Trả hàng không liên quan đơn mua: đơn giữ nguyên trạng thái.

Đã làm: Giảm trừ công nợ hoặc Thu tiền mặt; "Trả lại hàng trong kho" (sinh phiếu xuất, hiện ở Nhập/xuất kho) hoặc không qua kho (Chứng từ giảm công nợ, tab Thống kê); tab Phiếu thu, Hóa đơn; cửa sổ "Hóa đơn trả lại hàng mua"; "Nhập số CT mua hàng" và hộp "Chọn chứng từ mua hàng" để nạp dòng.

`[GIẢ ĐỊNH]`:
- Cột "Số phiếu nhập" thêm vào lưới. Dòng lấy từ chứng từ mua thì xuất đúng lô của chứng từ đó, tối đa bằng số lô còn; dòng nhập tay thì chọn lô qua hộp "Chọn chứng từ mua, nhập VTHH" (không có "Chờ hàng về").
- Danh sách chọn chỉ hiện chứng từ mua còn hàng trả được; một phiếu trả có thể lấy nhiều chứng từ mua của cùng một nhà cung cấp.
- Đơn giá lấy theo giá mua sau chiết khấu, sửa được, được bằng 0; giá trị phiếu xuất là giá vốn của lô.
- Số tự sinh: XK + 6 số, PT + 5 (chung dãy với bán hàng), MTL + 5, số hóa đơn 7 số.
- Ô "Trả lại hàng trong kho" chỉ đổi khi thêm mới. "Sửa" ở cửa sổ hóa đơn chỉ đổi thông tin hóa đơn.
- Cột bị khuất trên ảnh: tab Thống kê (sau "Hợp đồng mua"), hộp chọn chứng từ mua (từ "ĐVT"). Lưới hàng tiền không qua kho chưa có ảnh: bỏ Kho, lô; "TK kho" thành "TK chi phí".
- Chứng từ mua đã có hàng trả lại thì không sửa, xóa được.
- Dữ liệu giả: thêm 3 chứng từ mua mẫu đứng sau lô tồn sẵn để thử.

**Chưa làm:** Ghi sổ, Bỏ ghi, Sửa nhanh, công nợ, In. Ô chọn quỹ khi thu tiền mặt: không làm (người dùng chốt 07/12/2026).

**Khi làm BE:** không cần thêm bảng, trường (`purchase_return_line.purchase_voucher_line_id`, `stock_issue_allocation` đã đủ; chứng từ gốc ở header để trống được). `ck_pret_fund` bắt buộc có quỹ khi thu tiền mặt trong khi form MISA không có ô quỹ.


### Báo giá (FE dựng 07/12/2026, chờ người dùng duyệt)

Bán hàng → Báo giá. Danh sách và form theo ảnh MISA.

Đã làm: danh sách (Kỳ, Từ, Đến, Lấy dữ liệu; cột Ngày báo giá, Số báo giá, Hiệu lực đến, Khách hàng, Địa chỉ, Mã số thuế, Ghi chú; lưới "Chi tiết" bên dưới). Form: Khách hàng (có "+"), Địa chỉ, Mã số thuế, Người liên hệ, Ghi chú, NV bán hàng, Tham chiếu; Số báo giá, Ngày báo giá, **Hiệu lực đến (không bắt buộc)**; một tab "1. Hàng tiền" (Mã hàng, Tên hàng, Hàng khuyến mại, ĐVT, Số lượng, Đơn giá, Thành tiền, Tỷ lệ CK, Tiền chiết khấu, % thuế GTGT, Tiền thuế GTGT); tổng Tiền hàng, Tiền chiết khấu, Tiền thuế GTGT, Tổng tiền. Không có Ghi sổ vì báo giá không ghi sổ.

`[XÁC NHẬN]` 07/12/2026:
- **Giá trong báo giá là giá của khách cho lần bán sau.** Cất báo giá là ghi (`customer_price`, nguồn QUOTATION). Báo giá hoặc lần bán nào ghi sau thì giá đó thắng; sửa giá trong báo giá thì giá đổi theo; **xóa báo giá thì giá của nó không còn** (quay về giá bán gần nhất hoặc giá bán 1).
- **Báo giá hết hạn không tự bỏ giá.** Người dùng tự sửa hoặc xóa báo giá.

`[GIẢ ĐỊNH]`:
- Số tự sinh BG + 4 chữ số, sửa được. Hiệu lực đến không được trước ngày báo giá (theo SQL `ck_quote_valid`).
- Bảng chọn mã hàng có giá bán như ở chứng từ bán. Ảnh MISA không có ô trạng thái nên `quotation.status` chưa dùng.

**Chưa làm:** Gửi email/Zalo, In.

**Khi làm BE:** không thêm bảng, trường; `quotation` và `quotation_line` đã đủ cột. `customer_price` phải biết giá lấy từ báo giá nào để xóa báo giá thì bỏ giá đó (cột `source`, `source_doc_no` đã có trong đề xuất).

### Đơn đặt hàng (FE dựng 07/12/2026, chờ người dùng duyệt)

Bán hàng → Đơn đặt hàng. Danh sách và form theo ảnh MISA.

Đã làm: danh sách (Kỳ mặc định "Năm nay"; cột Tình trạng, Ngày đơn hàng, Số đơn hàng, Ngày giao hàng, Khách hàng, Diễn giải, Giá trị đơn hàng, Giá trị đã xuất hóa đơn, Nhân viên bán hàng; hai tab dưới "Hàng hóa, dịch vụ" và "Bán hàng"). Form: ô "Lập từ Báo giá / Lập từ Hợp đồng bán", Khách hàng, Địa chỉ, MST, Người nhận hàng, Diễn giải, NV bán hàng, Điều khoản TT, Số ngày được nợ, Tham chiếu; Ngày đơn hàng, Số đơn hàng, Tình trạng, Ngày giao hàng, Tính giá thành; tab "1. Hàng tiền" và "2. Khác" (Địa điểm giao hàng chọn từ nơi giao của khách, Điều khoản khác); nút "Xem SL tồn chưa đặt hàng".

**Liên kết với chứng từ bán** (theo ảnh MISA 07/12/2026): ở đầu chứng từ bán có ô "Lập từ ..." (7 nguồn: Báo giá, Đơn đặt hàng, Hợp đồng bán, Phiếu xuất, Hóa đơn, Mua hàng, Chuyển kho; **mới làm Báo giá và Đơn đặt hàng**), gõ hoặc chọn số, hoặc bấm kính lúp mở hộp "Chọn báo giá" / "Chọn đơn đặt hàng" để chọn từng dòng. Dòng lập từ đơn nhớ dòng đơn gốc (`sales_voucher_line.sales_order_line_id`, cột đã có trong SQL v6). **Số đã giao của đơn = tổng số lượng các dòng chứng từ bán trỏ về dòng đó**, tính khi đọc. Số "Khách đặt" ở Tồn kho nay lấy từ đơn thật.

`[GIẢ ĐỊNH]`:
- Tình trạng theo bộ 4 mức đã chốt (Chưa thực hiện, Đang thực hiện, Hoàn thành, Đã hủy bỏ): tự tính từ số đã giao; người bán tự đặt thêm được Đang thực hiện, Hoàn thành (khách bỏ phần còn lại), Đã hủy bỏ. Khác đơn mua: được tự đặt "Hoàn thành".
- Chứng từ bán **không "Kiêm phiếu xuất"** vẫn tính là đã giao cho đơn.
- Giá trị đã xuất hóa đơn = các dòng đã giao nằm trong chứng từ bán có hóa đơn.
- Đơn đã có chứng từ bán thì không xóa được, dòng đã giao không bỏ khỏi đơn được. Khách, vật tư đã có trên báo giá hoặc đơn thì không xóa được.
- Kho của dòng lấy theo kho ngầm định của mặt hàng (lưới không có cột Kho). Cột "Số lượng đã giao" thêm ở cuối lưới để xem tiến độ. Các cột của hộp chọn bị khuất trên ảnh (từ "Mã hàng") là tự đặt.
- "Lập từ Hợp đồng bán": công ty chưa dùng hợp đồng bán nên danh sách trống. "Tính giá thành" chưa tác dụng. "Xem SL tồn chưa đặt hàng" chưa có ảnh: đang hiện tồn kho, khách đặt chưa giao và phần chưa đặt của các mặt hàng trên đơn.
- Đơn lập từ báo giá ở form đơn lấy khách, dòng, số lượng, giá từ báo giá.
- Số tự sinh DDH + 4 chữ số, sửa được. Mã đơn trên MISA có dạng khác nên đây chỉ là mã tạm.

**Chưa làm:** Gửi email/Zalo, In, bấm số chứng từ ở tab "Bán hàng" để mở chứng từ, lập đơn từ hợp đồng bán.

**Khi làm BE:** không thêm bảng, trường; `sales_order`, `sales_order_line`, `quotation_id` và `sales_order_line_id` đã đủ.

### Trả lại hàng bán (FE dựng 07/12/2026, chờ người dùng duyệt)

Bán hàng → Trả lại hàng bán. Danh sách và form theo ảnh MISA (đủ 3 loại, hai cách thanh toán). SQL v9 đã có `sales_return` + `sales_return_line` cho toàn bộ form.

Đã làm:
- **Loại** (bộ riêng của trả lại hàng): 1 Bán hàng hóa, dịch vụ; 2 Bán hàng đại lý bán đúng giá (có "Đơn vị giao đại lý"); 3 Bán hàng ủy thác xuất khẩu (có "Đơn vị ủy thác", **không có tab Thuế**, thuế bằng 0). Ứng với chứng từ bán loại 1, 3, 4.
- **Giảm trừ công nợ** hoặc **Trả lại tiền mặt** (tab Phiếu chi); **Kiêm phiếu nhập kho** (tab Phiếu nhập, tab Giá vốn, ô "Đơn giá nhập kho").
- Tab dòng: Hàng tiền, Thuế, Giá vốn, Thống kê. Hàng tiền có hai bố cục như ảnh: loại 1 giảm trừ công nợ (có % thuế, hạn sử dụng) và các trường hợp còn lại (có mã quy cách, đơn giá sau thuế; tiền mặt thêm "Mục thu/chi"). Cột cuối mọi tab là "Số phiếu xuất".
- Ô "Nhập số HĐ/số CT bán hàng" (xổ xuống và kính lúp) nạp dòng đã giao còn nhận lại được.
- **Hàng nhập lại thành lô mới theo số phiếu nhập** (`[XÁC NHẬN]` 04/12/2026); phiếu nhập hiện ở Kho → Nhập/xuất kho, mở bằng form của chứng từ trả lại.

`[XÁC NHẬN]` 07/12/2026:
- **Bắt buộc có chứng từ bán gốc** (khác hàng mua): mọi dòng phải nạp từ ô "Nhập số HĐ/số CT bán hàng" hoặc kính lúp; dòng đã nạp thì không đổi mặt hàng. Hộp "Chọn chứng từ bán hàng" có cột "Số lượng trả lại" sửa được, mặc định bằng số còn nhận lại.
- **Giá vốn nhập lại**: "Lấy từ giá xuất kho" (theo lần xuất bán: từ chứng từ gốc hoặc chọn "Số phiếu xuất"; kèm kho, số lô, hạn dùng) hoặc "Nhập đơn giá bằng tay". Dòng hàng chưa có giá vốn thì không cho cất.
- Không tích "Kiêm phiếu nhập kho" thì ẩn tab Phiếu nhập và Giá vốn; "Lập PN" chưa làm.
- **Trả lại tiền mặt không có ô chọn quỹ** (áp cả trả lại hàng mua).

`[GIẢ ĐỊNH]`:
- Không nhận lại quá số đã bán trừ số đã trả. Dòng đang "Chờ hàng về" chưa giao nên không có trong danh sách chọn.
- Số tự sinh: giảm công nợ BTL + 4 chữ số, phiếu chi PC + 5 (chung dãy với mua hàng), phiếu nhập NK + 6 (chung dãy với mua hàng, Kho). Hóa đơn: số nhập tay.
- Chứng từ bán đã có hàng trả lại thì không sửa, xóa được; hàng nhập lại đã xuất đi thì chứng từ trả lại không sửa, xóa được. Khách, vật tư đã có trên chứng từ trả lại không xóa được.
- Nhân bản giữ chứng từ gốc; số nhận lại tối đa kiểm tra lúc cất.

**Chưa làm:** Ghi sổ, Bỏ ghi, Sửa nhanh, Lập PN, công nợ, In, hóa đơn trả lại là phiếu riêng (hiện chỉ là các ô trên tab Hóa đơn).

**Khi làm BE:** không thêm bảng, trường. `ck_sret_novat` khớp với loại 3 không thuế; `receipt_price_method` (1, 2) khớp "Đơn giá nhập kho". `ck_sret_fund` và `ck_pret_fund` bắt buộc quỹ khi trả/nhận tiền mặt trong khi form MISA không có ô quỹ và người dùng chốt bỏ ô này (07/12/2026): cần nới `fund_id` thành không bắt buộc, xem CHANGES_FSD_DB.md.

### Công nợ phải thu và phải trả (FE dựng 07/12/2026, chờ người dùng duyệt)

Bán hàng → Công nợ (phải thu) và Mua hàng → Công nợ (phải trả), cùng một màn hình, theo ảnh MISA. Công nợ **tính từ chứng từ khi đọc**, không lưu riêng.

Đã làm:
- Bộ lọc "Đến ngày" (mặc định hôm nay), "Chọn tài khoản" (chỉ hiện 131 hoặc 331), phải thu thêm "PT theo tuổi nợ" (Tất cả, Trước hạn, Quá hạn) và "Tình trạng"; "Lấy dữ liệu".
- Lưới đối tượng còn nợ: mã, tên, Số còn phải thu (trả) theo HĐ, Số thu (trả) trước/Giảm trừ khác, Số còn phải thu (trả), địa chỉ, MST, điện thoại, người liên hệ, tỉnh/thành, xã/phường, nhóm. Dòng tổng ở đáy.
- Lưới "Chi tiết" của đối tượng đang chọn; **bấm số chứng từ để mở chứng từ** (chứng từ bán, mua, hàng trả lại).
- Phải thu có thêm tab "Phân tích nợ theo hóa đơn": nợ trước hạn (0-30, 31-60, 61-90, 91-120, trên 120 ngày), quá hạn (cùng mốc), tình trạng nợ.

Cách tính `[GIẢ ĐỊNH]` (khớp các quyết định đã chốt):
- **Nợ phát sinh từ chứng từ bán chưa thu tiền và chứng từ mua chưa thanh toán** đến hết "Đến ngày". Chứng từ thu tiền ngay, thanh toán ngay không có nợ.
- **Hàng trả lại giảm trừ công nợ** trừ vào đúng hóa đơn nếu gắn được (hàng bán trả lại luôn gắn vì bắt buộc chứng từ gốc) vào cột "Số đã thu/Giảm trừ HĐ". Không gắn được (hàng mua trả lại không có chứng từ mua) thì thành một dòng "Thu trước/Giảm trừ khác", số âm hiện trong ngoặc. Trả lại tiền mặt không đổi công nợ.
- Hạn thanh toán lấy từ chứng từ; không có hạn thì coi là đến hạn ngay ngày chứng từ.
- Chỉ liệt kê đối tượng còn số dư. Tình trạng nợ luôn "Nợ bình thường" (chưa có chỗ đánh dấu nợ khó đòi, không thể đòi). Quận/Huyện bỏ vì hồ sơ đối tượng chưa có.

**Đã nối Quỹ:** nút "Thu tiền" mở hộp Thu tiền khách hàng (khách đang chọn điền sẵn); số đã thu, đã trả lấy từ phiếu thu, chi ở Quỹ (xem mục Quỹ). **Chưa làm:** "Tổng công nợ", "Xác nhận nợ", "Thông báo nợ", "Chọn tài khoản" (có nút, báo chưa làm).

**Khi làm BE:** dùng view `v_receivable_outstanding`, `v_payable_outstanding` (CHANGES_FSD_DB.md đã nêu: thêm điều kiện ghi sổ, trừ hàng trả lại giảm trừ công nợ) và `v_customer_debt`.

### Quỹ: thu, chi tiền mặt (FE dựng 07/12/2026, chờ người dùng duyệt)

Quỹ → Thu/chi tiền, theo ảnh MISA. **"Thu tiền khách hàng", "Trả tiền nhà cung cấp" ở menu Bán hàng, Mua hàng, và nút "Thu tiền" ở Công nợ đều là lối tắt tới Quỹ** (người dùng xác nhận 07/12/2026): cùng một hộp, cùng một phiếu.

Đã làm:
- **Danh sách** (Kỳ, Từ, Đến, Trạng thái, Loại): cột Ngày hạch toán, Ngày chứng từ, Số chứng từ, Đối tượng, Diễn giải, Số tiền, Lý do thu/chi, Ngày ghi sổ quỹ, Loại chứng từ, Số chứng từ CUKCUK; lưới "Chi tiết" (hạch toán) bên dưới; dòng tổng gồm tổng thu, tổng chi; góc phải "Tồn quỹ đến hiện tại".
- **Phiếu thu** theo ảnh: Đối tượng, Người nộp, Địa chỉ, Lý do nộp (Rút tiền gửi về nộp quỹ, Thu hoàn thuế GTGT, Thu hoàn ứng, Thu khác) kèm ô chữ, Nhân viên thu, Kèm theo, Tham chiếu; Ngày hạch toán, Ngày chứng từ, Số chứng từ (PT + 5 số); tab "1. Hạch toán": Diễn giải, TK Nợ, TK Có, Số tiền, Đối tượng, Tên đối tượng, TK ngân hàng, Đơn vị, Công trình, Đơn đặt hàng, Hợp đồng bán, Mục thu/chi, Số khế ước, Mã thống kê.
- **Phiếu chi**: cùng khung (xem `[GIẢ ĐỊNH]`).
- **Thu tiền khách hàng** (theo ảnh): Phương thức (Tiền mặt, Tiền gửi), Khách hàng, Ngày thu tiền, NV bán hàng, Lấy dữ liệu, ô "Số tiền"; lưới "Chứng từ công nợ" (Ngày chứng từ, Số chứng từ, Số hóa đơn, Diễn giải, Hạn thanh toán, Số phải thu, Số chưa thu, **Số thu**, TK phải thu, Điều khoản TT, Tỷ lệ CK, Tiền chiết khấu, TK chiết khấu). Gõ "Số tiền" thì chia cho hóa đơn cũ trước; tích hóa đơn thì lấy hết số chưa thu; số dư không gắn hóa đơn là "thu trước". Bấm "Thu tiền" lập một phiếu thu, mỗi hóa đơn một dòng (Nợ 1111, Có 131), công nợ giảm theo.
- **Công nợ nối với Quỹ**: phần trừ vào hóa đơn ghi ở cột "Số đã thu/Giảm trừ HĐ"; phiếu thu (chi) ghi vào TK 131 (331) mà không gắn hóa đơn là "Thu (trả) trước/Giảm trừ khác". Xóa phiếu thì nợ trở lại.
- Phiếu **sinh kèm** hiện luôn trong sổ quỹ (chỉ xem ở đây, sửa ở chứng từ gốc): thu tiền ngay ở chứng từ bán, thanh toán ngay bằng tiền mặt ở chứng từ mua, hàng bán và hàng mua trả lại bằng tiền mặt.
- **Menu trái chỉ mở hộp thoại** `[XÁC NHẬN]` 07/12/2026: Thu tiền, Thu tiền khách hàng, Thu tiền khách hàng hàng loạt, Chi tiền, Trả tiền nhà cung cấp (Quỹ); hai mục thu tiền ở Bán hàng; Trả tiền nhà cung cấp ở Mua hàng. Bấm mục nào cũng không đổi trang, không đổi bộ lọc hay lưới phía sau (mục có `dialog` trong `nav.tsx`, hộp mở bởi `ActionDialogProvider`); lưu xong lưới tự làm mới.
- **Nút "Thêm"** của trang Thu/chi tiền là danh sách xổ xuống, gồm đúng các loại phiếu của menu trái (F9 = Thu tiền).
- **Tiền gửi** `[XÁC NHẬN]` 07/12/2026: chỉ là "không phải tiền mặt", mọi thứ khác giữ nguyên; chỉ đổi TK tiền (1121 thay vì 1111). Phiếu thu/chi có trường `method` (cash | bank). Danh sách Quỹ chỉ hiện tiền mặt; phiếu tiền gửi hiện ở tab Ngân hàng → Thu/chi tiền (cùng một trang, tham số `method`).
- **Thu tiền khách hàng hàng loạt** theo ảnh: Phương thức, Loại tiền, Tỷ giá, Khoảng thời gian, Từ, Đến, Ngày thu tiền, NV bán hàng, Lấy dữ liệu, Số tiền; lưới "Chứng từ công nợ" của nhiều khách hàng (thêm cột Mã, Tên khách hàng; số chứng từ bấm xem được chứng từ bán).

`[GIẢ ĐỊNH]`:
- **Chưa có ảnh** phiếu chi, hộp Trả tiền nhà cung cấp: dựng đối xứng với phiếu thu. Danh sách xổ xuống của "Thêm" lấy theo menu trái (có thêm Nộp thuế, Nộp bảo hiểm; chưa có Trả lương).
- Hàng loạt: mặc định "Hôm nay"; mỗi khách hàng một phiếu thu `[GIẢ ĐỊNH]`. Mỗi dòng sửa "Số thu" được, không bắt thu hết `[XÁC NHẬN]` 07/12/2026; tiền của khách nào chỉ trừ vào hóa đơn của khách đó. "Số tiền" gõ được `[XÁC NHẬN]` 07/12/2026: chia cho các hóa đơn **đang tích**, cũ nhất trước, không vượt số chưa thu; không tích gì hoặc tích hóa đơn của nhiều khách thì báo, không chia `[GIẢ ĐỊNH]` (cách chia chưa được xác nhận). Hai hộp thu/trả tiền trình bày bằng khung `po-box` có nhãn thẳng hàng như form chứng từ.
- Lý do chi: Chi khác, Tạm ứng cho nhân viên (thấy trên danh sách). TK gợi ý theo lý do (1121, 1331, 141, 131 cho phiếu thu; 642, 141 cho phiếu chi) sửa tay được. TK chiết khấu 635 (thu) và 515 (trả).
- Chiết khấu thanh toán = Số thu × tỷ lệ; hóa đơn được trừ bằng Số thu + chiết khấu; chiết khấu chưa sinh bút toán riêng.
- Phiếu lập từ hộp thu (trả) tiền không sửa dòng hạch toán (muốn đổi thì xóa, lập lại).
- Tồn quỹ = số dư đầu kỳ TK 111 (xem mục "Nhập số dư ban đầu"; mẫu 100.000.000) + thu − chi.
- Phiếu thu, phiếu chi chung dãy PT, PC với chứng từ bán, mua, hàng trả lại.
- Tab Ngân hàng → Thu/chi tiền: xem mục "Ngân hàng: thu, chi tiền gửi". Trả lương chưa đưa vào menu (MISA đang không dùng Tiền lương `[XÁC NHẬN]` 07/12/2026).
- **BE:** `cash_voucher` cần phân biệt tiền mặt / tiền gửi (trường hoặc suy từ TK tiền); chưa sửa SQL, cần người dùng duyệt.

**Chưa làm:** Ghi sổ, Bỏ ghi, Sửa nhanh, In, phân hệ Ngân hàng đúng ảnh (danh mục tài khoản ngân hàng, số dư).

### Quỹ: Nộp thuế, Nộp bảo hiểm (FE dựng 07/12/2026, chờ người dùng duyệt)

Hai mục ở menu trái Quỹ và trong danh sách xổ xuống của nút "Thêm", chỉ mở hộp thoại (không đổi trang). Theo ảnh MISA và FSD F5.4: **chỉ là màn chọn nhanh, kết quả là một phiếu chi** (lý do `TAX_PAYMENT`, `INSURANCE_PAYMENT`; mỗi khoản một dòng, Nợ TK phải nộp, Có TK tiền). Không thêm bảng, trường.
- **Nộp thuế:** Loại thuế, Ngày nộp thuế, Phương thức thanh toán (Tiền gửi, Tiền mặt), dòng cảnh báo vàng, tab "1. Chi tiết khoản thuế": Khoản phải nộp, Số phải nộp, Số nộp lần này. Nút: Giúp (chưa làm), Nộp thuế, Hủy bỏ.
- **Nộp bảo hiểm:** Ngày nộp bảo hiểm, Phương thức (Ủy nhiệm chi = tiền gửi, Tiền mặt), tab "Thông tin chi tiết" cùng ba cột. Nút: Nộp bảo hiểm, Hủy bỏ.
- Tích khoản thì "Số nộp lần này" tự điền hết số phải nộp, sửa nhỏ lại được (không bắt nộp hết); không vượt số phải nộp.

`[XÁC NHẬN]` 07/12/2026: **lưới "Khoản phải nộp" để trống cho tới khi có dữ liệu** (MISA lấy từ sổ cái, dư có TK 3331, 338x; phần mềm chưa có sổ cái, bảng lương, thuế GTGT ở chứng từ bán). Luồng lập phiếu chi đã làm sẵn, thử bằng dữ liệu tạm (đã gỡ). MISA đang không dùng Tiền lương nên **Trả lương không làm**.

`[GIẢ ĐỊNH]`:
- **Thuế hàng nhập khẩu** `[XÁC NHẬN]` 07/12/2026 (làm trước dù chưa có chứng từ, khi có chứng từ thì dùng luôn): Loại thuế mặc định "Thuế hàng nhập khẩu"; 4 ô tích Thuế nhập khẩu, TTĐB, BVMT, GTGT (bỏ tích thì ẩn nhóm cột) và "Không lấy thuế GTGT hàng nhập khẩu có TKĐƯ thuế GTGT là 133"; tab "1. Chứng từ mua hàng": Ngày hạch toán, Ngày chứng từ, Số chứng từ, Số hóa đơn, rồi mỗi loại thuế một nhóm cột (Số phải nộp, Số nộp lần này, TK thuế; GTGT thêm TKĐƯ thuế GTGT, TK thuế GTGT khấu trừ, TK thuế GTGT). Lưới trống vì chứng từ mua **chưa có** trường thuế nhập khẩu, TTĐB, BVMT (và TK tương ứng): khi làm thì phải báo người dùng danh sách trường mới trước, rồi nối vào `cashDb.importTaxDocs`. Nộp xong lập một phiếu chi, mỗi loại thuế của mỗi chứng từ một dòng (Nợ TK thuế). `[CHƯA RÕ]` tên cột cuối nhóm GTGT bị cắt trong ảnh, tạm ghi "TK thuế GTGT".
- Lý do chi "Nộp thuế", "Nộp bảo hiểm" thêm vào danh sách lý do phiếu chi, TK gợi ý 3331, 3383.
- Khi có dữ liệu: nguồn số phải nộp là `cashDb.liabilities` (mock), thay bằng truy vấn sổ cái ở BE.

### Ngân hàng: thu, chi tiền gửi (FE dựng 07/12/2026, chờ người dùng duyệt)

Ngân hàng → tab **Thu/chi tiền** dùng lại trang Thu/chi tiền của Quỹ với `method = bank`, theo ảnh MISA. Tiền gửi chỉ khác tiền mặt ở TK tiền (1121) và các trường dưới đây `[XÁC NHẬN]` 07/12/2026.
- **Danh sách:** bộ lọc Kỳ, Từ, Đến, **TK ngân hàng**, Trạng thái, Loại; cột Ngày hạch toán, Số chứng từ, **Số tài khoản NH**, Đối tượng, Diễn giải, Số tiền, Lý do thu/chi, Loại chứng từ (Thu tiền gửi / Ủy nhiệm chi), Số chứng từ CUKCUK; góc phải "Tổng số dư tiền gửi" (lọc theo TK ngân hàng đang chọn). Nút "Thêm" xổ xuống như Quỹ.
- **Menu trái Ngân hàng:** Thu tiền, Thu tiền khách hàng, Thu tiền khách hàng hàng loạt, Chi tiền, Trả tiền nhà cung cấp, Nộp thuế, Nộp bảo hiểm, Chuyển tiền nội bộ; các hộp mở sẵn ở "Tiền gửi". Trả lương, Ngân hàng điện tử chưa làm (chưa dùng).
- **Form Thu tiền gửi:** như phiếu thu nhưng không có Người nộp, Kèm theo; thêm **Nộp vào TK**: chọn tài khoản ngân hàng (bảng Số tài khoản, Tên ngân hàng, Chi nhánh), bắt buộc chọn. Số chứng từ **NTTK** + 5 số (tiếp theo NTTK12921). Lý do thu mặc định "Thu khác". Tab "1. Hạch toán" bỏ cột "TK ngân hàng".
- **Form chi tiền gửi** (ảnh MISA 07/12/2026): ô **Phương thức thanh toán** cạnh tiêu đề chọn **Ủy nhiệm chi** (UNC, tiếp theo UNC11573), **Séc chuyển khoản** (SCK, tiếp theo SCK00002), **Séc tiền mặt** (STM, tiếp theo STM00001); đổi phương thức thì đổi tiêu đề và số chứng từ (chỉ khi lập mới). Trường: Tài khoản chi (+ tên ngân hàng), Đối tượng, Địa chỉ, **Tài khoản nhận** (chọn trong các tài khoản ngân hàng của đối tượng, kèm tên ngân hàng), Nội dung TT (Chi khác...), Nhân viên, Tham chiếu. **Séc tiền mặt** thay Địa chỉ, Tài khoản nhận bằng Người lĩnh tiền, Số CMND, Ngày cấp, Nơi cấp.
- **Tab "2. Thuế"** của mọi phiếu chi (tiền mặt, ủy nhiệm chi, séc), cùng các dòng với tab 1: Diễn giải, TK thuế GTGT, Tiền thuế GTGT, % thuế GTGT, Giá trị HHDV chưa thuế, Ngày hóa đơn, Số hóa đơn, Nhóm HHDV mua vào, Mã NCC, Tên NCC, Mã số thuế NCC. Khớp cột `cash_voucher_line` của SQL v9 (vat_account, vat_amount, vat_rate, pre_tax_amount, invoice_date, invoice_no, purchase_goods_group, vendor_id). Sửa % thuế hoặc giá trị chưa thuế thì tiền thuế tự tính `[GIẢ ĐỊNH]` (sửa tay được); gõ Mã NCC thì điền tên, mã số thuế. Nhóm HHDV chỉ hiện số 1 đến 5 `[CHƯA RÕ]` (chưa có tên từng nhóm).
- **Trả tiền nhà cung cấp:** ô Phương thức thanh toán là danh sách chọn (Tiền mặt, Ủy nhiệm chi, Séc chuyển khoản, Séc tiền mặt) và không có Tỷ giá; lưới thêm cột "Ngày hóa đơn", đổi tên "Tổng nợ", "Số còn nợ" (ảnh MISA).
- **Chuyển tiền nội bộ** (một phiếu, đúng đề xuất ở CHANGES_FSD_DB mục "Cần bạn chốt thêm"): Tài khoản đi, Tài khoản đến (chọn tài khoản ngân hàng công ty), Lý do chuyển, Tham chiếu; Số chứng từ **CTNB** + 4 số (tiếp theo CTNB0774); tab "1. Chi tiết": Diễn giải, TK Nợ, TK Có, Số tiền, Công trình. Hiện ở danh sách tiền gửi (Loại chứng từ "Chuyển tiền nội bộ", Số tài khoản NH = tài khoản đi), không tính vào Tổng thu, Tổng chi; Tổng số dư tiền gửi không đổi, xem riêng từng tài khoản thì tài khoản đi trừ, tài khoản đến cộng. Chưa nối vào hộp "Ghi sổ".
- **BE, cần người dùng duyệt (chưa sửa SQL):** `cash_voucher` thiếu chỗ lưu (1) phương thức chi tiền gửi (ủy nhiệm chi, séc chuyển khoản, séc tiền mặt; `sales_voucher`, `purchase_voucher` đã có `payment_method` giá trị `TRANSFER`, `CHEQUE_TRANSFER`, `CHEQUE_CASH`, nên dùng cùng tên giá trị); (2) tài khoản nhận (số, tên ngân hàng); (3) số CMND, ngày cấp, nơi cấp (người lĩnh tiền là `person_name`); (4) loại chứng từ `INTERNAL_TRANSFER` cho Chuyển tiền nội bộ (đã nằm trong CHANGES_FSD_DB) với tài khoản đi là `fund_id`, tài khoản đến là `cash_voucher_line.bank_fund_id`.
- **Danh mục tài khoản ngân hàng của công ty** (`fund_account` loại BANK trong SQL, mục Danh mục → Ngân hàng → Tài khoản ngân hàng): FE chỉ có dữ liệu mẫu giả (3 tài khoản), **chưa có trang quản lý**, chờ ảnh. Phiếu có thêm `bankAccountId` (= `fund_id`), SQL đã có chỗ.

`[GIẢ ĐỊNH]`:
- Số dư tiền gửi = số dư đầu kỳ từng tài khoản ngân hàng (mục "Nhập số dư ban đầu") + thu − chi.
- Các hộp Thu tiền khách hàng, hàng loạt, Trả tiền nhà cung cấp, Nộp thuế, Nộp bảo hiểm khi chọn tiền gửi chưa có ô chọn tài khoản ngân hàng (chưa có ảnh), phiếu sinh ra để trống "Số tài khoản NH".
- Phiếu sinh kèm từ chứng từ bán, mua thanh toán chuyển khoản hiện số chứng từ theo dãy PT/PC cũ, để trống tài khoản NH (chưa có ảnh về số chứng từ NTTK, UNC của chúng).
- Chưa làm: Chuyển tiền TT (ngân hàng điện tử), Sửa nhanh, Ghi sổ, Tiện ích, Mẫu, In; tab "Đối chiếu ngân hàng", "Ngân hàng điện tử", "Dự báo dòng tiền", "Quy trình".

### Quỹ: Kiểm kê quỹ (FE dựng 07/12/2026, chờ người dùng duyệt)

Quỹ → tab **Kiểm kê** (danh sách) và mục **Kiểm kê** ở menu trái (chỉ mở hộp, không đổi trang). Theo ảnh MISA và bảng `cash_count` của SQL v9 (không thêm bảng, không thêm trường).
- **Danh sách:** Ngày, Giờ, Số, Kiểm kê đến ngày, Loại tiền, Mục đích, Kết luận, Đã xử lý; khung "Chi tiết" là các mệnh giá của biên bản đang chọn. Nút: Thêm, Chi tiết, Xóa, Nạp, Xuất excel, Bỏ lọc cột, Góp ý, Giúp.
- **Thêm** mở hộp "Kiểm kê quỹ" (Đến ngày, Loại tiền VND, Đồng ý, Hủy bỏ), rồi form **Bảng kiểm kê quỹ** gồm 3 tab: *Kiểm kê* (Mục đích, Kiểm kê đến ngày, Loại tiền, Tham chiếu; khung Biên bản: Số KKQ + 5 số, Ngày, Giờ), *Thành viên tham gia* (Họ và tên, Chức danh, Đại diện), *Kết quả xử lý* (Lý do, Kết luận, Đã xử lý chênh lệch). Bên dưới các tab luôn có lưới **1. Kiểm kê thực tế** (Mệnh giá, Số lượng (Tờ), Số tiền, Diễn giải; mặc định 9 mệnh giá 1.000 đến 500.000, có dòng "Bấm vào đây để thêm mới" như ảnh) và ba số: I. Số dư theo sổ kế toán tiền mặt, II. Số kiểm kê thực tế, III. Chênh lệch (I-II), nút "Đối chiếu ...". Thanh công cụ form: Trước, Sau, Thêm, Sửa, Cất, Xóa, Hoãn, Nạp, In, Đính kèm, Xử lý chênh lệch, Góp ý, Giúp, Đóng.
- **Đối chiếu** (hộp "Đối chiếu chênh lệch ghi chép giữa kế toán và thủ quỹ"): mọi phiếu tiền mặt đến ngày kiểm kê (Ngày hạch toán, Số chứng từ bấm xem được, Diễn giải | Ngày ghi sổ quỹ, Số chứng từ | Số tiền trên số kế toán, trên số quỹ, Chênh lệch). Nút: Giúp, Nạp, Xuất excel (MISA ghi "Xuất khẩu ra Excel"), Đóng.
- **Xử lý chênh lệch** (FSD F6): bật khi đã lưu, có chênh lệch và chưa xử lý. Mở form phiếu chi (quỹ thiếu, I > II) hoặc phiếu thu (quỹ thừa) điền sẵn số tiền; lưu phiếu xong thì gắn vào biên bản (`adjust_voucher_id`) và đánh dấu "Đã xử lý chênh lệch". Phiếu đã gắn không xóa được ở Quỹ cho tới khi xóa biên bản.

`[GIẢ ĐỊNH]`:
- Số dư theo sổ = tồn quỹ tiền mặt đến hết ngày "Kiểm kê đến ngày", chốt lúc lập biên bản (gồm số dư đầu kỳ TK 111).
- "Số tiền" của mệnh giá tự tính = Mệnh giá × Số lượng, không gõ tay. Mệnh giá sửa được, thêm bớt dòng được như ảnh (FSD ghi mệnh giá cố định).
- TK xử lý chênh lệch: thiếu quỹ Nợ 1381 / Có 1111; thừa quỹ Nợ 1111 / Có 3381. Hộp "Đối chiếu" chưa có số quỹ vì chưa có "Ghi sổ quỹ" của thủ quỹ nên chênh lệch bằng cả số tiền.
- Đến ngày không được sau hôm nay; ngày lập không nhỏ hơn "đến ngày" (`ck_cc_date`). Số biên bản tự sinh KKQ00001..., sửa tay được.
- Tab "Dự báo dòng tiền", "Quy trình" của MISA chưa đưa vào nav. In, Đính kèm chưa làm.
- **BE:** `cash_count.fund_id` NOT NULL cần nới (FE bỏ chọn quỹ); chưa sửa SQL, cần người dùng duyệt.

**Khi làm BE:** không cần thêm bảng, trường cho phần tiền mặt; phần trừ vào từng hóa đơn lấy từ `cash_voucher_line` kèm `settlement` nếu có (xem CHANGES_FSD_DB.md về "Số thu trước/giảm trừ khác"). Cần kiểm tra không thu vượt số còn nợ và khóa khi hai người cùng thu một hóa đơn.

### Danh mục Tài khoản: Hệ thống tài khoản, Tài khoản kết chuyển, Định khoản tự động, Tài khoản ngầm định (FE dựng 07/12/2026, chờ người dùng duyệt)

Bốn mục của nhóm "Tài khoản" ở Danh mục, theo ảnh MISA. Dữ liệu mẫu giả theo hệ thống tài khoản chuẩn TT200 (số tài khoản và tên chuẩn, không lấy tên tài khoản riêng của công ty trên ảnh).
- **Hệ thống tài khoản:** cây nhiều cấp (dùng lại trang cây của Cơ cấu tổ chức): Số tài khoản, Tên tài khoản, Tính chất, Tên tiếng Anh, Diễn giải, Ngừng theo dõi; nút Thêm, Nhân bản, Sửa, Xóa, Nạp, Thu gọn, Chuyển tài khoản hạch toán... (chưa làm: chưa có chứng từ ghi sổ), Xuất excel. Form "Thêm Tài khoản": Số tài khoản, Tên tài khoản, Tên tiếng Anh, Trung, Hàn, TK tổng hợp, Tính chất (Dư Nợ, Dư Có, Lưỡng tính, Không có số dư), Diễn giải, Có hạch toán ngoại tệ; khung "Theo dõi chi tiết theo": Đối tượng (Nhà cung cấp, Khách hàng, Nhân viên), Tài khoản ngân hàng, Đơn đặt hàng, Hợp đồng bán, Hợp đồng mua, Khoản mục CP, Đơn vị, Mã thống kê (các mục có Chỉ cảnh báo / Bắt buộc nhập). **Bỏ "Đối tượng THCP" và "Công trình"** `[XÁC NHẬN]` 07/12/2026 vì không cần.
- **Tài khoản kết chuyển:** Thứ tự kết chuyển, Mã kết chuyển, Kết chuyển từ, đến, Bên kết chuyển (Nợ, Có, Hai bên), Diễn giải, Loại kết chuyển (chi phí sản xuất, xác định kết quả kinh doanh), Ngừng theo dõi. Mẫu 20 dòng theo thông lệ TT200 (như MISA).
- **Định khoản tự động:** Loại chứng từ (Thu tiền mặt, Chi tiền mặt, Thu tiền gửi, Chi tiền gửi, Nghiệp vụ khác, Quyết toán tạm ứng), Tên định khoản, TK Nợ, TK Có. Mẫu 80 dòng theo ảnh; TK tiền gửi dùng 1121 chung (MISA dùng tài khoản con riêng của công ty).
- **Tài khoản ngầm định:** trên là loại chứng từ, dưới là chi tiết (Tên cột, Lọc tài khoản, TK ngầm định). MISA chỉ có Sửa; **thêm Thêm, Nhân bản, Sửa, Xóa để người dùng tự nhập khi chuyển dữ liệu từ phần mềm cũ** `[XÁC NHẬN]` 07/12/2026. Mẫu chỉ có tên 25 loại chứng từ thấy trên ảnh (trong 132 dòng) và chi tiết của "Tính khấu hao TSCĐ"; phần còn lại để trống chờ người dùng nhập. `[GIẢ ĐỊNH]` form Thêm, Sửa (ảnh MISA chưa có): tên loại chứng từ và bảng chi tiết (Tên cột, Lọc tài khoản chọn nhiều, TK ngầm định); TK ngầm định phải nằm trong danh sách lọc nếu có lọc.
- Đổi số tài khoản thì đổi theo ở kết chuyển, định khoản tự động, tài khoản ngầm định; không xóa tài khoản còn tài khoản con hoặc đang được ba danh mục kia dùng `[GIẢ ĐỊNH]`. Chưa kiểm tra tài khoản đang dùng trên chứng từ, vì chưa có "Ghi sổ".
- **Chưa nối vào chứng từ:** các danh mục này chưa làm gì cho form phiếu thu, chi, chứng từ mua, bán (TK gợi ý vẫn đặt cứng trong mã). Nối khi người dùng nhập xong dữ liệu.
- **BE, cần người dùng duyệt (chưa sửa SQL):** bảng `account` mới có `account_no`, `account_name`, `parent_no`, `is_active`; thiếu tên tiếng Anh, Trung, Hàn, tính chất, diễn giải, cờ hạch toán ngoại tệ, các cờ theo dõi chi tiết (đối tượng và loại đối tượng, tài khoản ngân hàng, và 6 mục có mức Chỉ cảnh báo / Bắt buộc nhập). **Ba bảng mới:** tài khoản kết chuyển, định khoản tự động, tài khoản ngầm định (kèm bảng chi tiết).

### Công cụ dụng cụ: Sổ theo dõi, Ghi tăng, Loại CCDC (FE dựng 08/12/2026, chờ người dùng duyệt)

Theo ảnh MISA. `BUSINESS_REQUIREMENTS.md` từng ghi phân hệ này "không cần"; người dùng yêu cầu làm 08/12/2026 nên yêu cầu mới thắng.
- **Loại công cụ dụng cụ** `[XÁC NHẬN]`: **bỏ khỏi menu Danh mục, thành một tab của module Công cụ dụng cụ**. Cây nhiều cấp: Mã loại CCDC, Tên loại CCDC, Diễn giải, Ngừng theo dõi. Form: Mã (*), Tên (*), Thuộc, Diễn giải.
- **Ghi tăng:** danh sách (Ngày ghi tăng, Số chứng từ, Mã CCDC, Tên CCDC, Loại, Lý do ghi tăng, ĐVT, Số lượng, Giá trị, Số kỳ phân bổ, Số tiền phân bổ hàng kỳ, TK chờ phân bổ), khung "Thiết lập phân bổ"; nút Thêm, Sửa, Xóa, Xuất excel, In (chưa làm). Mục "Ghi tăng" ở menu trái chỉ mở form.
- **Form Ghi tăng:** hai nút lấy CCDC từ chứng từ (xuất kho/mua hàng; ghi giảm TSCĐ); Số CT ghi tăng (GTCC + 5 số, tiếp theo GTCC00219), Ngày ghi tăng, Mã CCDC, Tên CCDC, Loại CCDC (thêm nhanh), Nhóm CCDC, Lý do, Đơn vị tính, Số lượng, Đơn giá, Thành tiền, Số kỳ phân bổ, Số tiền PB hàng kỳ, TK chờ phân bổ (242), Ngừng phân bổ; 4 tab: Đơn vị sử dụng, Thiết lập phân bổ, Mô tả chi tiết, Nguồn gốc hình thành.
- **Sổ theo dõi CCDC:** lọc Tất cả, Chưa phân bổ hết, Đã phân bổ hết, Tăng, Giảm, Điều chỉnh trong kỳ (ô kỳ chỉ bật ở ba mục "trong kỳ"); tab "Theo công cụ dụng cụ" (khung dưới: Đơn vị sử dụng, Chứng từ) và "Theo đơn vị sử dụng" (chọn đơn vị trong Cơ cấu tổ chức, gồm cả đơn vị con).

`[GIẢ ĐỊNH]`:
- Thành tiền = Số lượng × Đơn giá; sửa Thành tiền thì tính lại Đơn giá. Số tiền PB hàng kỳ = Thành tiền / Số kỳ, sửa tay được.
- Đã khai đơn vị sử dụng thì tổng số lượng phải bằng số lượng ghi tăng; đã khai phân bổ thì tổng tỷ lệ phải bằng 100%. Mã CCDC không trùng.
- Chọn nhiều dòng ở hộp chứng từ thì cộng số lượng, thành tiền thành một CCDC. Hộp "xuất kho/mua hàng": chỉ có dữ liệu "Mua hàng không qua kho"; "Xuất kho khác" trống (chưa có form phiếu xuất kho khác). Ghi giảm TSCĐ trống (chưa có phân hệ TSCĐ). Nguồn gốc hình thành lấy từ chứng từ mua và phiếu chi.
- `[CHƯA RÕ]` "Nhóm CCDC" lấy từ danh mục nào: tạm nhập tự do.
- Giá trị đã phân bổ = số khai báo đầu kỳ + các chứng từ phân bổ (tính khi xem, không lưu ở CCDC). Chưa có Ghi giảm nên số lượng ghi giảm luôn 0.
- **Không phát triển** `[XÁC NHẬN]` 08/12/2026 (công ty chưa dùng): Điều chỉnh, Điều chuyển, Ghi giảm, Kiểm kê, Ghi tăng CCDC hàng loạt (đã có ảnh hộp hàng loạt, để dành khi cần).
- **Khai báo CCDC đầu kỳ** `[XÁC NHẬN]` 08/12/2026 dựng từ form Ghi tăng (MISA đang khóa sổ nên không mở được form thật): menu trái mở hộp danh sách CCDC đầu kỳ (Thêm, Sửa, Xóa), không đổi trang đang đứng. Form giống Ghi tăng, bỏ hai nút lấy từ chứng từ và tab "Nguồn gốc hình thành", thêm Giá trị đã phân bổ, Giá trị còn lại (tự tính), Số kỳ còn lại; có "Cất & Thêm". `[GIẢ ĐỊNH]` số chứng từ "OPN", ngày mặc định 31/12 năm trước; chưa có khóa sổ nên không chặn theo kỳ khóa. Khi làm BE cần thêm số kỳ còn lại và giá trị đã phân bổ đầu kỳ vào bảng CCDC.
- **BE, cần người dùng duyệt (chưa sửa SQL):** SQL v9 chưa có bảng nào cho phân hệ này. Cần: loại CCDC; CCDC (ghi tăng) kèm các bảng con đơn vị sử dụng, thiết lập phân bổ, mô tả chi tiết, nguồn gốc hình thành.

### Công cụ dụng cụ: Phân bổ chi phí (FE dựng 08/12/2026, người dùng đã duyệt 08/12/2026)

Tab "Phân bổ chi phí" và mục cùng tên ở menu trái (chỉ mở hộp). Theo ảnh MISA.
- **Chọn kỳ** (Tháng, Năm) rồi mở chứng từ **Phân bổ chi phí CCDC**: Diễn giải, Tháng, Năm, Tham chiếu; Ngày hạch toán, Ngày chứng từ (mặc định ngày cuối tháng), Số chứng từ PBCC + 5 số (tiếp theo PBCC00059). Thanh công cụ: Trước, Sau, Thêm, Sửa, Cất, Xóa, Hoãn, Ghi sổ, Nạp, Mẫu, In, Xuất excel (MISA ghi "Xuất khẩu bảng PB"), Đính kèm, Giúp, Đóng.
- **Tab 1 Xác định mức chi phí:** mọi CCDC đã ghi tăng (hoặc đầu kỳ) đến cuối tháng, còn giá trị, không "Ngừng phân bổ". Sửa được "Số tiền PB CCDC đang dùng", không vượt giá trị còn lại.
- **Tab 2 Phân bổ:** chia theo "Thiết lập phân bổ" của CCDC; sửa được đối tượng, tỷ lệ, TK chi phí, khoản mục. "Chọn nhiều CCDC để phân bổ cùng lúc..." đặt một cách chia cho nhiều CCDC; "Loại bỏ tất cả CCDC" xóa các dòng chia. Mỗi CCDC có tiền phải được chia đủ 100%.
- **Tab 3 Hạch toán:** tự tính từ tab 2, gộp theo đơn vị, TK chi phí (Nợ), TK chờ phân bổ (Có), khoản mục, mã thống kê. Chỉ xem.
- Xóa chứng từ thì giá trị còn lại của CCDC trở lại. CCDC đã có trong chứng từ phân bổ thì không xóa được. Sổ theo dõi hiện chứng từ phân bổ ở khung "Chứng từ".

`[GIẢ ĐỊNH]`:
- Mức mỗi kỳ = Số tiền PB hàng kỳ; kỳ cuối lấy hết phần còn lại. Tháng ghi tăng tính trọn một kỳ (không chia theo số ngày). Mỗi chứng từ có phân bổ cho CCDC tính là một kỳ.
- Mỗi tháng một chứng từ: chọn tháng đã phân bổ thì mở chứng từ cũ.
- CCDC chưa thiết lập phân bổ thì chia theo đơn vị sử dụng, TK chi phí 6423.
- Danh sách chứng từ phân bổ (chưa có ảnh): Ngày hạch toán, Ngày chứng từ, Số chứng từ, Diễn giải, Tổng số tiền; khung chi tiết theo CCDC.
- Tab Hạch toán bỏ cột "Đối tượng THCP", "Công trình" (người dùng từng nói hai trường này không cần). Các cột đối tượng Nợ/Có, đơn đặt hàng, hợp đồng bán, CP không hợp lý để trống.
- AG Grid Community không gộp nhóm nên tab 2 xếp theo mã CCDC thay vì gộp như MISA.
- **BE, cần người dùng duyệt:** bảng chứng từ phân bổ kèm hai bảng con (mức chi phí theo CCDC; chia theo đối tượng).

### Danh mục Ngân hàng, Tài khoản ngân hàng, Khoản mục chi phí (FE dựng 08/12/2026, chờ người dùng duyệt)

Theo ảnh MISA.
- **Ngân hàng:** Logo, Tên viết tắt, Tên đầy đủ, Diễn giải, Ngừng theo dõi; form: Tên viết tắt (*), Tên đầy đủ (*), Tên tiếng Anh, Địa chỉ hội sở chính, Diễn giải, Chọn logo (ảnh tối đa 200 KB). Mẫu 24 ngân hàng (tên công khai), **không chép logo**: chưa chọn ảnh thì hiện tên viết tắt.
- **Tài khoản ngân hàng:** Số tài khoản, Tên ngân hàng, Chi nhánh, Chủ tài khoản, Ngầm định khi, Ngừng theo dõi; form thêm Tỉnh/TP, Địa chỉ CN, Diễn giải; chọn ngân hàng từ danh mục (thêm nhanh được). Mẫu là số giả, không lấy số tài khoản thật trên ảnh. Tài khoản "Ngừng theo dõi" không còn trong ô chọn ở phiếu tiền gửi. "Tra cứu số dư tài khoản", "Tra cứu lịch sử giao dịch" `[GIẢ ĐỊNH]` đã làm bản mô phỏng 14/12/2026 (chưa nối ngân hàng điện tử thật): số theo sổ sách lấy từ Ngân hàng, thêm vài giao dịch chỉ ngân hàng có (lãi ngày 25, phí cuối tháng, chưa ghi sổ) để thấy số dư ngân hàng báo khác sổ sách; mã ở `mocks/bankConnectDb.ts`. "Ngầm định khi" `[XÁC NHẬN]` 08/12/2026: Chi tiền gửi, Thu tiền gửi, Thu/chi tiền gửi; `[GIẢ ĐỊNH]` phiếu tiền gửi mới tự chọn tài khoản ngầm định đúng loại (nhiều tài khoản cùng đặt thì lấy cái đầu).
- **Khoản mục chi phí:** cây nhiều cấp: Mã, Tên, Diễn giải, Ngừng theo dõi; form: Mã (*), Tên (*), Thuộc, Diễn giải. Đã nối vào ô "Khoản mục CP" của thiết lập phân bổ và phân bổ chi phí CCDC (chứng từ khác chưa có cột này).
- `[GIẢ ĐỊNH]` Không xóa ngân hàng đang có tài khoản, tài khoản đã có chứng từ, khoản mục đang dùng hoặc có khoản mục con; không đổi mã khoản mục đang dùng.
- **BE, cần người dùng duyệt (chưa sửa SQL):** SQL v8/v9 coi `expense_item` là danh sách tĩnh trên FE; nay người dùng tự thêm được nên **cần bảng khoản mục chi phí** (đổi quyết định cũ). **Cần bảng ngân hàng** (chưa có). `fund_account` thiếu: liên kết ngân hàng, tỉnh/TP, địa chỉ chi nhánh, chủ tài khoản, ngầm định khi, diễn giải.

### Danh mục nhóm "Khác": 8 mục (FE dựng 08/12/2026, chờ người dùng duyệt)

Theo ảnh MISA. Dữ liệu ban đầu là các dòng đọc được trên ảnh.
- **Điều khoản thanh toán:** Mã, Tên, Số ngày được nợ, Thời hạn hưởng CK (ngày), Tỷ lệ CK (%). Nay là danh mục sửa được và mọi ô chọn điều khoản trên chứng từ lấy từ đây. Số ngày nợ theo ảnh: "gối đầu" 7 ngày, "TM" 0 ngày (thay giả định cũ). Chiết khấu chưa tự áp vào chứng từ.
- **Mục thu/chi:** cây; Loại (Mục thu, Mục chi), Mã, Tên, Thuộc (cùng loại), Diễn giải, phát sinh định kỳ hàng tháng. Nối vào cột "Mục thu/chi" của dòng phiếu thu, chi.
- **Mã thống kê:** cây; Mã, Tên, Thuộc, Diễn giải. Nối vào cột "Mã thống kê" của dòng phiếu thu, chi.
- **Biểu thuế tiêu thụ đặc biệt, Biểu thuế tài nguyên:** cây; Mã, Tên, ĐVT, Thuế suất, (tài nguyên: Giá tính thuế của tỉnh, của BTC). `[GIẢ ĐỊNH]` MISA chỉ có Sửa; thêm Thêm, Xóa để người dùng tự nhập vì mới có một phần (11/136 và 13/933 dòng). Thuế suất chép từ ảnh, **cần đối chiếu luật hiện hành**. Chưa nối vào chứng từ.
- **Loại tiền:** Mã, Tên, Tỷ giá mua, bán (theo ngày hiệu lực gần nhất); form 3 tab (Thông tin chung với TK tiền mặt, tiền gửi và cách đọc số tiền bằng chữ Việt, Anh; Mệnh giá; Tỷ giá). Đọc số bằng chữ đã làm (`amountInWords`). "Tự động lấy tỷ giá theo ngân hàng" (tab Tỷ giá, chọn ngân hàng rồi Lấy tỷ giá, thêm dòng tỷ giá hôm nay) và "Sắp xếp" (theo mã, tên, tỷ giá mua, bán; chỉ đổi thứ tự trên màn hình) đã làm 14/12/2026; tỷ giá tự lấy là số mô phỏng `[GIẢ ĐỊNH]` (`mocks/exchangeRateFeedDb.ts`); "Thiết lập tỷ giá" mở tab Tỷ giá `[GIẢ ĐỊNH]`. Chứng từ vẫn chỉ nhận VND. Tỷ giá mẫu là số cũ trên ảnh.
- **Hình thức thanh toán:** Tên, Mô tả. **Mẫu số hóa đơn:** Mẫu số, Tên mẫu số. Hai mục này chưa nối vào chứng từ (chưa có Xuất hóa đơn).
- **BE, cần người dùng duyệt (chưa sửa SQL):** SQL v8/v9 coi `payment_term`, `cash_flow_item`, `currency`, `invoice_template`, `stat_code` là **danh sách tĩnh trên FE**; nay người dùng tự thêm, sửa được nên **cần bảng** cho từng mục (đổi quyết định v8), cùng biểu thuế TTĐB, biểu thuế tài nguyên, hình thức thanh toán; loại tiền cần thêm bảng tỷ giá, mệnh giá.

### Kho → Danh sách kho (FE dựng 08/12/2026, chờ người dùng duyệt)

`[XÁC NHẬN]` 08/12/2026: **bỏ mục "Kho" ở Danh mục → Vật tư hàng hóa, thành một tab "Danh sách kho" của module Kho.** Theo ảnh MISA: Mã kho, Tên kho, Địa chỉ, Ngừng theo dõi; form Mã (*), Tên (*), TK kho, Địa chỉ. Kho "Ngừng theo dõi" không còn trong ô chọn trên chứng từ nhưng vẫn xem được tồn. `[GIẢ ĐỊNH]` kho đã phát sinh chứng từ hoặc đang là kho ngầm định thì không xóa, không đổi mã. Mẫu là kho giả, không chép kho và địa chỉ thật trên ảnh. `[CHƯA RÕ]` người dùng có nhắc "quản lý các nhóm ..." (gõ tắt), ảnh không có trường nhóm kho: chờ hỏi lại. BE: bảng `warehouse` của SQL v9 đã đủ (`address`, `inventory_account`, `is_active`), không cần đổi.

### Nhập số dư ban đầu (FE dựng 08/12/2026, chờ người dùng duyệt)

Mở từ menu **Nghiệp vụ → Nhập số dư ban đầu** (`/so-du-ban-dau`), theo ảnh MISA.

- **Tab đã làm:** Số dư tài khoản (cây tài khoản, TK tổng hợp cộng từ TK con), Số dư TK ngân hàng, Công nợ khách hàng, Công nợ nhà cung cấp, Công nợ nhân viên. Nút theo ảnh: Nhập số dư, Xóa, Nạp, Thu gọn chạy thật; Nhập khẩu từ Excel, Cập nhật từ DL năm trước, Kiểm tra công nợ HĐ/tồn kho đã làm 14/12/2026 `[GIẢ ĐỊNH]` (không có ảnh kết quả): nhập khẩu đọc file **.xlsx hoặc CSV** theo mẫu của từng tab (đọc .xlsx từ 15/12/2026), ghi đè dòng cùng tài khoản và mã, báo lại dòng bỏ qua; "DL năm trước" là số mô phỏng sinh từ số dư đang có (chưa có dữ liệu năm trước thật), xem chênh lệch rồi ghi đè; "Kiểm tra" liệt kê đối tượng chưa nhập chi tiết hóa đơn hoặc tổng hóa đơn khác số dư, và giá trị tồn kho đầu kỳ khác số dư TK 15x. Mã ở `features/accounting/opening-balances/components/BalanceTransfer.tsx`, `config/transfer.ts`.
- **Nhập số dư ở tab tài khoản:** TK theo dõi theo đối tượng mở hộp công nợ, TK theo dõi theo tài khoản ngân hàng mở hộp ngân hàng, TK còn lại mở hộp Dư Nợ/Dư Có `[GIẢ ĐỊNH]` (chưa có ảnh). TK tổng hợp và TK không có số dư không nhập được.
- **Số tài khoản ở hộp công nợ** lấy từ Hệ thống tài khoản (TK chi tiết, tích "Đối tượng" đúng loại). Công ty dùng TK 1283 cho nhân viên thì thêm TK đó trong danh mục.
- **Tồn kho vật tư hàng hóa không làm tab riêng** (theo yêu cầu 08/12/2026): nhập ở **Kho → Tồn kho → Nhập tồn đầu kỳ**. Mỗi dòng thành một lô (Số phiếu nhập "OPN"), hiện ở tồn, Theo lô, Thẻ kho và bảng chọn lô. Lô đã xuất thì không xóa, đổi hàng, đổi kho hay giảm dưới số đã xuất.
- **CCDC đầu kỳ** giữ ở menu trái Công cụ dụng cụ. **Chi phí dở dang, Tài sản cố định, Chi phí trả trước** `[CHƯA RÕ]` chưa có ảnh, chưa làm.
- **Nhập chi tiết công nợ** (bấm link ở dòng hoặc F6), theo ảnh 08/12/2026. Khách hàng, nhà cung cấp có 2 tab (theo nhân viên/đơn vị/đơn hàng/hợp đồng; theo hóa đơn), nhân viên một lưới. Đơn hàng, hợp đồng, khế ước gõ tay vì là số của phần mềm cũ. Cất ở hộp chi tiết là lưu ngay; đối tượng đã có chi tiết thì ô Dư Nợ, Dư Có ở hộp ngoài bị khóa.
  - Số dư đối tượng = Nợ trừ Có của tab 1, còn một bên (đúng như ảnh). `[GIẢ ĐỊNH]` chỉ nhập tab hóa đơn thì tính từ hóa đơn (còn phải thu/trả trừ thu/trả trước). Chưa có chi tiết thì số đang gõ được đưa vào dòng đầu của tab 1.
  - Công nợ và hộp thu, trả tiền hiện từng hóa đơn của tab 2. `[GIẢ ĐỊNH]` hai tab được phép lệch nhau (ảnh MISA cũng lệch); phần lệch gom vào một khoản "OPN" để tổng luôn bằng số dư.
- **Người thực hiện** `[XÁC NHẬN]` 08/12/2026: nhập tồn đầu kỳ bắt buộc chọn nhân viên thực hiện mới cất được; mỗi dòng giữ người đã thêm (cột cuối), người sửa sau không ghi đè. Khi có đăng nhập có thể lấy tài khoản đang đăng nhập. Số dư tiền và công nợ đầu kỳ **không cần** người thực hiện `[XÁC NHẬN]` 08/12/2026.
- **Tồn âm, số lượng 0 còn giá trị** `[XÁC NHẬN]` 08/12/2026: cho nhập giống MISA. Các lô này không chọn để xuất được, vẫn cộng vào tồn, giá trị và hiện ở "Theo lô".
- **Ảnh hưởng:** số dư TK 111 và TK ngân hàng cộng vào tồn quỹ, số dư tiền gửi; TK 131, 331 vào Công nợ và hộp Thu tiền khách hàng, Trả tiền nhà cung cấp (chứng từ "OPN", thu trả từng phần được). Đã thu, trả thì không xóa hoặc sửa số dư nhỏ hơn. Công nợ nhân viên hiện chỉ lưu, chưa nối vào đâu.
- `[GIẢ ĐỊNH]` ngày số dư đầu kỳ 31/12 năm trước (tuổi nợ tính từ ngày này); chỉ VND.
- `[CHƯA RÕ]` màn "Nhập mã quy cách".
- **BE, cần người dùng duyệt:** SQL v9 đã có tồn đầu kỳ (`stock_receipt` loại 0). Chưa có bảng số dư tài khoản đầu kỳ: cần bảng mới (số TK, loại tiền, đối tượng, tài khoản ngân hàng, dư Nợ, dư Có); `general_ledger` bắt buộc đủ TK Nợ và TK Có nên không chứa được. Phiếu thu chi cần ghi được khoản trừ vào số dư đầu kỳ. Chi tiết công nợ đầu kỳ cần bảng con (dòng chi tiết, dòng hóa đơn). Người thực hiện tồn đầu kỳ: `stock_receipt.employee_id` đang bị ràng buộc `ck_sr_purchase` chỉ cho loại 1, cần nới cho loại 0 (hoặc dùng `created_by` khi có đăng nhập). `stock_receipt_line.quantity` đang `CHECK (quantity > 0)`, cần nới cho phiếu loại 0 để nhận tồn âm và số lượng 0.

### Danh mục Loại tài sản cố định (FE dựng 08/12/2026, chờ người dùng duyệt)

`/danh-muc/loai-tai-san-co-dinh`, theo ảnh MISA: cây Mã loại, Tên loại, TK nguyên giá, TK khấu hao, Ngừng theo dõi. Form: Mã (*), Tên (*), Thuộc loại, Tài khoản ngầm định (TK nguyên giá, TK khấu hao).

- Dữ liệu ngầm định là 16 loại đúng như ảnh (10 đến 17, 20 đến 27). Tên loại 16 bị cắt trong ảnh, phần cuối viết theo tên chuẩn.
- Hệ thống tài khoản mẫu thêm các TK con 2111 đến 2118, 212 (2121, 2122), 2131 đến 2138, 2141, 2142, 2143, 2147.
- `[GIẢ ĐỊNH]` TK nguyên giá chọn trong nhóm 211, 212, 213; TK khấu hao trong nhóm 214. Không xóa loại còn loại con; tài khoản đang dùng ở đây không xóa được.
- Chưa có phân hệ Tài sản cố định nên loại này chưa được dùng ở đâu.
- **BE, cần người dùng duyệt:** SQL v9 chưa có bảng loại tài sản cố định (mã, tên, loại cha, TK nguyên giá, TK khấu hao, ngừng theo dõi).

### Đăng nhập, đăng xuất (08/12/2026)

- Làm theo FSD M1: đăng nhập bằng **email** và mật khẩu ở `/dang-nhap`; sai thì báo chung "Email hoặc mật khẩu không đúng"; chỉ tài khoản đang hoạt động (`status` = 1) mới vào được. Code ở `features/system/auth`.
- Chưa đăng nhập mà mở thẳng một đường dẫn thì đăng nhập xong vào đúng trang đó; sau khi đăng xuất thì người sau vào trang mặc định.
- "Ghi nhớ đăng nhập": giữ phiên sau khi đóng trình duyệt. Đăng xuất ở tên người dùng góc phải hoặc menu Tệp.
- `[GIẢ ĐỊNH]` Quên mật khẩu thì liên hệ quản trị viên (chưa có gửi email).
- Tài khoản thử (dữ liệu giả, mật khẩu chung `Foodland@123`): `admin@`, `ketoan@`, `thukho@`, `banhang@`, `muahang@`, `nhansu@`, `ngung@` (đã ngừng), đuôi `example.com`.
- **BE:** phiên bằng cookie httpOnly, băm mật khẩu, giới hạn số lần đăng nhập, 2FA (`TECHNICAL_ARCHITECTURE.md`). FE mẫu lưu mã phiên ở trình duyệt, **không phải bảo mật thật**.
- Phân quyền và Quản lý người dùng: xem mục dưới.

### Phân quyền, Vai trò, Quản lý người dùng (FE dựng 08/12/2026, người dùng đang thử)

- `[XÁC NHẬN]` 08/12/2026 (làm thử): phân quyền **theo vai trò, mỗi chức năng một mức: Không / Xem / Toàn quyền**. Tổ này cần xem phần của tổ khác nhưng không sửa thì đặt mức Xem. ADMIN sửa mức ngay trên trang, thêm vai trò bằng cách sao chép vai trò có sẵn. Không tick quyền riêng cho từng người.
- **Hệ thống → Vai trò và quyền** (`/he-thong/vai-tro-va-quyen`) và **Hệ thống → Quản lý người dùng** (`/he-thong/quan-ly-nguoi-dung`), chỉ ADMIN. Code ở `features/system/roles`, `features/system/users`; danh sách chức năng ở `packages/shared/src/permissions.ts`.
- Mức **Không:** ẩn menu, tab; mở thẳng đường dẫn thì báo không có quyền. Mức **Xem:** ẩn các nút làm thay đổi dữ liệu, thanh công cụ hiện "Chỉ xem", mở chứng từ thì ô nhập bị khóa, không có nút Cất.
- Hai quyền tick riêng của vai trò: **xem lương, số CMND, ngày sinh** (ADMIN, Nhân sự theo chốt 03/12; ADMIN tick thêm cho vai trò khác được) và **ghi sổ, bỏ ghi sổ** (ADMIN, Kế toán theo FSD mục 6).
- `[XÁC NHẬN]` 09/12/2026: trạng thái người dùng chỉ có **Đang hoạt động / Ngừng**, bỏ "Chưa kích hoạt". CSDL không phải sửa (`app_user.status` giá trị 0 không dùng tới).
- Vai trò Quản trị luôn toàn quyền, không sửa, không xóa. Không xóa vai trò đang có người dùng. Người dùng không xóa được, chỉ ngừng; không tự ngừng hay đổi vai trò của chính mình.
- `[GIẢ ĐỊNH]` Quyền mặc định (`apps/web/src/mocks/roleStore.ts`) theo FSD mục 6 và CHANGES mục 3, thêm: bán hàng được xem đơn mua, chứng từ mua; mua hàng được xem đơn đặt hàng, chứng từ bán. Thêm vai trò **Nhân sự** (chỉ danh mục nhân viên).
- **Còn mở (hỏi người dùng):**
  - CHANGES mục 3 ghi **SALES sửa được giá bán 1/2/3** nhưng chỉ xem danh mục hàng hóa. Ba mức chưa diễn tả được, hiện bán hàng **chưa sửa được giá bán** trong danh mục.
  - FSD mục 6: SALES, PURCHASING chỉ sửa chứng từ **do chính mình lập**; chưa làm.
  - FSD mục 6: chỉ thấy dữ liệu của **chi nhánh được gán**; chưa làm (form người dùng chưa có chi nhánh vì chưa có danh mục chi nhánh).
  - Mức Xem có cần ẩn giá, số tiền không (hiện không ẩn).
- **BE:** phải kiểm tra quyền ở **mọi API** và không trả lương, CMND, ngày sinh cho người không có quyền; chặn trên FE chỉ để ẩn giao diện. **Cần người dùng duyệt sửa CSDL:** thay CHECK cố định của `app_user.role_code` bằng bảng vai trò (có cờ xem thông tin riêng, cờ ghi sổ) và bảng quyền theo vai trò.

### Nhật ký truy cập (FE dựng 08/12/2026, chờ người dùng duyệt)

- **Hệ thống → Nhật ký truy cập** (`/he-thong/nhat-ky-truy-cap`), chỉ ADMIN. Code ở `features/system/audit-log`. Khác với nhật ký đăng nhập riêng của từng người ở "Tài khoản của tôi".
- Theo ảnh MISA: cột Tên người dùng, Thời gian, Đối tượng thao tác, Hành động, Tham chiếu, Mô tả chi tiết, Tên máy tính, Địa chỉ IP, lọc theo cột; nút Mở tệp nhật ký, Cất tệp nhật ký, Xuất excel, Nạp, Góp ý, Giúp (hai nút sau chưa làm).
- `[XÁC NHẬN]` 09/12/2026: **không ai được xóa nhật ký truy cập**, kể cả ADMIN (bỏ nút "Xóa" của MISA). BE không làm API sửa, xóa nhật ký.
- Khác MISA: mỗi dòng cao một hàng, **nội dung đầy đủ xem ở khung bên dưới** khi chọn dòng; thêm thanh lọc Kỳ/Từ/Đến (mặc định Tháng này) vì nhật ký tăng nhanh, **API lọc theo kỳ ở server**.
- Đang ghi: Thêm, Sửa (kèm "từ <cũ> thành <mới>" và dòng chi tiết thêm/sửa/xóa), Xóa của báo giá, đơn đặt hàng, chứng từ bán, trả lại hàng bán, đơn mua, chứng từ mua, trả lại hàng mua, phiếu nhập kho, thu chi tiền, chuyển tiền nội bộ; người dùng, vai trò; đăng nhập, đăng xuất, đăng nhập sai.
- **Chưa ghi:** danh mục, số dư đầu kỳ, kiểm kê kho và quỹ, CCDC, phân bổ chờ hàng về. "Ghi sổ", "Bỏ ghi" có sẵn hành động, sẽ ghi khi làm ghi sổ.
- `[GIẢ ĐỊNH]` (chưa có ảnh MISA): "Cất tệp" lưu các dòng trong kỳ thành tệp `.json` trên máy; "Mở tệp" chỉ xem, không nạp lại vào phần mềm. Đăng nhập, đăng xuất cũng vào nhật ký này.
- Dòng mẫu dựng từ chứng từ giả; người dùng, máy, IP là dữ liệu giả.
- **BE:** server tự ghi nhật ký trong cùng giao dịch với thao tác (bỏ `mocks/audited.ts`, `auditDiff.ts`), không ghi mật khẩu. **Cần người dùng duyệt:** SQL chưa có bảng nhật ký (người dùng, thời điểm, đối tượng, hành động, tham chiếu, mô tả, tên máy, IP). Trình duyệt không đọc được **tên máy tính**; BE chỉ lấy được IP và thông tin trình duyệt.

### Tài khoản của tôi (08/12/2026)

- Mở từ tên người dùng ở góc phải thanh trên hoặc menu Tệp (`/tai-khoan`). Code ở `features/system/account`.
- `[XÁC NHẬN]` 08/12/2026: **không theo giao diện MISA**, tự thiết kế cho đẹp và phù hợp hơn.
- Bố cục **một cột** (người dùng chê bản hai cột bị lệch): thẻ nhận diện ở đầu trang (ảnh đại diện tối đa 2 MB, họ tên, vai trò, chức danh, mã, email, số điện thoại) gắn liền thanh 3 tab. Các dòng thiết lập thẳng cột: tên, giá trị, trạng thái, nút cùng độ rộng.
  - **Hồ sơ:** sửa trực tiếp thông tin cơ bản và liên hệ, một nút Lưu chỉ bật khi có thay đổi.
  - **Bảo mật:** đổi email, số điện thoại đăng nhập, mật khẩu (tối thiểu 8 ký tự gồm số, chữ hoa, chữ thường) qua hộp thoại; xác thực 2 yếu tố, khóa bảo mật.
  - **Thiết bị & nhật ký:** thiết bị đã đăng nhập (3 dòng mới nhất) và nhật ký hoạt động (5 dòng), mỗi phần có "Xem tất cả". Danh sách đầy đủ: tìm kiếm, lọc theo ngày, 10 dòng một trang; thiết bị tick chọn để đăng xuất (máy đang dùng không tick được).
- `[XÁC NHẬN]` 08/12/2026: hai danh sách này tăng dần nên phải có xem tất cả. **API lọc và phân trang ở server** (`LogQuery`, `LogPage` trong `packages/shared`).
- `[GIẢ ĐỊNH]` Ô tick trong danh sách thiết bị của MISA dùng để đăng xuất thiết bị. Nhật ký ghi: đăng nhập thành công/thất bại, đăng xuất, đổi mật khẩu.
- Vai trò và chức danh (`app_user.role_code`, `job_title`) chỉ xem, ADMIN đặt.
- `[GIẢ ĐỊNH]` Bỏ so với MISA: thanh "% hoàn thiện hồ sơ", "Phiên đăng nhập đã lưu", "Ứng dụng liên kết", "Tài khoản liên kết" (Apple, Google, Microsoft), "Xóa tài khoản" và các mục dịch vụ của MISA. Ngừng tài khoản là việc của ADMIN (FSD).
- `[GIẢ ĐỊNH]` Đổi email/số đăng nhập thì chuyển thành "Chưa xác thực".
- Xác thực 2 yếu tố, khóa bảo mật mới có nút, làm khi có backend. Đổi mật khẩu phải đúng mật khẩu hiện tại.
- **BE, cần người dùng duyệt:** `app_user` chưa có ảnh đại diện, ngày sinh, giới tính, số điện thoại và email phụ, địa chỉ, mã bưu chính, cờ đã xác thực. Chưa có bảng phiên/thiết bị đăng nhập và nhật ký hoạt động. `full_name` là một cột, màn hình tách "Họ và đệm" và "Tên".

## 5. Quy trình thật của FoodlandJSC (thay F1 đến F5 trong FSD)

**Bán** (`[XÁC NHẬN]` 04/12/2026, thay quy trình "phiếu xuất trước"): **người bán** lập **chứng từ bán** có "Kiêm phiếu xuất kho" (chọn khách, dòng hàng, phiếu nhập lấy hàng, giá bán điền sẵn, tích "Chờ hàng về" nếu thiếu), chọn **Chưa thu** (vào công nợ) hoặc **Thu tiền ngay** → phiếu xuất sinh kèm; cất thì giá bán được ghi vào báo giá khách → kho xuất, vận chuyển giao → khi tiền về (chuyển khoản có ủy nhiệm chi; tiền mặt do người nhận hàng mang lên kế toán) lập phiếu thu qua "Thu tiền khách hàng" → ghi sổ (kế toán hoặc ADMIN).

**Mua:** hàng về cùng hóa đơn → kho hoặc mua hàng lập chứng từ mua, nhập giá gốc và thuế → sinh phiếu nhập và lớp nhập (lô, hạn dùng) → kế toán lập phiếu chi (hoặc ủy nhiệm chi); chưa trả thì vào công nợ phải trả.

**Trả lại hàng mua** (`[XÁC NHẬN]` 05/12/2026): **không bắt buộc chứng từ mua gốc**, chỉ cần tham chiếu tới hóa đơn trả lại (thay quy định 02/12). **Trả lại hàng bán:** đang làm giống hàng mua (chứng từ gốc không bắt buộc), chờ người dùng xác nhận. Hàng bán bị trả lại nhập kho thành lô mới theo số phiếu nhập, giá vốn lấy theo lần xuất bán (xem mục "Trả lại hàng bán").

**Thu chi:** phiếu thu, phiếu chi do kế toán lập từ chứng từ, hóa đơn, ủy nhiệm chi, phiếu xuất, phiếu nhập. Thêm Chuyển tiền nội bộ giữa quỹ và tài khoản ngân hàng (đề xuất 1 phiếu, chờ xác nhận).

Chi tiết từng bước và bảng phân quyền chỉnh sửa: `docs/CHANGES_FSD_DB.md` mục 3.

## Cập nhật 14/12/2026 (Rà soát CSDL trước khi viết Backend)

- Người dùng yêu cầu xem lại SQL, ERD, bỏ phần FE không cần, làm gọn CSDL; sau đó đồng ý "làm theo đề xuất". Kết quả: `docs/DB_REVIEW_TRUOC_BACKEND.md` (lý do, bảng đếm, lựa chọn tôi đã chốt thay người dùng), `docs/database/accounting_schema_v10.sql` (46 bảng, nạp được vào PostgreSQL 16), `docs/database/ERD_v10.md`, `docs/BE_TODO.md` (cột còn thiếu, trích từ file này).
- v9 giữ nguyên. **Từ nay mục 6 "Dữ liệu: bản đồ nhanh" bên dưới (40 bảng) là bản cũ; bản đề xuất mới là v10.** Chưa sửa FSD, `CHANGES_FSD_DB.md`, ERD artifact v9.
- Các quyết định hệ quả cho Backend: không có chi nhánh; một bảng danh mục chung `catalog_entry`; hóa đơn một bảng `invoice`; sổ kho là view; kiểm kê quỹ, hàng hóa, CCDC dùng `stocktake`; nhập khẩu và ghi sổ giữ như v9.
- Giải thích đã trao đổi: báo cáo Tổng hợp tồn kho tính lại đầu kỳ mỗi lần xem (đầu kỳ = tổng nhập − xuất trước "Từ ngày", tồn đầu kỳ nhập tay luôn tính vào đầu kỳ); nếu chậm sau 1 đến 2 năm thì thêm chỉ mục, rồi MATERIALIZED VIEW, cuối cùng mới là bảng chốt tồn tháng.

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
- Nhập khẩu (mua loại 3, 4) là của MISA, **ẩn ở giao diện, giữ trong CSDL**. Bán loại 2 đến 4: từ 04/12/2026 **có dùng**.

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
- Điều hướng (`nav.tsx`): "Kiểm kê" ở Kho là **chứng từ biên bản kiểm kê** (đổi ngày 03/12/2026); "Tính giá xuất kho" ẩn tới khi người dùng xác nhận.

## 9. Việc FE tiếp theo (theo thứ tự ROADMAP, mỗi phần xin ảnh/thông tin rồi mới làm)

1. Chạy và sửa lỗi bản hiện có; người dùng so trang Đơn mua hàng với ảnh MISA và chỉnh theme (mật độ, màu, vị trí nút).
2. Khung chung và component dùng chung còn thiếu: form chứng từ chuẩn, dropdown tìm kiếm nhiều cột, hộp thoại, cây nhóm; điều khiển bằng cấu hình.
3. Danh mục (theo `catalogGroups` trong `nav.tsx`).
4. Mua → Bán → Kho → Quỹ/Ngân hàng → Báo cáo → Bàn làm việc → Hệ thống (người dùng, phân quyền, nhật ký).
5. Làm sớm trước phiếu xuất và chứng từ bán: component dùng chung **"Chọn chứng từ nhập"** (cột: số phiếu nhập, ngày CT, kho, ĐVT, SL nhập, SL tồn, đơn giá, giá trị tồn, số lô, hạn dùng, ĐVC; F8 chọn, Ctrl+F2 xem số tồn). Nguồn dữ liệu tương ứng `v_stock_layer`.
6. Mock API phải **giả lập đúng logic** để sau chỉ thay lớp gọi: phân bổ xuất, giá vốn, tồn âm, công nợ, giá bán lấy từ báo giá khách rồi đến giá bán 1.
7. Phiếu xuất: cột "Chờ hàng về", giá bán, thành tiền; cột danh sách "Đã lập CT bán hàng", "Ngày ghi sổ kho", "Loại chứng từ". Chứng từ mua: bố cục giá gốc, thuế, giá nhập (tự tính). Chứng từ bán: chọn Chưa thu hoặc Thu tiền ngay. Tab Công nợ và hộp thoại "Thu tiền khách hàng" giống MISA.

## 10. Việc còn mở (hỏi người dùng, đừng tự quyết)

- (Đã chốt 07/12/2026) Báo giá ghi giá khách khi cất; hết hạn không tự bỏ giá. Còn mở: bấm số chứng từ ở tab "Bán hàng" của đơn để mở chứng từ bán; hợp đồng bán chưa dùng.
- WAREHOUSE nhập giá nhập. (Giá vốn: chốt 04/12/2026 tổ bán được xem.)
- Nút "Lập phiếu xuất" trên chứng từ bán (có trên MISA) chưa làm; chờ có nhu cầu.
- ~~Khóa sổ có làm không~~: đã làm 15/12/2026, lưu ở `app_setting` (không dùng cột `branch.locked_until` vì đã bỏ chi nhánh); xem mục "Kỳ kế toán, khóa sổ và sao lưu theo năm".
- Chuyển tiền nội bộ: 1 phiếu hay 2 phiếu nối nhau. Tiền ship: khách trả thêm hay cửa hàng chịu.
- "Đợt thu nợ", "Doanh thu nhận trước": có làm không (nav hiện vẫn có). "Tính giá xuất kho": ẩn hẳn hay giữ trang giữ chỗ.
- Đối trừ chứng từ, bù trừ công nợ: đã làm 14/12/2026 (xem mục "Đối trừ chứng từ, bù trừ công nợ"). Nợ khó đòi: chưa làm.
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

## Triển khai bản dùng thử lên Cloudflare Pages (09/12/2026)

- Địa chỉ: https://foodland-noibo.pages.dev (project Pages `foodland-noibo`, nhánh chính `main`, đang ở tài khoản Cloudflare cá nhân của người dùng).
- Cách làm: đưa thẳng thư mục build từ máy (không tự deploy theo GitHub). Cập nhật bản mới, chạy trong `frontend/`:

```bash
pnpm build
npx wrangler@4.86.0 pages deploy apps/web/dist --project-name foodland-noibo --branch main
```

- Ghim wrangler 4.86.0 vì máy dùng Node 20 (bản mới cần Node 22).
- Đây là bản FE với dữ liệu giả: tải lại trang là mất dữ liệu đã nhập, mỗi người thấy dữ liệu riêng.
- `[CHƯA RÕ]` Chưa giới hạn người truy cập: ai có link đều mở được. Đề xuất bật Cloudflare Access.

## Yêu cầu mới từ marketing, thị trường, các sếp: các điểm đã chốt (09/12/2026)

`[XÁC NHẬN]`
- Lịch sử bán hàng cũ: người dùng nhập lại từ MISA sau khi làm xong phần mềm.
- Tính lợi nhuận dùng **giá vốn gồm VAT**.
- **Kênh khách hàng chính là Nhóm khách hàng**, không thêm trường.
- Thêm trường **Vùng miền** cho khách hàng (tạm thời, người dùng sẽ trao đổi lại với sếp). FE đã làm: form Khách hàng, tab "Khác", mục Vị trí địa lý; cột trong danh sách. `[GIẢ ĐỊNH]` ba giá trị Miền Bắc, Miền Trung, Miền Nam, không bắt buộc.
- Lịch sử gọi chăm sóc khách: làm sau, cùng nghiệp vụ telesale.
- Trang theo dõi hàng về có thêm tab **theo dõi đơn đi**.
- Phân tích theo từng nhân viên bán hàng thiên về nhân sự, KPI: **marketing và thị trường không được xem**.

`[XÁC NHẬN]` (chốt tiếp cùng ngày)
- **Lợi nhuận = doanh thu chưa thuế − giá vốn gồm VAT** (tiền thuế không phải của công ty).
- Cận date: hạn còn dưới **3 tháng** (FE đang đúng).
- "Chờ hàng về" giữ nguyên ở Kho. Giao nhận làm **trang riêng**, chỉ gồm thông tin giao vận.
- Quản lý muốn sau này có app hoặc web nhỏ để người giao tự bấm "giao xong"; hiện **tạm để kho xác nhận**.

`[CHƯA RÕ]`
- Thống kê cho marketing, thị trường có đặt ở Bàn làm việc không.

**Khi làm BE:** cần thêm cột vùng miền cho đối tượng (SQL v9 chưa có). Ngưỡng cận date theo từng mặt hàng thì SQL đã có `item.expiry_warning_days`, FE chưa đưa lên form.

### Giao nhận: Đơn đi và Hàng về (FE dựng 09/12/2026, người dùng đang thử)

Module "Giao nhận" ở cột trái, route `/giao-nhan/don-di` và `/giao-nhan/hang-ve`. Quyền `delivery`: thủ kho và ADMIN xác nhận được, các vai trò khác chỉ xem. Không hiện giá tiền.

`[XÁC NHẬN]` 09/12/2026: **không cần lịch sử giao** (đơn đã hoàn thành trong danh sách chính là lịch sử); chỉ cần cột **Người xác nhận** (tài khoản đã xác nhận giao xong, hoặc đã nhận hàng về) để đối chứng.

- **Đơn đi** (`[XÁC NHẬN]` 09/12/2026): **chỉ chứng từ bán đã xuất đủ hàng**. Không gồm đơn đặt hàng, chứng từ không "Kiêm phiếu xuất kho" hay còn dòng "Chờ hàng về". Chờ giao → Đang giao → Đã giao. Nút Bắt đầu giao, Giao xong (chọn nhiều đơn), Hủy xác nhận.
- **Hàng về:** dòng đơn mua (bỏ đơn đã hủy) và dòng chứng từ mua nhập kho không lập từ đơn. Tự cập nhật theo chứng từ mua; Người xác nhận là người lập chứng từ mua.
- Kỳ chỉ lọc đơn đã giao và hàng đã về đủ; phần chưa xong luôn hiện, đơn mới đặt lên đầu.

`[GIẢ ĐỊNH]`
- Mỗi chứng từ bán giao một lần, không giao từng phần.
- Được "Giao xong" thẳng từ Chờ giao.
- "Hủy xác nhận" lùi một bước; ai hủy chỉ ghi ở Nhật ký truy cập.

`[CHƯA RÕ]`
- Chứng từ bán đã giao có chặn sửa, xóa không (hiện không chặn).
- Khách tự đến lấy hàng ghi thế nào.

**Khi làm BE:** cần thêm cho chứng từ bán: người giao, thời điểm bắt đầu giao, thời điểm giao xong, ghi chú, người xác nhận (SQL v9 chưa có, chưa sửa) và quyền `delivery`. Người nhận hàng về dùng `purchase_voucher.created_by` đã có.

### Tồn kho: cảnh báo hết hàng và theo dõi giá (FE dựng 09/12/2026, người dùng đang thử)

Không làm trang mới, gộp vào Kho → Tồn kho.

- Thêm ô cảnh báo **Hết hàng** (tồn bằng 0). Cận date theo ngưỡng chung 3 tháng `[XÁC NHẬN]`.
- Nút chuyển **Số lượng / Giá** trên lưới. Chế độ Giá: giá gốc, tiền thuế, giá nhập (lần nhập gần nhất), giá cố định, giá bán 1, giá bán thấp nhất và cao nhất trong kỳ chọn được (mặc định "Năm nay"). Giá bán thấp nhất tô đỏ khi thấp hơn giá nhập.
- Tab chi tiết mới: **Giá nhập** (các lần mua) và **Báo giá khách**.

`[GIẢ ĐỊNH]`
- "Hết hàng" tính theo tồn thực, chưa trừ phần khách đã đặt.
- Giá tính theo đơn vị tính chính; dòng mua, bán bằng đơn vị khác chưa quy đổi.
- Hàng chỉ có tồn đầu kỳ: có giá nhập (theo lô), để trống giá gốc và thuế.

`[CHƯA RÕ]` "Cảnh báo khuyến mãi" của marketing nghĩa là gì: chưa làm.

### Giá bán cố định và dòng tổng ở các lưới chi tiết (09/12/2026)

- Cột "Giá cố định" ở Kho → Tồn kho đổi tên thành **Giá bán cố định** (là giá bán cố định của hàng hóa, không phải giá mua). Chưa có cột "Giá mua cố định"; nếu cần sẽ lấy từ giá mua của hàng hóa.
- Mọi lưới chi tiết ở nửa dưới trang nay có hàng tổng ghim cuối lưới ("Số dòng = n" và tổng các cột số), giống lưới trên. Dùng chung component `DetailGrid` (`shared/grid`). Áp dụng: các tab của Tồn kho, "Hàng trong đơn" (Giao nhận), tab chi tiết của Bán hàng, Tài khoản ngầm định, Phân bổ chi phí, Ghi tăng, Sổ theo dõi CCDC, đơn vị chuyển đổi của Hàng hóa.
- Cố ý không cộng: tab "Đang về / Khách đặt" (hai loại lẫn nhau) và "Hàng trong đơn" (nhiều đơn vị tính khác nhau).

### Giao nhận: các điểm chốt thêm (09/12/2026)

`[XÁC NHẬN]`
- **Chứng từ bán đã giao xong thì khóa sửa, xóa** (mock: `salesVouchersDb.update/remove`). Muốn sửa phải vào Giao nhận → Đơn đi, chọn "Hủy xác nhận" để lùi về "Đang giao". Chứng từ đang ở "Chờ giao" hoặc "Đang giao" vẫn sửa được. Khi BE có, kiểm tra này phải nằm ở server.
- Khách tự đến lấy hàng: kho vẫn bấm "Giao xong" như đơn thường.
- "Cảnh báo khuyến mãi" (marketing): **bỏ**, không làm.
- Đã deploy lại lên Cloudflare Pages ngày 10/12/2026.
- Deploy bản mới nhất ngày 11/12/2026 (gồm các báo cáo mới, phí vận chuyển cả đơn, tham chiếu đơn mua).

### Tồn kho: lịch sử mua bán, đổi tên tab, cột giá mới (09/12/2026)

- Tab chi tiết đổi tên: "Giá nhập" → **Đơn mua**, "Đã bán cho ai" → **Đơn bán**.
- Dòng tổng của hai tab này: cộng Số lượng và **Thành tiền** (cột mới, đã gồm thuế); các cột đơn giá (giá gốc, thuế, phí vận chuyển, giá nhập / đơn giá bán) **để trống** vì cộng đơn giá không có nghĩa `[XÁC NHẬN]` 14/12/2026 (trước đó hiện bình quân gia quyền, đã bỏ cùng tham số `averages` của `DetailGrid`).
- **Lịch sử mua bán**: bấm đúp một dòng ở Tồn kho (hoặc nút "Lịch sử mua bán" trên thanh công cụ) mở hộp thoại lớn, lọc theo kỳ (mặc định Năm nay) và theo cột, có 3 tab Đơn mua, Đơn bán, Nhập xuất kho, đều có dòng tổng. Các tab nhỏ ở dưới trang vẫn giữ để xem nhanh.
- `[XÁC NHẬN]` 09/12/2026: chế độ **Giá** KHÔNG thêm các cột Lãi gộp, Giá nhập đổi, Ngày nhập gần nhất, Nhà cung cấp gần nhất (đã làm thử rồi bỏ, không cần thiết). Các trường `prevCost`, `lastPurchaseDate`, `lastSupplierName` cũng đã bỏ khỏi `StockRow`.

### Phiếu xuất kho và Chuyển kho (FE dựng 09/12/2026, chờ duyệt)

Thay các dòng "Chưa làm: phiếu xuất kho (chờ ảnh)" ở trên. Ảnh MISA người dùng gửi 09/12/2026.

`[XÁC NHẬN]` 09/12/2026
- **Không có chi nhánh**, nên không làm phiếu xuất loại 3 (xuất cho chi nhánh khác), "Xuất kho kiêm vận chuyển nội bộ" và "Xuất kho gửi bán đại lý".
- **Chuyển kho chỉ một loại: chuyển qua lại giữa các kho** (ô "Xuất chuyển kho nội bộ" của MISA). **Một bước**: cất là hàng sang kho nhận ngay, không có trạng thái "đang chuyển", không có phiếu nhập loại 4 riêng. Chuyển kho **không tính là nhập, xuất**: tổng tồn không đổi, chỉ đổi tồn từng kho. Quyết định này **thay** dòng "Điều chuyển kho: phiếu xuất loại 3 → phiếu nhập loại 4" ở bảng quyết định đầu file.
- Chuyển kho và xuất khác **chặn khi vượt tồn của lô**, không có "Chờ hàng về" (khái niệm này chỉ dành cho bán hàng).
- TK Nợ mặc định của xuất khác là 642 `[GIẢ ĐỊNH]`, sửa được.

Đã dựng:
- **Kho → Nhập/xuất kho**: nút Thêm thành menu: Phiếu nhập kho (F9), **Phiếu xuất kho**. Phiếu xuất mới làm loại **"4. Khác"** (xuất sử dụng, hủy hàng, biếu tặng...): Đối tượng, Người nhận, Địa chỉ, Lý do xuất, Kèm theo, Tham chiếu; tab Hàng tiền, Thống kê, Khác (Địa điểm giao hàng) đúng cột ảnh. Chọn lô đích danh bằng hộp "Chọn chứng từ nhập" có sẵn; **đơn giá = giá vốn của lô**, kho theo lô. Số `XK` + 6 số, chung dãy với phiếu xuất bán hàng. Sửa, xóa, nhân bản được (nhân bản không chép lô). Phiếu hiện ở danh sách với loại "Xuất kho khác".
- **Kho → Chuyển kho**: danh sách (kỳ, Kho xuất, Kho nhập, Giá trị chuyển) và form: Người vận chuyển, Diễn giải, Tham chiếu; cột Mã hàng, Xuất tại kho, Số phiếu nhập, Nhập tại kho, TK Nợ/Có (điền sẵn 156), ĐVT, Số lượng, Đơn giá (giá vốn lô), Thành tiền, Số lô, Hạn sử dụng, Mã thống kê, Số CT đối trừ. Số `CK` + 6 số `[TỪ ẢNH]`. Nút "Chuyển kho" ở Tồn kho mở form với mặt hàng đang chọn và hộp chọn phiếu nhập.
- Hàng chuyển đi **giữ nguyên phiếu nhập gốc, số lô, hạn dùng, giá vốn**; lô mới ở kho nhận mang ngày chuyển. Phiếu chuyển kho không sửa, xóa được khi hàng chuyển đến đã bị xuất hoặc chuyển tiếp. Phiếu nhập gốc của lô đã chuyển cũng bị khóa như lô đã xuất.
- **Thẻ kho**: xem tất cả kho thì chuyển kho không hiện (hai đầu triệt tiêu, không phải nhập xuất); lọc theo kho thì hiện "Chuyển kho đi", "Chuyển kho đến" của kho đó. Xuất khác hiện "Xuất kho khác". Cả hai **không tính** vào tab "Đơn bán", giá bán, hàng bán bị trả lại.

`[GIẢ ĐỊNH]`
- Loại 1 (Bán hàng) của phiếu xuất vẫn đi qua chứng từ bán "Kiêm phiếu xuất kho", chưa có nút "Lập phiếu xuất" riêng; loại 2 (Sản xuất) chưa làm vì công ty chưa dùng lệnh sản xuất.
- Ô "Đối tượng", "Tên đối tượng" ở tab Thống kê gõ tay.
- Chuyển kho dùng chung quyền "Nhập, xuất kho" (`stockVouchers`).

**Khi làm BE (chưa sửa SQL, cần người dùng duyệt):**
- `stock_issue` loại 3 đang bắt buộc chi nhánh nhận và trạng thái hóa đơn điện tử (`ck_si_transfer`), không hợp với chuyển kho nội bộ. Cần một chỗ lưu chuyển kho nội bộ một bước: hoặc thêm cột phân biệt loại chuyển kho (`transfer_kind`) và nới ràng buộc, hoặc bảng riêng có kho xuất, kho nhập từng dòng.
- Phiếu xuất khác (loại 4) dùng được `stock_issue` hiện có; cột "Số CT đối trừ", "Số khế ước", "Mã thống kê", Đối tượng/Khoản mục/Đơn vị của tab Thống kê cần đối chiếu với `stock_issue_line`.
- Bảng kiểm kê → "Lập PX" cho phần thiếu chưa nối (cần chọn lô từng dòng).

## Phiếu xuất kho loại 1 "Bán hàng" lập ở Kho (FE dựng 09/12/2026, chờ duyệt)
- `[XÁC NHẬN]` 09/12/2026: loại 1 lập trực tiếp từ phiếu xuất ở Kho, **gắn vào chứng từ bán hàng chưa xuất** (ô "Nhập CT bán hàng"). Không có chứng từ bán thì không lập được. Không thêm bảng, không thêm trường.
- Phiếu xuất loại 1 vẫn là phần xuất kho của chứng từ bán (`isIssueStock`, `issueNo`, ngày phiếu xuất, lô từng dòng). Lưu phiếu = cập nhật chứng từ bán; xóa phiếu = chứng từ bán về "Chưa xuất", hàng trả lại tồn, chứng từ bán vẫn giữ.
- Thủ kho chọn kho, phiếu nhập (lô) cho từng dòng; không đủ hàng thì đánh dấu "Chờ hàng về" (khác loại Khác và Chuyển kho, không chặn xuất quá tồn). Số lượng, mã hàng không sửa ở đây; dòng dịch vụ không hiện nhưng giữ nguyên.
- Chứng từ đã giao xong hoặc đã có hàng trả lại không còn lập, sửa, xóa phiếu xuất được (cùng quy tắc với chứng từ bán).
- Danh sách Nhập/xuất kho: "Thêm → Phiếu xuất kho" mở loại 1 trước, đổi loại ở ô loại phiếu xuất (1. Bán hàng / 4. Khác). Dòng "Xuất kho bán hàng" nay sửa, xóa được ngay ở Kho; không nhân bản.
- `[GIẢ ĐỊNH]` Ô "Địa chỉ", "NV bán hàng", "Tham chiếu", "Kèm theo" ghi thẳng vào chứng từ bán. Cột "Khoản mục CP" ở tab Thống kê chưa làm (chưa có danh mục).
- Chưa làm: lập phiếu xuất độc lập rồi nối chứng từ bán sau (cần liên kết phiếu xuất ↔ chứng từ bán); loại 2 Sản xuất.

### Tồn kho: chỗ trống bên phải lưới
- `[XÁC NHẬN]` 09/12/2026: để trống, không thêm cột hay cột thống kê. Đã làm thử cột Thống kê (biểu đồ nhóm hàng, hạn dùng, top giá trị tồn) rồi bỏ vì chỉ để nhìn, không giúp làm việc. Nếu sau này cần, hướng có ích hơn là các khối hành động: "Cần nhập thêm", "Cần đẩy hàng cận date", "Hàng bán chậm".

## Thống kê bán hàng và Nhân viên bán hàng (FE dựng 09/12/2026, sửa lại cùng ngày theo góp ý, chờ duyệt)
Làm theo yêu cầu mới của marketing, thị trường, các sếp (xem mục "Yêu cầu mới từ marketing, thị trường, các sếp"). Người dùng chốt làm các yêu cầu này trước Báo cáo.

**Vị trí `[GIẢ ĐỊNH]`:** Bàn làm việc, hai tab mới ở đầu: **Thống kê bán hàng** (`/ban-lam-viec/thong-ke-ban-hang`) và **Nhân viên bán hàng** (`/ban-lam-viec/nhan-vien-ban-hang`). Chưa chốt thống kê có nằm ở Bàn làm việc hay Báo cáo, đổi chỗ chỉ cần sửa `nav.tsx`, `access.tsx`, `featureRoutes.tsx`.

**Quyền (mới, FE mock):** hai chức năng `salesAnalytics` (Thống kê bán hàng) và `staffAnalytics` (Phân tích nhân viên bán hàng), thêm nhóm "Thống kê" ở trang Vai trò và quyền. Ba vai trò mới `[GIẢ ĐỊNH]` để thử, tài khoản mẫu mật khẩu như cũ: MARKETING (`marketing@`), MARKET "Thị trường" (`thitruong@`), BOARD "Ban giám đốc" (`giamdoc@`). Marketing và thị trường chỉ xem Thống kê bán hàng, **không xem Nhân viên bán hàng**. Ban giám đốc xem cả hai. Kế toán xem Thống kê bán hàng, không xem Nhân viên bán hàng. Vai trò khác (thủ kho, bán hàng...) không thấy mục Bàn làm việc. **Khi làm BE:** thêm hai quyền và ba vai trò vào bảng quyền, cần người dùng duyệt. **Thêm cột `created_at` (ngày thêm) vào `account_object`** để tính khách mới (SQL v9 chưa có cột này; có thể dùng audit log nhưng không nên phụ thuộc vào nó), cũng cần người dùng duyệt.

**Thống kê bán hàng** (marketing, thị trường): lọc kỳ (chọn mốc thời gian, mặc định Quý này), **So sánh với** (Kỳ liền trước hoặc Cùng kỳ năm trước, hiện rõ khoảng ngày của kỳ so sánh ngay trên thanh lọc), vùng miền, kênh khách hàng (nhóm KH), nhóm hàng. Nút **Cách tính** (thanh công cụ) giải thích định nghĩa kèm đúng các ngày đang dùng. 5 tab:
- Tổng quan (cả hệ thống): doanh thu, số đơn, số khách mua, số loại hàng bán, giá trị trung bình mỗi đơn (kèm tăng giảm so với kỳ trước); khách mới, khách mất (bấm vào để sang tab Khách hàng đã lọc); biểu đồ doanh thu theo ngày/tuần/tháng; top 5 mặt hàng, khách, vùng, kênh.
- Mặt hàng: **mọi mặt hàng đã bán ở kỳ này hoặc kỳ so sánh**: số lượng, doanh thu, hai kỳ cạnh nhau, tăng giảm (số và %), "% doanh thu" (tỷ trọng trong tổng của kỳ đang xem) và "% kỳ so sánh" (tỷ trọng trong tổng kỳ so sánh), số đơn, số khách. **Bấm đúp mặt hàng = danh sách đơn và khách đã mua mặt hàng đó** (trong kỳ và kỳ so sánh).
- Khách hàng: số lần mua, doanh thu, so với kỳ so sánh, mua lần đầu, mua gần nhất, trạng thái Mới/Quay lại/Mất; nút sắp xếp nhanh (nhiều tiền, nhiều lần, tăng nhiều, lâu chưa mua); **bấm đúp khách = "Hàng hóa đã mua": từng dòng hàng theo thời gian và gộp theo mặt hàng**.
- Vùng miền, Kênh khách hàng: số khách, đơn, doanh thu, % tổng, so với kỳ so sánh, mặt hàng nổi bật. **Bấm đúp dòng = hộp chi tiết với 3 tab Khách hàng, Đơn bán, Mặt hàng** của vùng/kênh đó (kênh lọc đúng nhóm, không gồm nhóm con).
- **Bấm đúp đơn bán** (trong hộp chi tiết hoặc ở trang Nhân viên) = mở đúng chứng từ bán ở chế độ xem (sửa được nếu có quyền; đóng thì số liệu tải lại). Tài khoản không có quyền Bán hàng, hoặc đơn lịch sử mẫu, thì mở hộp liệt kê các dòng hàng của đơn.

**Nhân viên bán hàng** (sếp): bảng so sánh các nhân viên (doanh thu, tăng giảm, lợi nhuận, % lãi, đơn, khách phụ trách, khách mua, khách mới, khách không mua, doanh thu mất, số loại hàng) và các ô số liệu tổng quát, thêm cột **Khách phụ trách** (số khách giao cho nhân viên). Chọn một nhân viên thì phần dưới hiện: **Khách phụ trách** (cả khách chưa mua trong kỳ, để biết ai có đơn, ai không), Khách mua trong kỳ, **Khách mới**, **Khách không mua**, Hàng hóa đã bán (bấm đúp = đơn và khách của nhân viên đó với mặt hàng đó), Tăng giảm DT (khách nào thêm, khách nào mất), Đơn bán (bấm đúp mở chứng từ), Theo thời gian. Bấm đúp khách = "Hàng hóa đã mua". Nút **Xuất danh sách** xuất tab đang mở (khách phụ trách, khách mới, khách không mua...) ra CSV theo kỳ tháng/quý/năm đã chọn, dùng làm báo cáo định kỳ. `[XÁC NHẬN]` 09/12/2026: bỏ cột và tab "Khách quay lại", bỏ tab "Phụ trách chưa mua" (gộp vào "Khách không mua").

**Định nghĩa `[GIẢ ĐỊNH]` (cần người dùng xác nhận):**
- Doanh thu = tiền hàng trừ chiết khấu, chưa thuế, trừ hàng bán bị trả lại. Lợi nhuận = doanh thu chưa thuế trừ giá vốn gồm VAT, chỉ tính các dòng đã xuất kho đúng lô.
- Kỳ so sánh do người xem chọn. **Kỳ liền trước** `[GIẢ ĐỊNH]` tính theo lịch: trọn tháng/quý/năm so với tháng/quý/năm liền trước (tháng 11 so với 01/10 - 31/10); từ mùng 1 đến giữa chừng so với đúng các ngày đó của tháng/quý trước; đầu năm đến hiện tại so với cùng khoảng năm trước; ngày, tuần, khoảng tự chọn khác so với khoảng liền trước cùng số ngày. **Cùng kỳ năm trước** = đúng khoảng đó năm trước. Tăng giảm = kỳ này trừ kỳ so sánh; % = chênh lệch chia kỳ so sánh. Đổi kỳ áp dụng ngay, "Lấy dữ liệu" tính lại. Lịch sử mẫu chỉ khoảng 6 tháng nên "cùng kỳ năm trước" trống khi thử.
- Mỗi nhân viên có một **danh sách khách phụ trách** `[XÁC NHẬN]` 09/12/2026 (nhân viên phụ trách ghi trên danh mục khách; số liệu bán theo nhân viên ghi trên đơn, hai thứ có thể khác nhau).
- **Khách mới** `[XÁC NHẬN]` 09/12/2026: là khách **mới được thêm vào dữ liệu khách hàng** trong kỳ (chưa từng có trong danh mục từ trước đến giờ), không phải khách mua lần đầu trong kỳ; dù đã mua hay chưa. Của một nhân viên = khách mới thêm trong kỳ và giao cho nhân viên đó. **Khách mới chưa nằm trong "Khách phụ trách" của kỳ đó; danh sách phụ trách tính tại đầu kỳ (đã có trong danh mục trước ngày đầu kỳ), sang kỳ sau khách mới mới thành khách phụ trách** `[XÁC NHẬN]` 09/12/2026. FE giả lập: thêm trường `createdDate` (ngày thêm, hệ thống tự ghi lúc tạo, không sửa được) vào `AccountObject`; cột "Ngày thêm KH" ở danh sách khách. Dữ liệu thử: KH006 thêm cách đây 50 ngày, KH008 cách đây 20 ngày, còn lại thêm 01/06/2025.
- **Việc cần làm khi nhập danh mục khách hiện tại từ MISA:** gán `createdDate` cho mọi khách nhập vào là một ngày rất cũ, trước mọi kỳ báo cáo (`[ĐỀ XUẤT]` 01/01/2000). Không dùng ngày nhập hoặc ngày sát lúc chạy phần mềm: báo cáo quý, năm bắt đầu trước ngày đó sẽ tính toàn bộ khách nhập là khách mới.
- **Khách không mua** `[XÁC NHẬN]` 10/12/2026 = khách trong danh sách của nhân viên (đã thêm trước kỳ) không mua gì trong khoảng thời gian lọc. Khách ngoài danh sách không tính. Khách trong danh sách mua qua nhân viên khác thì không tính là không mua, hiện trạng thái "Mua qua NV khác" `[GIẢ ĐỊNH]`. Cột trạng thái: Mất (có mua ở kỳ so sánh), Lâu không mua, Chưa mua. "DT mất" = doanh thu của nhóm đó ở kỳ so sánh. Số lần mua = số đơn. Ở tổng quan toàn công ty, "Khách mất" = có mua ở kỳ so sánh mà kỳ này không mua.
- **Quy trình `[XÁC NHẬN]` 10/12/2026:** danh sách khách của nhân viên lúc đầu trống, nhập dữ liệu cũ từ MISA làm dữ liệu khởi đầu. Muốn lên đơn thì phải thêm khách trước. Ngày bắt đầu kỳ báo cáo trước hoặc đúng ngày khách được thêm (và khách được thêm trong kỳ) thì là khách mới; bắt đầu sau ngày thêm thì là khách cũ.
- `[CHƯA RÕ]` Nhân viên có được lên đơn cho khách của người khác không? Phần mềm đang cho phép; đơn như vậy hiện ở "Khách mua trong kỳ" của người bán với trạng thái "Ngoài danh sách phụ trách". Dữ liệu mẫu đã bỏ trường hợp này (mọi đơn do đúng nhân viên phụ trách lên) để số liệu dễ đối chiếu.
- Dữ liệu thử: khách KH006 và KH008 để trống nhân viên phụ trách (chưa giao ai) để thử "khách mới".
- Danh sách đơn bán chỉ gồm đơn bán, không có dòng riêng cho hàng trả lại (đã trừ ở các bảng tổng hợp).
- Kênh khách hàng là nhóm khách hàng gần nhất của khách (không gộp lên nhóm cha). Mặt hàng thuộc nhiều nhóm tính vào nhóm đầu tiên.
- Nhân viên của đơn = NV bán hàng trên chứng từ; không có thì lấy nhân viên phụ trách của khách.

**Dữ liệu thử:** `mocks/salesHistorySeed.ts` sinh khoảng 100 đơn bán lịch sử (6 tháng, 9 khách, 8 nhân viên, có khách mới, khách mất) **chỉ dùng cho thống kê**, không phải chứng từ bán (không hiện ở Bán hàng, Kho, Công nợ, Giao nhận). Lịch sử thật nhập lại từ MISA sau. Đơn thật lập trên phần mềm cũng được tính. Số liệu tính ở `mocks/salesAnalyticsDb.ts`; khi có BE nên tính bằng truy vấn trên `sales_voucher`, `sales_voucher_line`, `sales_return`.

**Chưa làm / chưa rõ:**
- `[CHƯA RÕ]` Yêu cầu thị trường "xem mọi người lên được bao nhiêu đơn, bao nhiêu loại hàng": hiện nằm ở trang Nhân viên bán hàng (số đơn, số loại hàng từng nhân viên) nên thị trường không xem được, vì đã chốt thị trường không xem phân tích nhân viên. Cần hỏi lại ý "mọi người" là ai.
- Lợi nhuận gộp đã thêm vào Thống kê bán hàng (10/12/2026), chỉ người xem được Quỹ hoặc Ngân hàng thấy. `[CHƯA RÕ]` marketing, thị trường có được xem không.
- Biểu đồ vẽ bằng CSS; chưa thêm thư viện biểu đồ.

## Phí vận chuyển khi mua hàng (FE dựng 10/12/2026, chờ duyệt)
`[XÁC NHẬN]` 10/12/2026:
- Chỉ nhập ở **Chứng từ mua hàng** (không có ở Đơn mua hàng): ô "Phí vận chuyển" và chọn **Trả nhà cung cấp** hoặc **Trả bên vận chuyển**.
- Trả nhà cung cấp thì cộng vào công nợ phải trả. Trả bên vận chuyển thì không cộng vào công nợ nhà cung cấp (Có 3388). Cả hai đều nằm trong "Tổng tiền thanh toán" của chứng từ (xem 14/12/2026 bên dưới).
- ~~Cả hai trường hợp phí đều cộng vào giá vốn, chia cho các dòng~~ **Đã bỏ 14/12/2026**: xem quyết định mới bên dưới.

`[XÁC NHẬN]` 11/12/2026: phí là của **cả đơn**, phải nhập khi lập chứng từ mua và xem lại phải thấy rõ. Đã đưa ô nhập thành dải riêng "Phí vận chuyển cả đơn" ngay trên lưới hàng; xem lại hiện số in đậm và bên được trả; cột trên dòng đổi tên "Phí VC được chia" (phần mềm tự chia, không nhập theo món). `[GIẢ ĐỊNH]` "phải nhập" = bắt buộc: chứng từ mới để trống, cất khi chưa nhập thì báo lỗi, không có phí thì gõ 0.

`[XÁC NHẬN]` 14/12/2026 (thay quyết định 10/12 và bản "tách hẳn" cùng ngày): **chứng từ mua chỉ hiện tổng phí vận chuyển của cả đơn, không hiện phần chia theo mặt hàng; nhưng phần mềm vẫn chia ngầm phí vào giá vốn từng mặt hàng ở kho** (để trang Tồn kho tab Giá, giá bán và lãi lỗ dùng giá vốn đúng).

- Lưới hàng tiền chỉ còn: Số lượng, Đơn giá (gốc), % CK, Chiết khấu, % thuế, Tiền thuế, Giá nhập (một đơn vị) và Giá trị nhập kho; bỏ Thành tiền, Đơn giá sau thuế, Phí VC được chia. Giá nhập trên chứng từ = giá trị nhập kho / số lượng, giá trị nhập kho = tiền hàng − chiết khấu + thuế (chưa gồm phí).
- "Tổng tiền thanh toán" = Σ giá trị nhập kho + phí vận chuyển (cả khi trả bên vận chuyển; form có thêm dòng "Trong đó trả bên vận chuyển"). Danh sách chứng từ mua thêm cột "Giá trị nhập kho" để các cột cộng ra đúng tổng.
- Chia ngầm: `allocateShipping` chia phí theo tỷ trọng (tiền hàng − chiết khấu) của từng dòng, phần dư vào dòng cuối (tất cả bằng 0 thì chia theo số lượng). Kết quả lưu ở `shippingAmount` của dòng nhưng không hiện trên chứng từ. `landedValue(line) = stockValue + shippingAmount` là giá trị nhập lô: giá vốn lô, tồn kho, phiếu nhập kho dùng số này. Vì vậy ở Tồn kho tab Giá: Giá nhập = Giá gốc + Tiền thuế + Phí vận chuyển (ví dụ GAO-ST25: 145.000 + 7.250 + 3.122 = 155.372) và khác "Giá nhập" trên chứng từ mua (không gồm phí).
- Hạch toán `[XÁC NHẬN]`: phí **Nợ TK 1562** (Chi phí thu mua hàng hóa), Có 331 nếu trả nhà cung cấp, Có TK tiền nếu trả ngay, Có 3388 nếu trả bên vận chuyển. Sau đó từng dòng hàng ghi **Nợ TK kho (156x…) / Có 1562** đúng phần phí được chia, nên 1562 tự về 0 và TK kho đã gồm phí. Công nợ nhà cung cấp chỉ gồm phí khi phí trả nhà cung cấp.
- Báo cáo mua hàng theo mặt hàng (cột "Phí hàng về kho") lấy phần phí chia của từng dòng. Đối chiếu kho và sổ cái vẫn bỏ TK 1562 (số dư về 0, không có số lượng).
- Đã kiểm tra bằng chứng từ thử (phí 100.000, trả NCC): hàng 6.702.846 + phí chia 36.333 + 37.518 + 26.149 = Σ giá trị lô 6.802.846; giá vốn lô 41.893 / 38.671 / 38.671 so với giá nhập trên chứng từ 41.278 / 38.102 / 38.102.

`[GIẢ ĐỊNH]`: mặc định chọn "Trả nhà cung cấp"; số phí nhập là tổng tiền thực trả, không tính thuế riêng; trả lại hàng mua chỉ tính tiền hàng, không hoàn phí.

**Chưa làm:** phí trả bên vận chuyển chưa tự sinh phiếu chi hay công nợ bên vận chuyển (lập phiếu chi tay nếu cần). Tab "Chi phí" kiểu MISA đã làm 14/12/2026, xem mục "Tab Chi phí của chứng từ mua hàng" ngay dưới.

**Khi làm BE (cần người dùng duyệt, chưa sửa SQL):** `purchase_voucher` thêm `shipping_fee`, `shipping_payee`; từ 14/12/2026 chứng từ không hiện phần chia, nhưng BE vẫn phải tính phần phí chia theo dòng (`purchase_voucher_line.purchase_cost_amount`) để ra giá vốn lô; phí hạch toán Nợ 1562 rồi chuyển vào TK kho (Có 1562). Nếu sau này làm tab "Chi phí" (`purchase_cost_link`) thì phải tránh cộng phí hai lần.

## Tham chiếu đơn mua trên Chứng từ mua hàng (11/12/2026, chờ duyệt)

`[XÁC NHẬN]` 11/12/2026: bấm "Tham chiếu" được ngay, không cần chọn nhà cung cấp trước. Chưa chọn thì hộp "Chọn đơn mua hàng" liệt kê mọi đơn chưa hoàn thành (có cột Nhà cung cấp, lọc theo cột); đồng ý xong chứng từ tự điền nhà cung cấp của đơn. Đã chọn nhà cung cấp thì chỉ liệt kê đơn của họ. Một chứng từ chỉ lấy đơn của một nhà cung cấp.

## Bố cục cột Chứng từ mua hàng (10/12/2026, chờ duyệt)

- Danh sách: thêm các cột Tiền hàng, Chiết khấu, Tiền thuế GTGT đứng liền trước Phí vận chuyển và Tổng tiền thanh toán; Diễn giải chuyển ra sau. Phí trả bên vận chuyển ghi "(trả riêng)" và không cộng vào dòng tổng của cột phí, để Tiền hàng − Chiết khấu + Thuế + Phí = Tổng thanh toán.
- Lưới chi tiết (danh sách và form): Mã hàng, Tên hàng, ĐVT, Số lượng, Đơn giá, Thành tiền, % CK, Chiết khấu, % thuế, Tiền thuế, Phí vận chuyển, Giá trị nhập kho; sau đó mới đến Đơn giá sau thuế, Kho, Số lô, Hạn sử dụng, Đơn mua hàng, các tài khoản. Dòng tổng không hiện số 0 ở đơn giá và tỷ lệ.
- Khác thứ tự cột trên ảnh MISA, đổi theo yêu cầu người dùng.

## Giá mua hiển thị đủ bốn phần (10/12/2026, chờ duyệt)

`[XÁC NHẬN]` Chỗ nào xem giá mua đều có: Giá gốc (chưa thuế, sau chiết khấu), Tiền thuế, Phí vận chuyển, Giá nhập (= tổng ba phần).

- Đã làm: Tồn kho (chế độ Giá, tab Đơn mua, tab Theo lô), Lịch sử mua bán, cửa sổ chọn phiếu nhập, danh mục Vật tư hàng hóa (giá mua gần nhất), cột Giá nhập trên chứng từ mua.
- Lô không đến từ chứng từ mua (tồn đầu kỳ, hàng bán trả lại...) chỉ có Giá nhập.
- Giá mua gần nhất của hàng nay lấy từ chứng từ mua nhập kho mới nhất (trước là số bịa).
- Chưa thêm: đơn mua hàng (chưa có ô phí vận chuyển), các cột giá vốn khi xuất.
- Dữ liệu mẫu: nửa số chứng từ mua được gán phí vận chuyển để xem thử.
- Backend: phần tách lấy từ dòng chứng từ mua sinh ra lô, không thêm cột vào bảng lô.

## Bàn làm việc → Tổng quan (FE dựng 10/12/2026, chờ duyệt)

Nguồn: ảnh MISA (tab Tổng quan tài chính, danh sách biểu đồ trong hộp "Tùy chọn"). `[XÁC NHẬN]` bỏ các biểu đồ trùng.

**Đã gộp:** Tiền, Lợi nhuận, Phải thu, Phải trả, Tình hình tài chính → hàng ô số; Doanh thu theo thời gian, Phân tích doanh thu, Phân tích lãi lỗ → "Doanh thu, chi phí, lợi nhuận"; Phân tích công nợ → tuổi nợ và danh sách quá hạn; Phân tích tồn kho, Tồn kho → ô giá trị tồn; Số dư tài khoản → ô Tiền. Giữ: Mặt hàng doanh thu cao nhất, Dòng tiền. Tab MISA Doanh thu, Lãi lỗ, Công nợ, Tồn kho gộp vào Tổng quan.

**Chưa đưa vào, cần người dùng quyết:** "Tình hình sức khỏe doanh nghiệp" (ROE, ROA, khả năng thanh toán cần số liệu kế toán đầy đủ, phần mềm không có); "Chi phí theo khoản mục chi phí" (trên MISA đang bằng 0); tab Thông báo (chưa có thông tin, vẫn là trang giữ chỗ). Không làm đổi biểu đồ từng ô (hộp "Tùy chọn"): bố cục cố định, một bộ lọc kỳ chung.

`[GIẢ ĐỊNH]` Lợi nhuận chỉ tính trên doanh thu đã có giá nhập (công thức xem mục sửa theo phản hồi bên dưới). Quyền xem trang: ai có Thống kê bán hàng, Quỹ hoặc Ngân hàng; từng khung ẩn theo quyền tương ứng. **Khi làm BE:** backend phải bỏ số mà người dùng không có quyền xem.

### Sửa theo phản hồi (10/12/2026, chờ duyệt)

- `[XÁC NHẬN]` Giữ định nghĩa chi phí, doanh thu, lợi nhuận hiện tại; người dùng sẽ hỏi kế toán và sửa sau.
- `[XÁC NHẬN]` Ô Phải thu, Phải trả, Giá trị tồn kho ở Tổng quan bấm vào mở trang tương ứng. Số tiền ghi đủ đến đồng.
- `[XÁC NHẬN]` Lợi nhuận = giá bán − giá nhập; giá nhập = giá gốc + thuế + phí vận chuyển − chiết khấu. Bỏ khái niệm "lợi nhuận gộp", Tổng quan không còn trừ chi khác (TK 6xx, 8xx); thay cho công thức trước đó. Giá bán là giá chưa thuế (`[XÁC NHẬN]` 09/12/2026), sau chiết khấu, trừ hàng trả lại; hàng dịch vụ giá nhập = 0, hàng trả lại nhập kho trừ lại giá nhập.
- `[XÁC NHẬN]` 10/12/2026 công thức. Mua: thành tiền = đơn giá × số lượng; giá trị nhập = thành tiền − chiết khấu; thuế = giá trị nhập × % thuế; tổng thanh toán = giá trị nhập + thuế + vận chuyển. Bán: tổng tiền hàng = đơn giá × số lượng; thuế tính trên tiền hàng sau chiết khấu; tổng thanh toán = tiền hàng sau chiết khấu + thuế. Lợi nhuận cộng toàn bộ trong khoảng thời gian đang xem, tính theo hàng đã bán (như phần mềm đang làm).
- Đã sửa lỗi: giá vốn hàng bán trả lại chưa được trừ lại; dòng dịch vụ bị coi là chưa có giá vốn.
- `[XÁC NHẬN]` 10/12/2026 bỏ khung "Hàng sắp hết theo sức bán 30 ngày" (không có trên MISA; số đủ bán dễ sai vì hàng có thể hết trong ngày hoặc nằm lâu trong kho). Không làm thống kê "Bán 30 ngày, Đủ bán". Số hết hạn, sắp hết hạn xem ở Tồn kho.

### Báo cáo → Bán hàng → Công nợ (10/12/2026, chờ duyệt)

Đã dựng đủ 13 báo cáo theo ảnh MISA tại `/ban-hang/bao-cao` (và nút Báo cáo ở thanh trên), mã ở `features/reporting/reports`, số liệu giả ở `mocks/receivableLedger.ts` và `mocks/receivableReportsDb.ts`. Luồng: danh sách → hộp tham số (kỳ hoặc đến ngày, Thống kê theo, Nhóm KH, chọn khách; không chọn khách = tất cả) → kết quả có lọc theo cột, Xuất excel, In (A4 ngang, biên bản và thông báo mỗi khách một trang), bấm số chứng từ mở chứng từ gốc. Quyền xem theo "Công nợ phải thu".

- Báo cáo dùng bảng HTML riêng, không dùng AG Grid (bản Community không nhóm hàng, và phải in được). Khi làm BE cần phân trang cho báo cáo lớn.
- `[TỪ ẢNH]` Hóa đơn **không có hạn nợ** là một cột riêng, không tính quá hạn. Đã áp dụng cho cả trang Công nợ và Bàn làm việc (trước đó coi ngày chứng từ là hạn `[GIẢ ĐỊNH]`).
- Số dư cuối kỳ khớp nhau giữa các báo cáo và trang Công nợ. Báo cáo tuổi nợ tính theo hóa đơn còn nợ, chưa trừ trả trước.
- `[GIẢ ĐỊNH]` "Thống kê theo" của Tổng hợp chỉ có Nhân viên, Nhân viên và khách hàng, Khoản giảm trừ (chưa có Công trình, Hợp đồng, Đơn đặt hàng, Đơn vị kinh doanh). Chỉ có TK 131, tiền VND. Thông báo công nợ luôn hiện mọi chứng từ phát sinh (chưa có 2 ô tùy chọn của MISA).
- `[CHƯA RÕ]` Tên đơn vị, địa chỉ, mã số thuế in trên biên bản, thông báo (đang in "Foodland JSC", chưa có địa chỉ). Có cần xuất .xlsx đúng định dạng, gửi email/Zalo không.
- Còn lại: rồi Mua hàng, Kho, Quỹ, Ngân hàng, Tổng hợp...

### Báo cáo → Bán hàng và Đơn đặt hàng (10/12/2026, chờ duyệt)

Đã dựng 11 báo cáo theo ảnh MISA, cùng chỗ với nhóm Công nợ. Số liệu giả ở `mocks/salesReportsDb.ts`, `mocks/orderReportsDb.ts`, nền chung `mocks/salesReportData.ts`.

- **Bán hàng:** Tổng hợp bán hàng theo mặt hàng, Sổ chi tiết bán hàng, Sổ nhật ký bán hàng, S35-DN, Sổ chi tiết theo mã quy cách, Tổng hợp xuất kho bán hàng.
- **Đơn đặt hàng:** Tình hình thực hiện, Chi tiết tình hình thực hiện, Tổng hợp lãi lỗ theo đơn, Chi tiết lãi lỗ theo đơn, Tồn kho và đặt hàng chưa giao.
- Chỗ MISA ghi "giá vốn", "lãi gộp" thì ghi **giá nhập**, **lợi nhuận** theo công thức `[XÁC NHẬN]` 10/12. Dòng chưa xuất kho chưa có giá nhập nên không tính lợi nhuận.
- `[XÁC NHẬN]` 10/12/2026: cột MISA có mà phần mềm **chưa có số liệu thì giữ cột và để trống, không bỏ** (áp dụng cho mọi báo cáo). Lãi lỗ theo đơn có CP bán hàng, CP quản lý, CP khác để trống; bản chi tiết có dòng "Chi phí khác" để trống. Lợi nhuận không trừ chi phí khác.
- `[GIẢ ĐỊNH]`: doanh số đã thực hiện của đơn tính theo tỷ lệ số lượng đã giao; đơn đã hủy không vào báo cáo; "Đơn vị", "Đơn vị tính" và "Thống kê theo" chưa làm; Sổ theo mã quy cách có đủ 5 cột mã quy cách, hiện chỉ cột 1 có số (lấy từ dòng chứng từ bán).
- `[CHƯA RÕ]`: các lựa chọn "Thống kê theo" của Tổng hợp bán hàng, Sổ chi tiết, Tình hình thực hiện đơn (cần ảnh danh sách thả xuống).
- Báo cáo chỉ tính trên chứng từ bán; trang Thống kê còn cộng lịch sử bán mẫu (`salesHistorySeed`) nên hai bên lệch nhau khi dùng dữ liệu giả.
- Thêm đơn đặt hàng mẫu DDH0201–0204 nối với chứng từ bán mẫu. Không thêm bảng hay trường dữ liệu.


### Báo cáo → Mua hàng (10/12/2026, chờ duyệt)

Đã dựng 12 báo cáo theo ảnh MISA ở **Mua hàng → Báo cáo**; nút "Báo cáo" trên thanh đầu có thẻ chọn Bán hàng / Mua hàng. Quyền xem: "Công nợ phải trả". Số liệu giả ở `mocks/payableReportsDb.ts`, `mocks/payableLedger.ts`, `mocks/purchaseReportsDb.ts`; phần tính công nợ dùng chung với bên phải thu ở `mocks/debtReportParts.ts`.

- **Công nợ (TK 331):** Tổng hợp, Chi tiết, Theo hóa đơn, Theo mặt hàng, Phân tích tuổi nợ, Chi tiết tuổi nợ, Biên bản đối chiếu.
- **Mua hàng:** Tổng hợp mua hàng, Sổ chi tiết, Sổ chi tiết theo mã quy cách, Sổ nhật ký, Tình hình thực hiện đơn mua.
- Khác MISA:
  - Sổ nhật ký tách "Tiền hàng sau chiết khấu", "Thuế GTGT", "Phí vận chuyển trả NCC", "Phải trả người bán". MISA ghi ở cột "Phải trả người bán" số **chưa gồm thuế**; ở đây cột đó gồm thuế để khớp công nợ.
- Cột để trống vì chưa có số liệu `[XÁC NHẬN]` 10/12/2026: giá trị giảm giá (chưa có chứng từ giảm giá hàng mua), phí trước hải quan, CL tỷ giá do đánh giá lại ngoại tệ.
- Sổ theo mã quy cách có đủ 5 cột mã quy cách, hiện chỉ cột 1 có số (lấy từ dòng đơn mua, vì dòng chứng từ mua không có trường này). Bảng rộng hơn màn hình nên cuộn ngang như MISA.
- Mẫu tuổi nợ hiện đủ mọi khoảng, khoảng không có số thì để trống.
- `[GIẢ ĐỊNH]`: chiết khấu trừ thẳng vào dòng hàng trên TK 331; Sổ chi tiết mua hàng không liệt kê hàng trả lại (Sổ theo mã quy cách và Tổng hợp có); đơn mua đã hủy không vào báo cáo; "giá trị đã thực hiện" lấy theo giá trên chứng từ mua; lựa chọn thứ hai của "Theo hóa đơn" (kèm hóa đơn còn phải trả đầu kỳ) làm giống bên phải thu.
- `[CHƯA RÕ]`: các lựa chọn "Thống kê theo" (cần ảnh danh sách thả xuống), nên chưa làm.
- Đã đối chiếu trên dữ liệu giả: năm báo cáo công nợ phải trả cho cùng số dư với trang Công nợ, kể cả khi thêm phiếu chi có chiết khấu và hàng trả lại. Không thêm bảng hay trường dữ liệu.

### Báo cáo → Kho (11/12/2026, chờ duyệt)

Đã dựng 13 báo cáo theo ảnh MISA ở **Kho → Báo cáo**; nút "Báo cáo" trên thanh đầu có thêm thẻ Kho. Quyền xem: "Kho". Số liệu giả ở `mocks/stockLedger.ts` (một dòng phát sinh cho mỗi lần nhập, xuất) và `mocks/stockReportsDb.ts`. Giá trị theo giá nhập, giá xuất đích danh theo phiếu nhập.

- **Danh sách:** Tổng hợp tồn kho, Tổng hợp theo nhóm VTHH, Tồn trên nhiều kho (bảng chéo), S10-DN, Sổ chi tiết vật tư hàng hóa, Sổ chi tiết theo chứng từ nhập, Tiến độ sản xuất, Tổng hợp xuất kho theo lệnh sản xuất, Hàng tồn kho theo chứng từ nhập, Sổ chuyển kho nội bộ, Đối chiếu giữa các chi nhánh, Phiếu xuất kho chưa lập hóa đơn, Thẻ kho (số lô, hạn dùng).
- Cột chưa có số liệu để trống: "Đơn giá bán" ở Sổ chi tiết.
- Báo cáo đối chiếu chi nhánh luôn trống (chưa có chi nhánh), giữ đủ cột. Bảng thẻ "Nhập hàng từ chi nhánh khác" là `[GIẢ ĐỊNH]` (đảo hai nửa của bảng "Xuất").
- Hai báo cáo sản xuất mở ra bảng trống: chưa có lệnh sản xuất và `[CHƯA RÕ]` mẫu cột (không có ảnh bản in).
- Tổng hợp tồn kho: "Mua hàng", "Bán hàng", "Giá trị bán hàng" chỉ tính mua và bán. Chuyển kho, trả lại, nhập xuất khác không vào các cột này nhưng vẫn tính vào Cuối kỳ, nên Đầu kỳ + Mua − Bán có thể khác Cuối kỳ. Cần người dùng xác nhận.
- "Hàng tồn kho theo chứng từ nhập" không gồm phần "Chờ hàng về" (chưa gắn phiếu nhập).
- `[CHƯA RÕ]`: ô "Thống kê theo", ô "Đơn vị tính" và "Hiển thị theo dạng mở rộng" chưa làm vì chưa có ảnh các lựa chọn.
- Đã đối chiếu trên dữ liệu giả: số lượng và giá trị tồn ở các báo cáo khớp trang Tồn kho theo từng kho và từng mặt hàng (kể cả sau khi thêm phiếu chuyển kho và phiếu xuất khác). Không thêm bảng hay trường dữ liệu.

### Báo cáo → Công cụ dụng cụ (11/12/2026, chờ duyệt)

Đã dựng 6 báo cáo theo ảnh MISA ở **Công cụ dụng cụ → Báo cáo** (tab này thay tab "Báo cáo phân tích" đang để trống); nút "Báo cáo" trên thanh đầu có thêm thẻ Công cụ dụng cụ. Quyền xem: "Công cụ dụng cụ". Số liệu tính từ CCDC đã ghi tăng, khai đầu kỳ và chứng từ phân bổ (`mocks/toolReportsDb.ts`), theo ngày hạch toán.

- **Danh sách:** Bảng tính phân bổ (mẫu in), Bảng tính phân bổ theo năm, Sổ theo dõi, Chi tiết giảm, Sổ theo dõi theo đơn vị sử dụng, Thống kê nhóm theo đơn vị sử dụng.
- Chi tiết giảm luôn trống: Ghi giảm không làm `[XÁC NHẬN]` 08/12/2026. "Số lượng giảm" ở các báo cáo khác luôn 0.
- CCDC dùng ở nhiều đơn vị: giá trị và số đã phân bổ chia theo số lượng, đơn vị cuối nhận phần lẻ `[GIẢ ĐỊNH]`.
- Thêm so với MISA: cảnh báo ghi rõ tháng nào trong kỳ chưa phân bổ (chỉ hiện trên màn hình, không in).
- **Khác MISA ở Bảng theo năm:** trên ảnh, MISA ra "Giá trị còn lại" âm, lệch với Sổ theo dõi cùng ngày (có vẻ cộng hai lần phần đã phân bổ đầu kỳ). Ở đây còn lại = giá trị CCDC − đã phân bổ, khớp Sổ theo dõi. Cần người dùng xác nhận.
- Đã đối chiếu trên dữ liệu giả: tổng giá trị, đã phân bổ, còn lại, số lượng khớp giữa 5 báo cáo có số và với dữ liệu ghi tăng, phân bổ. Không thêm bảng hay trường dữ liệu.
- Hai báo cáo sản xuất ở Kho: người dùng cho biết MISA chưa có bản ghi nào nên không mở được, giữ bảng trống.

### Báo cáo → Quỹ và Ngân hàng (11/12/2026, chờ duyệt)

Đã dựng 5 báo cáo theo ảnh MISA ở **Quỹ → Báo cáo** và **Ngân hàng → Báo cáo** (hai tab này thay tab "Báo cáo phân tích" đang để trống); nút "Báo cáo" trên thanh đầu có thêm thẻ Quỹ, Ngân hàng. Số liệu tính từ phiếu thu, chi, chuyển tiền nội bộ, chứng từ bán, mua trả tiền ngay, số dư đầu kỳ và công nợ (`mocks/cashReportsDb.ts`). Không thêm bảng hay trường dữ liệu.

- **Quỹ:** Sổ kế toán chi tiết quỹ tiền mặt, Dự báo thu, chi công nợ, Dòng tiền.
- **Ngân hàng:** Sổ tiền gửi ngân hàng, Bảng kê số dư ngân hàng, Dự báo thu, chi công nợ, Dòng tiền (hai báo cáo cuối dùng chung với Quỹ).
- Quyền xem `[GIẢ ĐỊNH]`: Dự báo cần đủ Quỹ, Ngân hàng, Công nợ phải thu, Công nợ phải trả; Dòng tiền cần Quỹ và Ngân hàng.
- Chứng từ bán, mua thanh toán chuyển khoản chưa có ô chọn tài khoản ngân hàng nên gom vào dòng "Chưa gắn tài khoản ngân hàng". Muốn gắn đúng tài khoản phải thêm trường, cần hỏi trước.
- Dự báo `[GIẢ ĐỊNH]`: công nợ còn lại đến hôm nay; tiền trả trước chưa đối trừ được trừ vào hóa đơn đến hạn sớm nhất để không tính thu, chi hai lần (khác MISA). Cột "Diễn giải" ghi tên đối tượng (MISA để trống).
- Dòng tiền `[GIẢ ĐỊNH]`: "Kỳ trước" là khoảng liền trước kỳ đang chọn; chuyển tiền nội bộ không tính; chứng từ bán trả tiền ngay xếp mục 100, mua trả tiền ngay xếp mục 200.
- "Sắp xếp chứng từ theo thứ tự lập" hiện theo thứ tự lưu của dữ liệu giả; backend cần sắp theo thời điểm tạo.
- **Khác MISA ở Dòng tiền:** trên ảnh, MISA ra Thực thu, Thực chi = 0 dù sổ quỹ cùng kỳ có thu, chi. Ở đây tính từ chứng từ thực tế. Cần người dùng xác nhận.
- Sửa lỗi cũ: phiếu chi sinh từ chứng từ mua hàng và phiếu thu trả lại hàng mua ghi TK đối ứng 131, nay ghi 331 (cả ở trang Quỹ).
- Đã đối chiếu trên dữ liệu giả: 108 phép so số dư với trang Quỹ, Ngân hàng và công nợ, không lệch.

### Báo cáo → Báo cáo tài chính (11/12/2026, chờ duyệt)

Đã dựng 11 báo cáo theo ảnh MISA và bản PDF B09-DN, ở thẻ **Báo cáo tài chính** của nút "Báo cáo" trên thanh đầu. Không thêm bảng hay trường dữ liệu.

- **Danh sách:** Bảng cân đối tài khoản (2 mẫu), B01-DN, B02-DN, Tình hình thực hiện nghĩa vụ với nhà nước, B03-DN (trực tiếp, gián tiếp), B09-DN, B01a-DN, B02a-DN, B03a-DN.
- **Nguồn số:** sổ cái dựng từ số dư đầu kỳ và mọi chứng từ bán, mua, trả lại, kho, thu chi, chuyển tiền, phân bổ CCDC (`mocks/generalLedger.ts`). Backend thật cần có bảng sổ cái.
- Quyền xem `[GIẢ ĐỊNH]`: phải xem được cả Quỹ, Ngân hàng, Công nợ phải thu, Công nợ phải trả, Kho, Công cụ dụng cụ.

**Cách tính `[GIẢ ĐỊNH]`, cần kế toán xác nhận**

- Hàng tồn kho và giá vốn ghi theo giá **chưa thuế GTGT** (gồm phí vận chuyển). Vì vậy lợi nhuận trên B02 khác số ở trang Thống kê (giá bán − giá nhập có thuế).
- Phí vận chuyển trả riêng cho bên vận chuyển ghi Có 3388. Chênh lệch giá khi trả lại hàng mua ghi vào 632.
- Phần mềm không lập chứng từ kết chuyển: TK doanh thu, chi phí còn số dư trên Bảng cân đối tài khoản; B01 tự cộng lãi, lỗ vào mã 421.
- Số dư đầu kỳ được tính cho mọi kỳ, kể cả kỳ trước ngày chốt số dư (giống sổ quỹ).
- B01, B02, B03: ảnh MISA mới thấy một phần, chỉ tiêu còn lại và cách lấy tài khoản làm theo Thông tư 200 (`mocks/financialForms.ts`).

**Khác MISA**

- Chưa có "Lấy dữ liệu từ báo cáo tài chính đã lập" (phần mềm chưa lưu báo cáo đã lập), ô "BCTC đã được kiểm toán" và "Ý kiến kiểm toán".
- B09: mục II.1 trong PDF còn sót câu hướng dẫn cấu hình của MISA, thay bằng "Bắt đầu từ ngày 01/01 đến ngày 31/12". "Lĩnh vực kinh doanh" để trống, kế toán cho biết nội dung thì điền.
- B09: chỉ tiêu nào sổ cái chưa tính được thì để trống, đủ dòng và cột như PDF.
- Các báo cáo này mới có In (khổ dọc cho B01, B02, B03, B09), chưa có Xuất excel.

**Giới hạn**

- Lương, khấu hao TSCĐ, vay, thuế ngoài GTGT… chỉ có số khi được nhập bằng chứng từ hoặc số dư đầu kỳ. Số liệu để tham khảo nội bộ, không dùng nộp cơ quan thuế.
- Dữ liệu giả thiếu số dư đầu kỳ vốn (TK 411) nên Bảng cân đối lệch 334.167.520 đ, báo cáo có cảnh báo ghi rõ. Cũng thiếu số dư đầu kỳ TK 242 nên chi phí trả trước ra âm.
- Giá trị hàng tồn kho trên B01 không so trực tiếp được với trang Tồn kho: một bên chưa thuế, một bên gồm thuế, và chứng từ mua giả cũ không tạo lô.

**Đã kiểm tra trên dữ liệu giả:** 156 phép đối chiếu không lệch (Nợ = Có; tiền khớp sổ quỹ, sổ tiền gửi; B03 trực tiếp = gián tiếp; B01 cân khi nhập đủ vốn đầu kỳ).

### Báo cáo còn lại (11/12/2026)

Đối chiếu với file "Phân tích yêu cầu phần mềm": còn 8 báo cáo trong menu Báo cáo chưa làm (sau khi làm 8 báo cáo phân tích, 11 báo cáo Thủ quỹ, Thủ kho, Ngân sách, nhóm Sổ cái, Nhật ký, nhóm Chi phí, lãi lỗ, nhóm Sổ công nợ và nhóm Báo cáo đối chiếu ở các mục dưới).

- `[XÁC NHẬN]` Làm tiếp khi người dùng gửi ảnh MISA từng nhóm (danh sách, hộp tham số, kết quả), không tự dựng trước: Phân tích (đã đủ 9 báo cáo từ 14/12/2026). Nhóm Sổ công nợ và Báo cáo đối chiếu đã dựng 14/12/2026.
- `[XÁC NHẬN]` 14/12/2026 **không làm**: Khế ước vay (4), Tài sản cố định (3) vì công ty không dùng các phần này trên MISA. Ngân sách trước cũng để sau, nay người dùng đã gửi ảnh nên đã dựng. "Báo cáo yêu thích" MISA đang không dùng.
- Người dùng sẽ trao đổi lại với kế toán về cách tính các loại chi phí; chưa đổi cách tính cho tới khi có kết quả (xem các mục `[GIẢ ĐỊNH]` ở phần Báo cáo tài chính).

### Báo cáo → Báo cáo phân tích (11/12/2026, chờ duyệt)

`[TỪ ẢNH]` 8 trong 9 báo cáo, ở menu Báo cáo, thẻ "Báo cáo phân tích":

- Theo thời gian: kết quả kinh doanh, doanh thu, chi phí. Xem theo Tháng, Quý hoặc Năm.
- Theo đơn vị: kết quả kinh doanh, doanh thu, chi phí; có cột tỷ trọng (doanh thu, chi phí).
- Số lượng bán, doanh số theo năm (nhóm theo khách hàng; Số lượng, Doanh số, Doanh thu thuần theo 12 tháng; in khổ A3 ngang) và so sánh theo kỳ giữa các năm (mẫu in).
- `[TỪ ẢNH]` Số lượng đã trừ hàng trả lại, doanh số chưa trừ, doanh thu thuần đã trừ hàng trả lại.

Mã ở `mocks/analysisReportsDb.ts`. Sáu báo cáo đầu lấy số từ sổ cái, cùng cách tính với B02-DN (giá chưa thuế); lợi nhuận trước thuế khớp B02 mã 50. Hai báo cáo số lượng lấy từ chứng từ bán.

**Đơn vị và khoản mục chi phí**

- Đơn vị lấy từ cột "Đơn vị" (gõ đúng mã đơn vị) trên dòng phiếu thu, chi, bán hàng, mua hàng, hàng trả lại, phiếu nhập kho, xuất kho, và từ phân bổ CCDC. Giá vốn đi theo đơn vị của dòng bán. (Sửa 11/12/2026: trước đó chỉ tính phiếu thu chi và phân bổ CCDC.)
- Khoản mục chi phí lấy từ phân bổ CCDC, dòng mua hàng, trả lại hàng mua và phiếu xuất kho.
- `[GIẢ ĐỊNH]` Không tích đơn vị nào thì lấy các đơn vị bậc 2, kèm cột "Chưa gắn đơn vị" để các cột cộng lại bằng tổng.
- `[CHƯA RÕ]` Dòng bán để trống cột "Đơn vị" thì có lấy phòng ban của nhân viên bán hàng không (hiện không lấy).

**Khác MISA có chủ ý**

- Dòng tỷ lệ % ở cột "Tổng cộng" tính trên số tổng; MISA cộng các tỷ lệ của từng đơn vị.
- Dòng chi phí con đánh số liên tục; MISA lặp số 5.

**`[GIẢ ĐỊNH]`**

- Tên hai chỉ số cuối bị khuất trong ảnh: "Lợi nhuận gộp/Doanh thu thuần (%)", "Lợi nhuận sau thuế/Doanh thu thuần (%)".
- Doanh thu thuần trừ thêm chiết khấu (ảnh chỉ cho thấy phần hàng trả lại).
- Dòng "Tổng cộng" cuối báo cáo so sánh, cách hiện khi xem theo Quý, Năm.
- Báo cáo lấy từ sổ cái cần quyền như báo cáo tài chính.

**Chưa làm, chờ ảnh**

- "Phân tích chi tiết doanh thu sản phẩm/nhóm sản phẩm" (đã làm 14/12/2026 theo ảnh kết quả, xem mục cuối): MISA báo một mặt hàng thuộc nhiều nhóm nên không phân tích được theo nhiều nhóm; phải phân tích theo vật tư hàng hóa hoặc chọn một nhóm.
- Các lựa chọn đang khóa: "Cùng kỳ giữa các năm", "Hai kỳ bất kỳ", "Đánh giá Tăng/Giảm giữa các kỳ", "Hiển thị theo dạng mở rộng". "Thống kê theo" mới có một kiểu đã thấy trong ảnh.

**Sửa kèm (ảnh hưởng báo cáo cũ):** số 0 không còn hiện "-0"; bản in mẫu không còn mất viền phải của bảng.

### Báo cáo → Thủ quỹ, Thủ kho, Ngân sách (11/12/2026, chờ duyệt)

`[TỪ ẢNH]` 11 báo cáo ở ba thẻ mới của menu Báo cáo, theo thứ tự của MISA:

- **Thủ quỹ (1):** Sổ quỹ tiền mặt. Mã ở `mocks/cashReportsDb.ts`.
- **Thủ kho (4):** tổng hợp tồn kho, tổng hợp tồn kho theo lô, thẻ kho (sổ kho), sổ chi tiết vật tư hàng hóa theo lô (nhóm ba cấp: kho → mặt hàng → số lô). Chỉ có số lượng. Mã ở `mocks/keeperReportsDb.ts`.
- **Ngân sách (6):** doanh thu, chi phí, ngân sách; mỗi loại theo thời gian và theo đơn vị. Mã ở `mocks/budgetReportsDb.ts`.

**Ngân sách**

- Phần mềm chưa có chức năng lập dự toán: cột "Dự toán" bằng 0, "Chênh lệch" bằng "Thực tế", cột phần trăm để trống (giống MISA của đơn vị hiện nay). Báo cáo có dòng ghi chú về việc này.
- "Thực tế" lấy từ sổ cái, cùng cách tính với B02-DN (giá chưa thuế).
- `[GIẢ ĐỊNH]` Bút toán không ghi đơn vị tính cho đơn vị cấp công ty. Chọn đơn vị con thì chỉ có phần ghi đúng đơn vị đó và đơn vị con của nó.
- `[GIẢ ĐỊNH]` "Kỳ báo cáo" chọn Tháng 1–12, Quý 1–4 hoặc Năm (ảnh chỉ thấy chữ "Tháng"). Ô "Đơn vị" chọn sẵn đơn vị cấp công ty (MISA để trống rồi báo bắt buộc nhập).

**`[GIẢ ĐỊNH]` Thủ quỹ, Thủ kho**

- Phần mềm chưa tách bước thủ quỹ, thủ kho ghi sổ: mọi phiếu đã lập đều tính, "Ngày ghi sổ kho" là ngày hạch toán. Vì vậy không có cảnh báo "chênh lệch với sổ kế toán" như MISA.
- Thẻ kho khi chọn tất cả kho vẫn hiện đủ hai đầu của phiếu chuyển kho (nhập, xuất cùng tăng, số tồn không đổi).
- Tổng hợp theo lô tách dòng theo số lô và hạn sử dụng. Hàng đã xuất còn chờ hàng về nằm ở dòng không có số lô.
- Cột "Ghi chú" của sổ quỹ chưa có nguồn số nên để trống.

**Đã kiểm tra trên dữ liệu giả:** 419 phép đối chiếu không lệch (lợi nhuận trước thuế khớp B02 mã 50; các cột đơn vị cộng lại bằng tổng; sổ quỹ thủ quỹ khớp sổ kế toán quỹ; Thủ kho khớp Tổng hợp tồn kho ở Kho). Dữ liệu mẫu chưa có phiếu nào của tháng 12 ghi đơn vị con, nên các cột đơn vị được thử thêm bằng phiếu chi tạm trên trình duyệt (không lưu vào mã).

### Báo cáo → Tổng hợp → Sổ cái, Nhật ký (11/12/2026, chờ duyệt)

`[TỪ ẢNH]` 13 báo cáo ở thẻ mới "Tổng hợp" của menu Báo cáo, theo thứ tự của MISA:

- Sổ chi tiết các tài khoản (kiểu "Chỉ có phát sinh" đổi tiêu đề thành Chi tiết phát sinh tài khoản).
- Bảng tổng hợp chứng từ gốc cùng loại (Ghi Có TK, Ghi Nợ TK).
- Sổ cái S03b-DN và S02c1-DN, Sổ đăng ký chứng từ ghi sổ S02b-DN, Nhật ký - Sổ cái S01-DN.
- Sổ nhật ký chung, Sổ nhật ký thu tiền S03a1-DN, chi tiền S03a2-DN.
- Bảng tổng hợp phát sinh tài khoản, Báo cáo tổng hợp theo mã thống kê, Liệt kê chứng từ chưa lập chứng từ ghi sổ.

Mã ở `mocks/ledgerReportsDb.ts`. Lấy cùng bút toán với Báo cáo tài chính (`mocks/generalLedger.ts`, mỗi bút toán nay kèm số chứng từ, diễn giải, loại chứng từ).

- Phần mềm chưa có chứng từ ghi sổ nên S02c1-DN chỉ có số dư ban đầu, S02b-DN để trống (MISA của đơn vị cũng vậy); Liệt kê chứng từ chưa lập liệt kê mọi chứng từ trong kỳ.
- S01-DN in theo kiểu MISA: phần nhật ký trước, sau đó các trang tài khoản (6 tài khoản một bảng), đối chiếu bằng "Thứ tự dòng".

- `[TỪ ẢNH]` "Sổ chi tiết các tài khoản" kiểu "Số dư và phát sinh": danh sách phẳng (dòng "Số dư đầu kỳ" của tài khoản rồi các bút toán, số dư lũy tiến, không cộng cuối bảng), cột Ngày chứng từ, Số chứng từ, Tên đối tượng, Diễn giải, Tài khoản, Phát sinh Nợ/Có, Dư Nợ/Có, Loại chứng từ. `[GIẢ ĐỊNH]` chọn nhiều tài khoản thì xếp nối tiếp theo số tài khoản (ảnh chỉ thấy TK 111).

**`[GIẢ ĐỊNH]` cần người dùng xem lại**

- Mã loại chứng từ ngoài BHCTT, GBC, HBBTL (ảnh MISA) tự đặt; danh sách chỉ có loại phần mềm lập được.
- Bảng tổng hợp chứng từ gốc: MISA chọn tài khoản ngay trên lưới; ở đây chọn bằng ô "Tài khoản Nợ/Có", để "Theo loại chứng từ" thì tự lấy.
- Số trang, ngày mở sổ ở chân sổ để trống.
- Các ô "Hiển thị theo dạng mở rộng", "In theo mẫu dọc", "Hiển thị phát sinh theo tiết khoản" khóa lại vì chưa có ảnh kết quả.

**Đã kiểm tra trên dữ liệu giả:** 748 phép đối chiếu không lệch (nhật ký chung cân Nợ - Có và khớp Bảng cân đối tài khoản; sổ cái, sổ chi tiết, bảng tổng hợp phát sinh khớp nhau; tài khoản 111 và hai sổ nhật ký thu, chi khớp Sổ kế toán quỹ).

### Báo cáo → Tổng hợp → Chi phí, lãi lỗ (11/12/2026, chờ duyệt)

`[TỪ ẢNH]` 9 báo cáo, đúng tên và thứ tự trong menu MISA:

- Báo cáo tổng hợp lãi lỗ theo đơn vị; Báo cáo chi tiết lãi lỗ theo đơn vị.
- Tổng hợp chi phí (thống kê theo Đơn vị hoặc Khoản mục chi phí); Tổng hợp chi phí theo đơn vị và khoản mục chi phí (mẫu in).
- Chi tiết phát sinh tài khoản theo đơn vị và khoản mục chi phí (thống kê theo Đơn vị, Khoản mục, hoặc cả hai).
- Tổng hợp chi phí công trình, hợp đồng theo khoản mục chi phí.
- Sổ chi tiết tài khoản theo đối tượng THCP, công trình, đơn hàng, hợp đồng và khoản mục chi phí (bắt buộc tích đối tượng, nhắc như MISA).
- Tình hình phân bổ chi phí trả trước; Bảng tính phân bổ chi phí trả trước.

Mã ở `mocks/costReportsDb.ts`, lấy cùng bút toán với sổ cái. Bút toán nay kèm Công trình, Đơn đặt hàng, Hợp đồng, Đối tượng THCP ghi trên dòng chứng từ. Hộp tham số đổi danh sách theo ô "Thống kê theo".

**Giới hạn của dữ liệu hiện có**

- Phiếu chi chưa có ô "Khoản mục CP" nên chi phí trả bằng tiền không vào các báo cáo theo khoản mục. SQL v9 đã có `cash_voucher_line.expense_item`; thêm ô trên form cần người dùng đồng ý.
- Chưa có chức năng nhập chi phí trả trước nên hai báo cáo cuối để trống (MISA của đơn vị cũng chưa có số liệu).
- Chưa có danh mục Công trình, Hợp đồng, Đối tượng THCP: danh sách để tích lấy từ các giá trị đã gõ trên dòng chứng từ.

**`[GIẢ ĐỊNH]` cần người dùng xem lại**

- Dòng không ghi đơn vị tính cho đơn vị cấp công ty.
- Lãi lỗ: "Doanh thu" gồm TK 511, 515, 711; "Chi phí khác" gồm TK 635, 811. Lãi/Lỗ khớp lợi nhuận trước thuế của B02 (giá vốn chưa thuế, khác định nghĩa lợi nhuận ở Bàn làm việc).
- Báo cáo chi tiết lãi lỗ: ảnh chỉ thấy mục "Doanh thu thuần" và "Doanh thu bán hàng, dịch vụ"; tên các mục còn lại tự đặt.
- "Kỳ trước": kỳ bắt đầu từ ngày 1 thì lùi đúng số tháng (01-11/12 → 01-11/11), còn lại lấy khoảng liền trước cùng số ngày.
- Mẫu in theo đơn vị và khoản mục: mỗi đơn vị một dòng tổng rồi các khoản mục (ảnh MISA trống).
- Cột "Nợ" ở báo cáo chi tiết phát sinh: phần ghi giảm chi phí hiện số âm.
- Ô "Thống kê theo" của báo cáo công trình, hợp đồng chỉ có hai lựa chọn Công trình, Hợp đồng.

**Đã kiểm tra trên dữ liệu giả:** 52 phép đối chiếu không lệch (Lãi/Lỗ khớp B02; báo cáo tổng hợp, chi tiết lãi lỗ và các báo cáo chi phí khớp nhau, kể cả khi gõ Đơn vị, Khoản mục, Công trình, Đơn hàng, Hợp đồng vào chứng từ); 114 báo cáo chạy không lỗi.

### Báo cáo → Tổng hợp → Sổ công nợ (14/12/2026, chờ duyệt)

`[TỪ ẢNH]` 5 báo cáo, đúng tên và thứ tự trong menu MISA:

- Chi tiết công nợ nhân viên theo công trình, hợp đồng: "Thống kê theo" Công trình hoặc Hợp đồng; tài khoản (141), lưới nhân viên, lưới công trình hoặc hợp đồng (có nút chọn Hợp đồng / Dự án). Chưa tích công trình, hợp đồng thì nhắc "Bạn chưa chọn <Công trình>" hoặc "<Hợp đồng/dự án>" như MISA.
- Tổng hợp công nợ nhân viên: "Thống kê theo" <Không chọn>, Công trình, Hợp đồng. Không chọn thì mỗi dòng một nhân viên (Tên đơn vị, Mã, Tên, TK công nợ, đầu kỳ, phát sinh, cuối kỳ); chọn Công trình, Hợp đồng thì mỗi dòng một công trình (hợp đồng) và tài khoản.
- Sổ chi tiết tài khoản theo đối tượng: gom theo "Tên đối tượng" rồi "TK công nợ", mỗi nhóm có dòng "Số dư đầu kỳ" và tổng phát sinh; ô Tài khoản, Loại đối tượng, Nhóm KH/NCC, lưới đối tượng, cộng gộp bút toán.
- S31-DN: Sổ chi tiết thanh toán với người mua (người bán): mẫu in, mỗi tài khoản và đối tượng một trang, có số dư lũy tiến.
- Sổ theo dõi thanh toán bằng ngoại tệ: mỗi bút toán hai cột Số tiền và Quy đổi ở cả Phát sinh Nợ, Có, Dư Nợ, Dư Có; ô Loại tiền chỉ có ngoại tệ (mặc định USD).

Mã ở `mocks/debtBookReportsDb.ts`, lấy cùng bút toán với sổ cái (đối tượng là `partnerId` của bút toán, số dư đầu kỳ lấy từ Nhập số dư ban đầu).

**Giới hạn của dữ liệu hiện có**

- Phần mềm chưa nhập chứng từ mua, bán bằng ngoại tệ nên Sổ theo dõi thanh toán bằng ngoại tệ gần như trống (chỉ phiếu thu, chi có ô loại tiền và tỷ giá).
- Công trình, hợp đồng là chữ gõ tay trên dòng chứng từ nên cột "Ngày ký", "Loại hợp đồng", "Bậc" của lưới chọn để trống hoặc bằng 1.
- Chưa có chứng từ tạm ứng riêng cho nhân viên: dòng thuộc nhân viên nào là do phiếu thu, chi chọn đối tượng là nhân viên ở TK 141, 334.

**`[GIẢ ĐỊNH]` cần người dùng xem lại**

- Ảnh MISA của hai báo cáo công nợ nhân viên đều trống: "Chi tiết" gom mỗi công trình (hợp đồng) một nhóm, trong đó mỗi nhân viên một nhóm con; cột "Tên hợp đồng" của bản Tổng hợp theo hợp đồng chưa thấy ảnh.
- Số dư đầu kỳ theo hợp đồng lấy từ tab "Chi tiết theo nhân viên, đơn vị, đơn hàng, hợp đồng" của số dư ban đầu; theo công trình chỉ có phát sinh trước kỳ vì số dư ban đầu chưa có ô công trình.
- "Dự án" trong lưới hợp đồng/dự án dùng chung danh sách với Công trình.
- Danh sách "Loại đối tượng": Khách hàng, Nhà cung cấp, Nhân viên. Ô "Thống kê theo" của Tổng hợp công nợ nhân viên chỉ thấy <Không chọn> trong ảnh nên thêm Công trình, Hợp đồng theo tên báo cáo.
- Sổ ngoại tệ: số bút toán là tiền quy đổi, Số tiền = Quy đổi chia tỷ giá của phiếu.
- S31-DN chỉ in đối tượng có số dư đầu kỳ hoặc phát sinh trong kỳ. `[CHƯA RÕ]` Ảnh MISA báo 1.843 trang nên có thể MISA in cả đối tượng không có số liệu. Dòng "Sổ này có ... trang" để dấu chấm vì chưa đếm trang.

**Đã kiểm tra trên dữ liệu giả:** phát sinh và số dư cuối kỳ cộng theo đối tượng khớp sổ cái ở TK 131 và 331; công nợ nhân viên theo công trình, hợp đồng, theo nhân viên khớp nhau trên phiếu tạm ứng, hoàn ứng thử; sổ ngoại tệ ra đúng số tiền nguyên tệ, quy đổi và dư; cả 5 báo cáo chạy không lỗi.

### Báo cáo → Báo cáo đối chiếu (14/12/2026, chờ duyệt)

`[TỪ ẢNH]` Tab mới "Báo cáo đối chiếu" (module `reconcile`) gồm 14 báo cáo, đúng tên và thứ tự trong menu MISA. Mã ở `mocks/reconcileReportsDb.ts`.

**Tính được từ dữ liệu hiện có**

- Đối chiếu chứng từ công nợ phải trả (phải thu) và chứng từ thanh toán: mỗi nhà cung cấp (khách hàng) một trang; dòng hóa đơn mua (bán) chưa thanh toán một lần trong kỳ, kèm các phiếu chi (thu) đã trừ vào hóa đơn đó, dòng "Cộng" sau mỗi hóa đơn và "Tổng cộng".
- Đối chiếu kho và sổ cái: theo ngày hoặc tháng; dòng đậm đầu tiên là số dư trước kỳ; "Xem chi tiết" mở danh sách chứng từ lệch (dòng đầu kỳ dùng hai lời giải thích cố định của MISA).
- Đối chiếu sổ theo dõi CCDC, chi phí trả trước và sổ cái (TK 242 hoặc 153): so chứng từ phân bổ CCDC với bút toán PBCC cùng số chứng từ.
- Kiểm tra nguyên nhân lệch sổ cái (hình thức chứng từ ghi sổ): mục 1 trống, mục 2 liệt kê mọi chứng từ trong kỳ vì phần mềm chưa lập chứng từ ghi sổ.

**Chỉ có khung như MISA, không có dòng nào** vì phần mềm chưa có chức năng nguồn: Đối chiếu chi phí mua trên chứng từ mua hàng và chứng từ chi phí (đã có tab Chi phí nhưng chưa dựng báo cáo này), Đối chiếu thông tin hóa đơn trên bảng kê mua vào, Báo cáo đối chiếu bảng kê thuế và sổ cái (chưa có bảng kê thuế), Đối chiếu lệnh lắp ráp, tháo dỡ, Đối chiếu nhập xuất giữa kế toán và thủ kho (không có bước thủ kho ghi sổ riêng), Đối chiếu sổ tài sản và sổ cái (chưa có TSCĐ), Đối chiếu giá thành và giá trị nhập kho (chưa có kỳ tính giá thành, lưới "Kỳ tính giá thành" trống nên chưa chạy được), Liệt kê chứng từ đã ghi sổ nhưng không lên sổ (luôn trống).

**`[GIẢ ĐỊNH]` cần người dùng xem lại**

- Số đã thanh toán của một hóa đơn gồm cả chiết khấu thanh toán trên phiếu thu, chi; chưa tính trả lại hàng đối trừ công nợ; số dư công nợ đầu kỳ không đưa vào báo cáo; hóa đơn đã tích "thanh toán ngay" không hiện.
- Báo cáo kho và sổ cái: giá trị sổ kho theo giá chưa thuế như sổ cái; chuyển kho không tính; dòng tồn đầu kỳ hoặc dòng sổ kho không có chứng từ tính vào số dư đầu kỳ như sổ cái. Ô "Lấy chứng từ chuyển kho hạch toán cùng TK Nợ/Có..." hiện tích sẵn và khóa như ảnh.
- Cột "Kỳ đối chiếu" chỉ thấy "Ngày" trong ảnh; thêm "Tháng" theo suy đoán.
- `[CHƯA RÕ]` Hóa đơn mua do bên vận chuyển thu phí riêng có phải hiện ở "Đối chiếu chi phí mua..." như chênh lệch không; cột nhóm thứ hai của "Đối chiếu thông tin hóa đơn trên bảng kê mua vào" bị cắt trong ảnh (đang dùng "Thông tin trên chứng từ" với cùng các cột); bố cục kết quả báo cáo giá thành chưa có ảnh.

**Đã kiểm tra trên dữ liệu giả:** cả 14 báo cáo chạy không lỗi và mở được từ giao diện; Xuất kho trên sổ kho khớp Phát sinh Có sổ cái từng ngày; hóa đơn mua trả hai lần (kèm chiết khấu) ra đúng số đã thanh toán và chênh lệch; cảnh báo "Bạn chưa chọn <Kỳ tính giá thành>" hiện đúng. Chênh lệch lớn ở cột Nhập kho là do các phiếu mua mẫu không có lô nhập kho, không phải lỗi báo cáo.

### Bán hàng, Mua hàng → Đối trừ chứng từ, Bỏ đối trừ, Bù trừ công nợ (14/12/2026, chờ duyệt)

`[TỪ ẢNH]` 4 hộp thoại cho mỗi phía (Bán hàng = phải thu 131, Mua hàng = phải trả 331), mở trên màn Công nợ như MISA, đóng thì về Công nợ. Mã: `features/accounting/debt-offsets`, `mocks/offsetDb.ts`, `mocks/debtOffsetStore.ts`.

- Đối trừ chứng từ: chọn đối tượng, "Lấy dữ liệu" ra chứng từ thanh toán chưa đối trừ (phiếu thu, chi chưa trừ vào hóa đơn, thu trước đầu kỳ, hàng trả lại không gắn hóa đơn) và chứng từ công nợ còn nợ; tích và nhập "Số tiền đối trừ". Tích dòng thì điền sẵn số còn lại, không quá phần còn thiếu để hai phía bằng nhau; bấm "Đối trừ" khi hai phía bằng nhau.
- Đối trừ chứng từ nhiều đối tượng: bước 1 chọn đối tượng (có cả thanh toán chưa đối trừ và công nợ), bước 2 kết quả và "Xem chi tiết", "Hoàn thành" mới lưu.
- Bỏ đối trừ: chọn đối tượng, tích các cặp đã đối trừ rồi bỏ; nợ hóa đơn và số chưa đối trừ trả lại như cũ.
- Bù trừ công nợ: một đối tượng vừa phải thu vừa phải trả; tích hóa đơn hai phía, số bù trừ hai phía bằng nhau; lập chứng từ BTxxxxx.

`[XÁC NHẬN]` 14/12/2026: đối trừ ghi bản đối trừ riêng và tính vào công nợ, không có bút toán; bù trừ công nợ sinh chứng từ và bút toán Nợ 331 / Có 131 (loại chứng từ mới `BTCN` "Bù trừ công nợ").

Ảnh hưởng: nợ từng hóa đơn (trang Công nợ, tuổi nợ, báo cáo công nợ theo hóa đơn) trừ theo đối trừ và bù trừ; số còn phải thu (trả) của đối tượng không đổi sau đối trừ. Bù trừ vào sổ cái, sổ công nợ đối tượng; ở các sổ chi tiết công nợ cũ (phải thu, phải trả) hiện như khoản "đã thu (trả)". "Đối chiếu chứng từ công nợ và chứng từ thanh toán" coi đối trừ, bù trừ là thanh toán.

**`[GIẢ ĐỊNH]` cần người dùng xem lại**

- Tiền chỉ có VND nên ô "Loại tiền" cố định; chưa có "Số CT xử lý chênh lệch tỷ giá" (cột để trống).
- Cột "Số tiền" của chứng từ thanh toán = số chưa đối trừ + số đã đối trừ; "Loại chứng từ" đặt tên theo loại chứng từ gốc (ví dụ "Công nợ đầu kỳ khách hàng" lấy từ ảnh).
- Đối trừ nhiều đối tượng tự ghép chứng từ cũ nhất trước, đến khi hết phía nhỏ hơn.
- Bù trừ chỉ lấy hóa đơn còn nợ (chưa bù trừ thu trước, giảm trừ khác); chứng từ bù trừ chưa có form xem lại, bấm số chứng từ ở báo cáo chỉ báo nơi xem.
- Menu "Đợt thu nợ" `[XÁC NHẬN]` 14/12/2026: không có danh sách, chỉ điền hộp "Thêm Đợt thu nợ" (tên, từ ngày, đến ngày, tổng công nợ, mục tiêu thu được theo % hoặc số tiền, diễn giải) rồi Cất. Mở trên màn Công nợ phải thu như các mục đối trừ; lưu ở `mocks/collectionDriveDb.ts` (chỉ lưu thông tin, chưa gắn phiếu thu `[GIẢ ĐỊNH]`; tổng công nợ điền sẵn bằng tổng phải thu hiện tại, sửa được).

## Cập nhật 14/12/2026 (đợt cuối của FE bước 1)

### Tab Chi phí của chứng từ mua hàng, báo cáo Tình hình phân bổ chi phí mua hàng
`[TỪ ẢNH]` Tab "3. Chi phí" của chứng từ mua hàng nhập kho có lưới chứng từ chi phí và 3 nút Chọn..., Loại bỏ, Phân bổ CP...; hộp "Chọn chứng từ chi phí" lọc Nhà cung cấp, Khoảng thời gian, Từ ngày, Đến ngày, bấm Lấy dữ liệu rồi tích chọn (cột Ngày hạch toán, Ngày chứng từ, Số chứng từ, Số hóa đơn, Ngày hóa đơn, Diễn giải, Nhà cung cấp, Tổng chi phí, Số phân bổ lần này, Lũy kế số đã phân bổ). Chân form có thêm "Chi phí mua hàng".

- `[GIẢ ĐỊNH]` **Chứng từ chi phí** = chứng từ mua hàng *không qua kho* có dòng hạch toán **TK 1562** (sửa tay "TK chi phí" ở lưới được khi loại 2). Tổng chi phí = tiền hàng sau chiết khấu của các dòng 1562 (chưa thuế). Có 3 chứng từ mẫu CPMH0001-0003 (dịch vụ "DV-GIAO-HANG"); CPMH0001 đã phân bổ một nửa vào một chứng từ nhập kho mẫu.
- Chọn chứng từ chi phí thì "Số phân bổ lần này" mặc định là phần chưa phân bổ, sửa tay được; không vượt phần còn lại; một chứng từ chi phí có thể phân bổ cho nhiều chứng từ mua. Chứng từ chi phí đã phân bổ thì không sửa, xóa được (gỡ ở tab Chi phí của chứng từ mua trước).
- "Phân bổ CP...": chọn chia chi phí cho các mặt hàng **theo giá trị** (tiền hàng sau chiết khấu) hoặc **theo số lượng**. Chia theo `allocateShipping(lines, fee, costTotal, basis)`; kết quả ở `costAmount` của dòng, **không hiện trên chứng từ**, chỉ vào giá vốn lô (`landedValue = giá trị nhập kho + phí vận chuyển chia + chi phí mua hàng chia`). Ở Tồn kho tab Giá, chi phí này cộng vào cột "Phí vận chuyển".
- Hạch toán: chứng từ chi phí tự Nợ 1562 / Có 331; chứng từ nhập kho thêm từng dòng Nợ TK kho / Có 1562 đúng phần chi phí được chia, nên 1562 về 0 (cùng cách với phí vận chuyển). "Tổng tiền thanh toán" của chứng từ nhập kho không gồm chi phí này vì đã trả ở chứng từ chi phí.
- Báo cáo đối chiếu → **Tình hình phân bổ chi phí mua hàng**: mỗi chứng từ chi phí trong kỳ một khối, các chứng từ mua nhận phân bổ, Chênh lệch = tổng chi phí − đã phân bổ, dòng Tổng cộng. Mã: `CostTab.tsx`, `PickCostModal.tsx`, `reconcileReportsDb.ts`, `purchaseVouchersDb.ts`.
- Chưa làm: báo cáo "Đối chiếu chi phí mua trên chứng từ mua hàng và chứng từ chi phí"; phân bổ tay từng dòng hàng.
- **Khi làm BE (cần người dùng duyệt):** bảng liên kết chứng từ chi phí ↔ chứng từ mua (`purchase_cost_link` đã có trong SQL v9, kiểm tra cột số tiền), cột `purchase_cost_amount` của dòng chứng từ giữ phần chi phí chia cho dòng; thêm cách chia (giá trị/số lượng) nếu chưa có.

### Phân tích chi tiết doanh thu sản phẩm/nhóm sản phẩm theo thời gian
`[TỪ ẢNH]` Báo cáo phân tích thứ 9: cột STT, Mã hàng, Tên hàng, ĐVT, Tổng cộng (Số lượng, Số tiền) rồi từng tháng/quý/năm (Số lượng, Số tiền); mỗi nhóm vật tư hàng hóa một dòng tổng (số La Mã, mã nhóm, tên nhóm) và các mặt hàng bên dưới. Hộp tham số: kỳ theo tháng/quý/năm, Đơn vị tính chính, Nhóm VTHH hoặc chọn mặt hàng. `[GIẢ ĐỊNH]` Số tiền là doanh thu chưa thuế sau chiết khấu, đã trừ hàng trả lại; mặt hàng thuộc nhiều nhóm xếp vào nhóm đang chọn, không chọn thì vào nhóm đầu tiên. Mã: `revenueByItem` trong `analysisReportsDb.ts`.

### Quyết định phạm vi
- `[XÁC NHẬN]` Không làm báo cáo Khế ước vay và Tài sản cố định (công ty không dùng trên MISA). Chi phí dở dang và Chi phí trả trước cũng **không dùng** (người dùng xác nhận 14/12/2026) nên không làm, kể cả số dư đầu kỳ.
- Các nút "Nhập khẩu từ Excel", "Cập nhật từ DL năm trước", "Kiểm tra công nợ HĐ, tồn kho VTHH", tra cứu ngân hàng, lấy tỷ giá, sắp xếp loại tiền: đã làm bản mô phỏng, ghi ở các mục danh mục tương ứng ở trên.

## Cập nhật 14/12/2026 (Công cụ dụng cụ: Ghi giảm, Kiểm kê, Ghi tăng hàng loạt)
`[TỪ ẢNH]` 12 ảnh MISA: Ghi giảm CCDC, Kiểm kê CCDC (hộp chọn ngày + 3 tab Kiểm kê / Thành viên tham gia / Kết quả xử lý), Ghi tăng CCDC hàng loạt (+ hộp "Chọn từ chứng từ xuất kho/ mua hàng", "Chọn từ chứng từ ghi giảm TSCĐ"). Menu trái của module có đủ: Ghi tăng, Ghi tăng CCDC hàng loạt, Phân bổ chi phí, Ghi giảm, Kiểm kê, Khai báo CCDC đầu kỳ; thêm hai trang danh sách "Ghi giảm" và "Kiểm kê" ở thanh tab của module.

- **Tab CCDC trong "Nhập số dư ban đầu"**: `[XÁC NHẬN]` không làm tab riêng ở đó; CCDC đầu kỳ chỉ nhập ở menu "Khai báo CCDC đầu kỳ" của module CCDC (tránh lặp hai nơi).
- **Ghi giảm** (`GGCC00052`...): Lý do (Nhượng bán, thanh lý / Phát hiện thiếu khi kiểm kê / Khác), Tham chiếu, Ngày chứng từ, lưới CCDC + đơn vị sử dụng + số lượng đang dùng + số lượng ghi giảm + giá trị còn lại. Một dòng = một CCDC ở một đơn vị. `[GIẢ ĐỊNH]` giá trị còn lại của phần giảm = giá trị còn lại của cả CCDC chia đều theo số lượng còn dùng, tính lúc cất (dòng sau tính trên phần còn lại sau dòng trước).
  - Số lượng còn dùng = số ghi tăng − số đã ghi giảm (`toolQuantityLeft`); Sổ theo dõi CCDC và báo cáo CCDC có số lượng giảm, số lượng còn lại thật; báo cáo "chi tiết giảm CCDC" có số liệu.
  - Giá trị ghi giảm chưa vào chứng từ phân bổ nào thì trừ khỏi "giá trị còn lại" ngay (`toolUnabsorbedDecrease`). Khi lập Phân bổ chi phí của tháng, phần này tự điền vào cột "Giá trị còn lại của CCDC giảm" và được tính vào chi phí/hạch toán của chứng từ đó. Mức phân bổ hàng kỳ của CCDC giảm theo tỷ lệ số lượng còn dùng.
  - Chứng từ ghi giảm đã được đưa vào chứng từ phân bổ thì không sửa, xóa được; CCDC đã có ghi giảm thì không xóa, và không sửa số lượng nhỏ hơn số đã giảm.
- **Kiểm kê** (`KKCC00001`...): chọn "Kiểm kê đến ngày" rồi lấy số trên sổ của từng CCDC ở từng đơn vị đến ngày đó; sửa Kiểm kê, Số lượng hỏng (tốt = kiểm kê − hỏng, chênh lệch = kiểm kê − trên sổ), Kiến nghị xử lý, Số lượng xử lý, Ghi chú; Thành viên tham gia; Kết luận, "Đã xử lý kiến nghị". Kiểm kê **không** tự đổi số lượng trên sổ. Nút "Ghi giảm" trên thanh công cụ (sau khi cất) lập chứng từ ghi giảm từ các dòng kiến nghị "Ghi giảm" (Lý do = Phát hiện thiếu khi kiểm kê, Tham chiếu = số phiếu); xóa phiếu kiểm kê đã sinh ghi giảm bị chặn. `[GIẢ ĐỊNH]` ảnh chỉ có giá trị "Không xử lý"; hai giá trị còn lại (Ghi giảm, Sửa chữa) tự đặt.
  - Chưa làm: nút "Ghi tăng" từ dòng kiểm kê thừa (ghi tăng thủ công ở menu Ghi tăng).
- **Ghi tăng hàng loạt**: nhập nhiều CCDC cùng lúc (mỗi dòng một chứng từ ghi tăng), lưới Mã, Tên, Loại, Nhóm, Lý do, ĐVT, Số lượng, Đơn giá, Thành tiền, Số kỳ PB, Số tiền PB hàng kỳ, TK chờ PB, Ngày ghi tăng, Số CT (các cột sau ĐVT bị cắt trong ảnh nên lấy từ form Ghi tăng một CCDC `[GIẢ ĐỊNH]`); bấm một dòng để khai Đơn vị sử dụng và Thiết lập phân bổ ở khung dưới. Nút "Sinh mã CCDC", "Sinh số CT ghi tăng" chỉ điền dòng còn trống (chưa gán phím Ctrl+M, Ctrl+S). "Lấy CCDC từ chứng từ xuất kho/ mua hàng" có ô "Cộng gộp các mặt hàng giống nhau" (cùng mã hàng + ĐVT: cộng số lượng, thành tiền, đơn giá bình quân). "Lấy từ chứng từ ghi giảm TSCĐ" luôn trống (không dùng TSCĐ). Cất cả lô hoặc không cất gì; lỗi báo rõ dòng thứ mấy.
- `[XÁC NHẬN]` 14/12/2026: **không làm** Điều chuyển, Điều chỉnh CCDC (menu MISA có nhưng công ty không dùng). Người dùng đánh giá FE bước 1 đã ổn.
- Mã: `features/ccdc/tools/` (`ToolDecreaseFormModal`, `ToolStocktakeFlow`, `BulkIncreaseModal`, `ToolDecreasesPage`, `ToolStocktakesPage`), `mocks/toolDecreasesDb.ts`, `mocks/toolStocktakesDb.ts`, `packages/shared/src/tools.ts`.
- **Khi làm BE (cần người dùng duyệt, SQL v9 chưa có bảng CCDC):** chứng từ ghi giảm (+ dòng), phiếu kiểm kê (+ dòng, thành viên); `decreasedValue` ở chứng từ phân bổ đã có sẵn trong mô hình.
