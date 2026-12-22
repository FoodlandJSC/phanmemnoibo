# Triển khai lên máy chủ

`[ĐỀ XUẤT]` Một máy chủ Linux chạy Docker (khoảng 2 CPU, 4 GB RAM, ổ 40 GB là dư cho khoảng 20 người dùng đồng thời). Bốn thành phần: PostgreSQL 16, backend, Caddy (web + HTTPS) và tiến trình sao lưu.

Đã dựng và chạy thử bằng Docker trên máy phát triển (15/12/2026): build, migrate (24 bước), tạo quản trị viên, đăng nhập, sao lưu theo năm, bản chốt năm và khôi phục đều chạy được. Chưa chạy trên máy chủ thật; lần cài đầu nên làm trên máy thử.

Chạy thử trên máy cá nhân: đặt `HTTP_PORT=8080`, `HTTPS_PORT=8443`, `SITE_ADDRESS=:80`, `COOKIE_SECURE=false` rồi mở http://localhost:8080. Docker Desktop tự bật cả các container khác trên máy (vd. `sfm_backend` chiếm cổng 3000 trên IPv6 nên `localhost:3000` của backend dev bị trả 404; dừng container đó khi cần chạy dev).

## Cài lần đầu

```bash
# Trên máy chủ, sau khi chép hoặc git clone mã nguồn
cd deploy
cp .env.example .env    # điền mật khẩu, khóa, địa chỉ truy cập
docker compose up -d --build
docker compose logs -f setup   # xem cập nhật CSDL và tạo quản trị viên
```

Mở địa chỉ đã đặt, đăng nhập bằng `SEED_ADMIN_EMAIL` rồi **đổi mật khẩu ngay**. Hệ thống bắt đầu trống, không có dữ liệu thử.

## Chọn cách truy cập (trong `.env`)

| Trường hợp | Cấu hình | Ghi chú |
| --- | --- | --- |
| Có tên miền | `SITE_ADDRESS=noibo.example.vn` | Chứng chỉ HTTPS tự cấp; tên miền phải trỏ về máy chủ, mở cổng 80 và 443. |
| Trong công ty, HTTPS | `SITE_ADDRESS=https://<IP máy chủ>`, `CADDY_TLS=tls internal` | Trình duyệt cảnh báo cho tới khi cài chứng chỉ gốc của Caddy lên từng máy. |
| Trong công ty, HTTP | `SITE_ADDRESS=:80`, `COOKIE_SECURE=false` | Mật khẩu đi trên mạng không mã hóa. |

Ở production, cookie đăng nhập chỉ gửi qua HTTPS: chạy HTTP mà không đặt `COOKIE_SECURE=false` thì đăng nhập xong vẫn bị đẩy về màn đăng nhập.

## Cập nhật phiên bản mới

```bash
docker compose run --rm backup now   # sao lưu trước
git pull
docker compose up -d --build         # tự chạy migration còn thiếu
```

## Sao lưu

- Tự chạy lúc container khởi động và mỗi ngày lúc `BACKUP_AT` (mặc định 01:00), vào `BACKUP_DIR` (mặc định `deploy/backups/`), chia theo năm:

  ```
  backups/2026/foodland-20261215-010000.dump   hằng ngày, xóa sau BACKUP_KEEP_DAYS ngày (mặc định 30)
  backups/2026/chot-nam-2026.dump              bản chốt năm 2026, giữ mãi
  ```

  Mỗi file là bản sao CSDL **đầy đủ**, khôi phục riêng được. Bản chốt năm tự lập một lần, ở lần sao lưu đầu tiên sau khi quản trị viên khóa sổ hết 31/12 (Hệ thống → Khóa sổ). Thư mục của một năm chép đi lưu trữ riêng được.
- Sao lưu ngay: `docker compose run --rm backup now`. **Cuối năm: khóa sổ 31/12 rồi chạy lệnh này** để có bản chốt năm ngay, không chờ đêm.
- Xem lỗi: `docker compose logs backup`
- **Bản sao lưu nằm cùng ổ đĩa với CSDL thì hỏng ổ là mất cả hai.** Cần chép thư mục sao lưu sang nơi khác (NAS, ổ ngoài, lưu trữ đám mây). Chưa làm sẵn vì chưa biết công ty dùng gì.

## Khôi phục

```bash
ls -R backups/
./restore.sh 2026/foodland-20261215-010000.dump   # bản hằng ngày
./restore.sh 2026/chot-nam-2026.dump              # bản chốt năm
```

Lệnh hỏi xác nhận, sao lưu dữ liệu hiện tại rồi mới ghi đè. Nên thử khôi phục trên máy thử vài tháng một lần.

## Cho người khác dùng qua link Cloudflare (không cần máy chủ riêng)

Dùng khi chạy Docker ngay trên một máy (máy này) và muốn người ngoài mạng nội bộ vào bằng link cố định `https://foodland-noibo.pages.dev`.

```bash
cd deploy && docker compose up -d      # bộ Docker phải chạy trước
./cloudflare-pages.sh                  # mở tunnel, dựng FE, đưa lên Cloudflare Pages
./cloudflare-pages.sh stop             # tắt tunnel khi không cần
```

Cách hoạt động: Cloudflare Pages chứa giao diện; một Pages Function (`frontend/apps/web/functions/api/[[path]].js`, sinh tự động từ `pages-api-proxy.js`, đã gitignore) chuyển `/api/*` về máy này qua tunnel `cloudflared` (địa chỉ `*.trycloudflare.com`). Cần `cloudflared` (`brew install cloudflared`) và đã `wrangler login`.

Lưu ý:
- Máy, Docker và tunnel phải bật suốt thời gian người khác dùng.
- Địa chỉ tunnel nhanh **đổi mỗi khi tunnel khởi động lại** (tắt máy, khởi động lại): chạy lại `./cloudflare-pages.sh` (khoảng 1 phút) là link `pages.dev` dùng được tiếp. Muốn địa chỉ tunnel cố định cần tunnel có tên và một tên miền trong tài khoản Cloudflare.
- Ai có link đều thấy trang đăng nhập. Nên bật Cloudflare Access (Zero Trust) cho `foodland-noibo.pages.dev` để chỉ email được phép mới vào.
- Mỗi lần chạy script ghi đè bản đang có ở link; có thể quay lại bản cũ trong Cloudflare → Pages → Deployments.
- `.env` đặt `COOKIE_SECURE=true` (cookie đăng nhập chỉ gửi qua https). Hệ quả: vào bằng `http://IP:8080` trong LAN không đăng nhập được; dùng link pages.dev hoặc `http://localhost:8080` (trình duyệt coi localhost là an toàn). Muốn dùng http trong LAN thì đặt `false`.
- Header bảo mật (CSP, chống nhúng khung, nosniff...) có ở `frontend/apps/web/public/_headers` (cho Pages) và `deploy/Caddyfile` (cho Docker); sửa một nơi nhớ sửa nơi kia.

## Dừng, xem log

```bash
docker compose ps
docker compose logs -f api web
docker compose down        # dừng; dữ liệu còn nguyên
```

Không chạy `docker compose down -v`: lệnh đó xóa luôn CSDL.
