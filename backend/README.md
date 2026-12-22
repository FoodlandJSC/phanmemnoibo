# Backend — hệ thống nội bộ FoodlandJSC

NestJS 12 (Fastify 5) + Kysely + PostgreSQL. API dưới tiền tố `/api`, xác thực bằng JWT trong cookie httpOnly `foodland_session`.

## Chạy

```bash
cp .env.example .env        # DATABASE_URL, JWT_SECRET...
pnpm install
pnpm db:migrate             # chạy db/migrations/*.sql theo thứ tự
pnpm db:seed                # danh mục mặc định + admin@example.com / Foodland@123
pnpm dev                    # http://localhost:3000/api
pnpm db:seed:demo           # dữ liệu thử (hư cấu) để dùng thử; cần backend đang chạy
pnpm db:fill-province       # (trên máy chủ Docker: docker compose run --rm --no-deps setup node dist/db/fill-province.js) điền Tỉnh/TP và Vùng miền cho khách từ địa chỉ (--dry: chạy thử); chạy một lần với CSDL cũ
pnpm test                   # cần DB `foodland_test` (xem test/helpers.ts)
pnpm typecheck
```

Chạy cả FE lẫn BE: `./dev.sh` ở thư mục gốc.

`db:seed:demo` (`scripts/seed-demo.mjs`) gọi qua API thật nên lô hàng, giá vốn, sổ cái và công nợ được tính như khi nhập tay. Script chỉ chạy khi CSDL chưa có khách hàng, nhà cung cấp hay nhân viên. Đổi địa chỉ và tài khoản bằng `BACKEND_URL`, `SEED_EMAIL`, `SEED_PASSWORD`. Ngày chứng từ tính lùi từ ngày chạy.

## Quyết định kỹ thuật

- **Schema = các file migration** trong `db/migrations/NNNN_*.sql`. `0001_init.sql` là bản sao SQL v10; các file sau là phần bổ sung (xem bên dưới). Sau khi đổi schema chạy `pnpm db:types` để sinh lại `src/db/schema.ts` (kèm `scripts/patch-schema.mjs`: NUMERIC → number, DATE → chuỗi `YYYY-MM-DD`).
- **Phân quyền**: `AuthGuard` toàn cục; `@Permission(<chức năng>, level?)` (mặc định GET = xem, còn lại = toàn quyền). Danh mục dùng chung (`/catalog/*`) ai đăng nhập cũng đọc được, quyền ghi kiểm trong service. Mỗi thao tác ghi tạo dòng nhật ký (`AuditService.record`) cùng transaction.
- **Danh mục**: `id` = mã (tài khoản kế toán: `id` = số tài khoản). Cột BIGINT trả về dạng chuỗi. "Đã sử dụng" được phát hiện qua `information_schema` và khóa ngoại (`common/references.ts`), không cần khai báo tay từng bảng.
- **Dữ liệu cá nhân nhân sự** bị che nếu vai trò không có `viewPersonal`.
- **Chứng từ**: server tính lại tiền từng dòng/tổng bằng hàm dùng chung `computeLine/computeTotals/computeQuotationLine` (gói `@foodland/shared`), không tin số do FE gửi.

## Đã có (module trong `src/modules`)

- **Hệ thống**: auth, users, roles, audit, account (trang Tài khoản của tôi), settings.
- **Danh mục**: catalog, objects (khách hàng, NCC, nhân viên), masterdata (tài khoản kế toán, kho, hàng hóa, tài khoản ngân hàng, loại tiền và tỷ giá), account-lists.
- **Nghiệp vụ**: purchasing (đơn mua, chứng từ mua, trả lại), sales (báo giá, đơn đặt hàng, chứng từ bán, hàng chờ, trả lại), inventory (tồn theo lô, nhập/xuất/chuyển kho, kiểm kê), ledger (quỹ, ngân hàng, công nợ, đối trừ, bù trừ), opening (số dư ban đầu), tools (CCDC), delivery (giao nhận).
- **Báo cáo**: reports — `POST /reports/run {id, params}` (132 báo cáo), `GET /reports/options`, `POST /sales-stats/:method`, `POST /dashboard`.

Báo cáo nạp toàn bộ dữ liệu vào bộ nhớ ở mỗi yêu cầu rồi mới tính (công thức trong `src/modules/reports/engine`) `[GIẢ ĐỊNH]`: đủ nhanh với dữ liệu nhỏ, cần đo lại khi có vài năm chứng từ.

## Ảnh vật tư và giá theo khách (16/12/2026)
- `GET /api/items` không kèm ảnh, chỉ có `hasImage`; ảnh lấy ở `GET /api/items/:id/image`. Khi lưu vật tư, không gửi `image` = giữ ảnh cũ, gửi `''` = xóa ảnh. Lý do: hàng nghìn ảnh làm danh sách (dùng ở mọi form bán, mua, kho) rất nặng.
- Giá điền sẵn theo khách chỉ lấy giá của **đơn vị chính**, để giá thùng không bị điền vào dòng tính theo gói.

