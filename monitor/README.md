# Foodland Monitor — công cụ kiểm thử và giám sát

Web **riêng**, không nằm trong phần mềm chính (không chung giao diện, menu, tài khoản). Dùng để thử và theo dõi phần mềm: đang chạy gì, lỗi ở đâu, chậm ở đâu, số liệu đã khớp chưa.

## Chạy

```bash
cd monitor
pnpm install
pnpm configure     # một lần: sinh MONITOR_TOKEN, ghi monitor/.env và thêm vào backend/.env
# khởi động lại backend (hoặc chạy ./dev.sh ở thư mục gốc), rồi:
pnpm start         # http://localhost:5300
```

Chỉ mở được trên máy đang chạy (nghe ở 127.0.0.1), vì trang không có đăng nhập. Ai mở được trang này thì bắt đầu, dừng được ca của nhân viên ảo.

## Bật cả bộ chạy thử (phần mềm + trang giám sát)

```bash
sh monitor/chay-thu.sh                     # phần mềm http://localhost:5201 (CSDL foodland_misa26), giám sát http://localhost:5301
sh monitor/chay-thu.sh --staff             # thêm: hai nhân viên ảo vào ca 8 giờ ngay
sh monitor/chay-thu.sh --staff --hours 4
```

Đổi CSDL hoặc cổng bằng biến `CSDL`, `API`, `WEB`, `GIAMSAT`. Ctrl+C để tắt. Cổng nào đang có chương trình chạy thì dùng luôn chương trình đó.

## Nhân viên ảo

Hai "người" làm việc qua đúng API mà giao diện gọi, mỗi người một tài khoản, một phiên, một tên máy:

| | Tài khoản | Vai trò | Tên máy | Việc làm |
|---|---|---|---|---|
| Bán hàng | `banhang.ao@foodland.local` | `SALES` | `PC-BANHANG-AO` | Báo giá, đơn đặt hàng, xuất bán theo lô, sửa đơn, nhận trả lại, tra cứu, báo cáo. Khách, mặt hàng, giá lấy từ lịch sử bán thật. |
| Mua hàng | `muahang.ao@foodland.local` | `PURCHASING` | `PC-MUAHANG-AO` | Xem đơn khách còn thiếu hàng, lập đơn mua theo nhà cung cấp lần trước, nhận hàng nhập kho theo lô. |

- Bắt đầu, dừng ca ở tab **Người dùng & thiết bị** (chọn số giờ và nhịp), hoặc `pnpm staff` (bật giám sát và vào ca luôn).
- Nhịp "như người thật": vài phút một việc, có lúc rời bàn, nghỉ trưa 12:00–13:00. Nhịp ×5, ×20 để thử nhanh.
- Sau mỗi chứng từ tự kiểm: tổng tiền, tồn theo lô giảm đúng, có giá vốn, số đã giao/đã nhận, có trong danh sách; tổ bán không mở được chứng từ người khác; 30 phút một lần đối soát số liệu (chỉ báo phép mới lệch). Lỗi, số sai, chậm, trùng số ghi ở bảng "Vấn đề phát hiện trong ca" (lưu `monitor/data/staff-shift.json`).
- Lần đầu chưa có hai tài khoản thì công cụ dùng tài khoản quản trị tạo (`STAFF_ADMIN_EMAIL`, `STAFF_ADMIN_PASSWORD`; mật khẩu nhân viên ảo `STAFF_PASSWORD`, mặc định như tài khoản dev). Đặt trong `monitor/.env`. Mỗi nhân viên bán lập 50 chứng từ bán một ngày (thực tế công ty khoảng 35 một người, nên đây là mức vượt; đơn đặt hàng, báo giá, trả lại làm thêm theo quy trình), đổi bằng `STAFF_DOCS_PER_DAY`. Để thử tải vượt mức thực tế (công ty có khoảng 4 nhân viên bán, ~140 chứng từ/ngày), công cụ thêm `STAFF_EXTRA_SALES` (mặc định 5) nhân viên bán nữa, mỗi người `STAFF_EXTRA_DOCS_PER_DAY` (mặc định 50) chứng từ bán/ngày, tài khoản `banhang.ao2…@foodland.local`, máy `PC-BANHANG-AO-2…`; đặt `STAFF_EXTRA_SALES=0` để chỉ chạy một người bán.
- Máy phải bật suốt ca (trên macOS công cụ tự giữ máy không ngủ khi đang trong ca; gập nắp thì vẫn ngủ).

**Nhân viên ảo ghi dữ liệu thật vào CSDL đang thử** (đơn, chứng từ, tồn kho, công nợ, số chứng từ nhảy). Không chạy trên CSDL đang dùng cho công việc. Sao lưu trước; muốn quay lại thì khôi phục bản sao lưu.

## Các tab

Tổng quan, Người dùng & thiết bị (mỗi tài khoản trên mỗi máy một ô: đang làm gì, số yêu cầu, lỗi, chậm), Yêu cầu (300 request gần nhất), Hiệu năng (theo chức năng, truy vấn chậm), Cơ sở dữ liệu, Đối soát số liệu (doanh thu, thuế GTGT, bút toán, tồn âm, phân bổ lô, số dư đầu kỳ...), Robot kiểm thử.

## Robot

Chạy ở cửa sổ terminal thứ hai, trong `monitor/`, khi `pnpm start` đang chạy:

| Lệnh | Việc làm |
|---|---|
| `pnpm robot smoke` | Đọc mọi danh sách, mọi báo cáo, đối soát. Không ghi dữ liệu. |
| `pnpm robot flow --allow-write` | Mua, bán, trả hàng, thu, chi; kiểm tồn kho và công nợ; xóa phiếu. |
| `pnpm robot load --users 20 --seconds 60 [--allow-write]` | Nhiều người dùng đồng thời. Có ghi thì mỗi người lập rồi xóa phiếu chi. |
| `pnpm robot all --allow-write` | Cả ba. |

Tùy chọn: `--url` (mặc định `TARGET_URL`), `--email`, `--password` (mặc định tài khoản dev `admin@example.com`), `--max-ms`, `--think`, `--no-report`.

**Cẩn thận với `--allow-write`:** ghi vào CSDL của backend đang thử. Phiếu được xóa, nhưng để lại danh mục `ROBOT-NCC`, `ROBOT-KH`, `ROBOT-HH`, dòng nhật ký, và số chứng từ nhảy. Chỉ chạy trên CSDL thử.

## Cách hoạt động

- **Số đo** (request, thời gian, truy vấn chậm, bộ nhớ) do backend gom, vì chỉ bên trong backend mới đo được. Cổng `/api/monitor/*` chỉ bật khi backend có `MONITOR_TOKEN`; không đặt thì trả 404 và không đo gì. Số đo nằm trong bộ nhớ, khởi động lại backend thì mất.
- **Tình trạng CSDL và đối soát** do công cụ đọc thẳng CSDL (`DATABASE_URL`, chỉ đọc). Phải trỏ đúng CSDL của backend trong `TARGET_URL`.
- **Kết quả robot** lưu ở `monitor/data/` (50 lần gần nhất).

## Theo dõi máy chủ khác

Đặt `TARGET_URL`, `DATABASE_URL`, `MONITOR_TOKEN` trong `monitor/.env`, và đặt cùng `MONITOR_TOKEN` cho backend đó. Bản Docker trong `deploy/` hiện **chưa** truyền `MONITOR_TOKEN` và không mở cổng CSDL, nên công cụ chưa dùng được với nó.