## Giá vốn và thuế GTGT

Giá lô và giá vốn trên chứng từ **gồm thuế** (phân tích lãi lỗ, định giá bán); sổ cái ghi giá vốn **chưa thuế** vì thuế đầu vào đã ở TK 1331 (chốt 15/12/2026). Khi thêm chỗ ghi sổ mới có giá vốn, trừ phần thuế bằng `issueVat` trong `src/modules/inventory/stock.ts`.

Trả lại hàng mua: TK kho giảm theo giá lúc mua (chưa thuế), không theo giá trả; phần chênh và phí mua của hàng trả vào giá vốn (`returnedCosts` trong `src/modules/purchasing/purchase-returns.service.ts`). Phiếu trả đã ghi từ trước chỉ được ghi lại sổ khi sửa và cất.

## Cột, bảng, migration bổ sung so với SQL v10 (cần người dùng xác nhận)

| Migration | Nội dung |
|---|---|
| 0002 | thông tin mở rộng của đối tượng (`account_object`) |
| 0003 | quyền mặc định của từng vai trò (dữ liệu) |
| 0004 | `account.description`, `account.profile` + hệ thống tài khoản TT200 (~140 dòng) |
| 0005 | `item.profile`, `item.image_data` |
| 0006 | đơn mua: `credit_days`, `delivery_place`, `other_terms`, `cukcuk_no`; dòng: `spec_code` |
| 0007 | báo giá: `reference_note`; dòng: `is_promotion` |
| 0008 | `app_setting` các khóa `list:default-accounts`, `list:closing-accounts`, `list:auto-postings` (dữ liệu) |
| 0009 | hồ sơ tài khoản quỹ/ngân hàng |
| 0010 | 16 loại tiền mặc định + tỷ giá (dữ liệu; USD, VND đang theo dõi) |
| 0011 | chứng từ mua: số/ngày phiếu nhập, người giao, phí vận chuyển, `extra` |
| 0012 | chứng từ bán: `voucher_no`, `cash_no`, `extra` |
| 0013–0016 | cột `extra` cho phiếu nhập/xuất kho, đơn đặt hàng, trả lại, thu/chi |
| 0017 | bảng `debt_offset`, `debt_offset_line`, `debt_netting`, `debt_netting_line` |
| 0018 | bảng `collection_drive` |
| 0019 | `app_user.profile`, bảng `user_session` |
| 0020 | bảng `delivery_record` |
| 0021 | `stock_receipt_line.vat_amount`: thuế nằm trong giá trị nhập kho; bù dữ liệu và sửa bút toán giá vốn đã ghi |
| 0022 | view `v_stock_layer`: giá trị còn lại của lô = giá nhập − giá đã xuất |
| 0023 | tài khoản TT200 mà danh sách ngầm định trỏ tới: 1211, 353, 3533, 356, 3562, 466 |
| 0024 | Khóa sổ: hàm `period_lock_date`, trigger chặn thêm/sửa/xóa chứng từ có ngày hạch toán ≤ `app_setting.lock_date`; thêm `app_setting.opening_date`. Không thêm bảng, cột |
| 0025 | `purchase_order_line.received_before`, `sales_order_line.delivered_before`, `sales_order.invoiced_before`: số đã nhận, đã giao, giá trị đã xuất hóa đơn mang từ MISA (không có chứng từ), được cộng với số tính từ chứng từ; thêm loại giá `PURCHASE_LAST` vào `item_price` (đơn giá mua gần nhất từ MISA, dùng khi chưa có chứng từ mua) |
| 0026 | vai trò Truyền thông, Thị trường (xem migration) |
| 0027 | `delivery_record.picked_at`, `picked_by`: bước "Kho đã lấy hàng" giữa Chờ xuất kho và Chờ giao |
| 0028 | bảng `geocode_cache` (tọa độ đã tra từ địa chỉ giao) và `driver_location` (vị trí mới nhất của người giao) cho bản đồ giao hàng |
| 0029 | `driver_location.vehicle` (`motorbike`/`car`): phương tiện người giao chọn, bản đồ vẽ biểu tượng xe tương ứng |
| 0030 | `delivery_record.vehicle` (`motorbike`/`car`): phương tiện chọn ở form "Bắt đầu giao", bản đồ vẽ biểu tượng xe theo đó |
| 0031 | vai trò `DELIVERY` (Vận chuyển) với quyền riêng `driver`: chỉ dùng Giao nhận → Người giao, xem và bấm giao xong đơn gán cho mình |
| 0032 | xác thực 2 yếu tố bằng mã gửi về email: `app_user.two_factor_enabled_at`, bảng `login_challenge` (mã chờ nhập, chỉ lưu băm, hết hạn 10 phút), bảng `trusted_device` (nhớ máy 30 ngày, chỉ lưu băm cookie) |

## Nhập từ Excel

`POST /api/import/{customers|vendors|items|opening-stock}`: FE đọc file và ghép cột, backend kiểm tra và ghi. Cả file trong một giao dịch, mỗi dòng một savepoint; `dryRun` chạy y hệt rồi hủy. Cần Toàn quyền ở chức năng tương ứng. Giới hạn 20.000 dòng, thân yêu cầu 20 MB. Không thêm bảng hay cột.

Tồn đầu kỳ: `value` của `/opening/stock-lines` là giá **chưa thuế**, `vatAmount` là thuế; lô lưu tổng hai số (`amount`) và thuế (`vat_amount`). `valuesIncludeVat` cho biết giá trị trong file nhập đã gồm thuế hay chưa.

## Tổ bán chỉ xem chứng từ của mình (16/12/2026) `[XÁC NHẬN]`

Vai trò `SALES` chỉ xem, sửa, xóa **báo giá, đơn đặt hàng, chứng từ bán, hàng bán trả lại do chính mình lập** (`created_by`), lọc ở Backend (`src/common/ownership.ts`). Cùng quy tắc ở: chọn đơn/báo giá để lập chứng từ, chờ hàng về, giao nhận, chọn chứng từ tham chiếu, nhập xuất kho (phiếu sinh từ bán hàng), lịch sử giá ở Tồn kho, báo cáo. Vai trò khác xem tất cả.

- Chứng từ nhập từ MISA do tài khoản quản trị tạo nên tổ bán không thấy.
- Chưa lọc: màn Công nợ (tổng nợ và hóa đơn của khách gồm cả của người khác) và sổ kho (dòng nhập xuất).
- Vai trò tự tạo thêm (không phải `SALES`) không bị giới hạn này.

## Người lập và lịch sử đơn đặt hàng (17/12/2026)
- Danh sách và chi tiết của đơn đặt hàng, chứng từ bán, báo giá, hàng bán trả lại, chứng từ mua, đơn mua, hàng mua trả lại và phiếu thu/chi có thêm `createdByName`, `createdAt` (`src/common/creator.ts`, gắn bằng `@WithCreator`; một truy vấn cho cả danh sách). Danh sách thu chi gộp nhiều nguồn nên tra theo `source`. Chứng từ nhập từ MISA hiện tên tài khoản đã nhập (quản trị), không phải người lập ở MISA.
- `GET /sales-orders/:id/history`: các lần lập, sửa đơn từ nhật ký truy cập. Từ 17/12/2026, lập đơn ghi các dòng hàng; sửa đơn ghi từng dòng đổi gì (số lượng, đơn giá, chiết khấu, thuế, kho, thêm, bỏ). Các lần sửa trước đó chỉ có dòng "Đã sửa các dòng hàng". Người bán chỉ xem lịch sử đơn của mình. Không thêm bảng, cột hay migration.

## Báo cáo tính ở luồng phụ

`/api/reports/*`, `/api/sales-stats/*`, `/api/dashboard` chạy trong worker thread (`reports.worker.ts`) để người mở báo cáo không làm người khác chờ. `REPORT_WORKERS` (mặc định 2) là số báo cáo tính cùng lúc; mỗi luồng nạp dữ liệu riêng nên tốn thêm bộ nhớ, đặt 0 để tính trong luồng chính. Bản `pnpm dev` đang chạy từ trước cần tắt bật lại mới dựng được file luồng phụ.

## Giám sát và robot kiểm thử

Là công cụ riêng ở thư mục `monitor/` (xem `monitor/README.md`), không phải chức năng của phần mềm. Backend chỉ có bộ đo `src/modules/monitor`: bật khi đặt `MONITOR_TOKEN` (từ 24 ký tự), đo thời gian request và truy vấn, trả qua `/api/monitor/*` với header `x-monitor-token`. Không đặt thì không gắn hook, không đo, đường dẫn trả 404. Chỉ lưu mẫu đường dẫn, tên người dùng, IP, thời gian, mã lỗi; không lưu nội dung gửi lên. Không có bảng mới.

## Triển khai

Xem [`deploy/README.md`](../deploy/README.md): Docker, HTTPS, sao lưu và khôi phục. Ở production dùng `node dist/db/migrate.js` và `node dist/db/seed.js` (được build sẵn, không cần `tsx`). `COOKIE_SECURE=false` chỉ dùng khi chạy HTTP trong mạng nội bộ.

## Chưa làm / còn mở

- Chưa kết nối ngân hàng điện tử (số dư, sao kê) và nguồn tỷ giá ngân hàng: giao diện báo chưa kết nối, không sinh số giả.
- Chưa có khóa quyền riêng cho báo cáo: quyền xem báo cáo suy ra từ quyền các phân hệ liên quan.
