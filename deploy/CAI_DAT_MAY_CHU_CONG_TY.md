# Cài phần mềm lên máy chủ công ty (chỉ dùng trong mạng nội bộ)

Dành cho người cài: một máy trong công ty luôn bật làm máy chủ (không phải bộ server chuyên dụng), nhân viên chỉ dùng tại văn phòng. Không dùng Cloudflare, không có đường nào từ internet vào.

`[GIẢ ĐỊNH]` Máy chủ chạy Windows (vì chạy MISA SME). Chưa biết cấu hình máy; mục 1 liệt kê mức tối thiểu.

## 1. Chọn máy
- Tốt nhất dùng **một máy riêng** cho phần mềm này. MISA vẫn chạy song song, độc lập; dồn chung một máy thì hai bên tranh RAM và ổ đĩa, MISA có thể chậm.
- Nếu dùng chung máy MISA: tối thiểu 8 GB RAM còn trống (Docker chiếm khoảng 2-3 GB), ổ SSD còn trống 40 GB trở lên, Windows 10/11 Pro hoặc Windows Server (Docker Desktop cần WSL2).
- Máy phải **bật 24/7 trong giờ làm** và tự khởi động lại sau mất điện (BIOS: "Restore on AC power loss").

## 2. Mạng
1. Đặt **IP tĩnh** cho máy chủ (trong router: gán IP theo địa chỉ MAC, ví dụ `192.168.1.50`). Mọi máy nhân viên sẽ vào bằng địa chỉ này.
2. **Không mở cổng** ra internet trên router (không port forwarding). Đó là điều giữ cho phần mềm chỉ chạy trong công ty.
3. Tường lửa Windows: cho phép cổng vào (mặc định 80) chỉ từ mạng nội bộ (Private network).
4. Kiểm tra cổng 80 chưa bị chiếm (IIS, Skype...). Bị chiếm thì đặt `HTTP_PORT=8080` và vào bằng `http://IP:8080`.

## 3. Cài đặt
1. Cài **Docker Desktop** (bật WSL2). Trong Settings → General bật *Start Docker Desktop when you sign in*; để Windows tự đăng nhập tài khoản chạy máy chủ sau khi khởi động.
2. Chép thư mục mã nguồn (hoặc `git clone`) vào máy, ví dụ `C:\foodland`.
3. Mở PowerShell trong `C:\foodland\deploy`:
   ```
   copy .env.example .env
   ```
   Sửa `.env`:
   - `POSTGRES_PASSWORD`: chuỗi chữ và số ngẫu nhiên (24 ký tự trở lên).
   - `JWT_SECRET`: chuỗi ngẫu nhiên từ 32 ký tự.
   - `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`: tài khoản quản trị đầu tiên.
   - Truy cập qua HTTP trong LAN: `SITE_ADDRESS=:80` và `COOKIE_SECURE=false`.
   - `BACKUP_DIR`: thư mục sao lưu, **nên là ổ đĩa khác** (ổ ngoài hoặc chia sẻ mạng), ví dụ `D:/foodland-backups`.
4. Chạy:
   ```
   docker compose up -d --build
   docker compose logs -f setup
   ```
5. Từ một máy nhân viên mở `http://192.168.1.50`, đăng nhập quản trị viên và **đổi mật khẩu ngay**.

HTTP trong LAN thì mật khẩu đi không mã hóa trên mạng công ty. Muốn mã hóa: `SITE_ADDRESS=https://192.168.1.50`, `CADDY_TLS=tls internal`, `COOKIE_SECURE=true`, rồi cài chứng chỉ gốc của Caddy lên từng máy nhân viên (nếu không trình duyệt báo cảnh báo).

## 4. Đưa dữ liệu vào
- Phần mềm mới cài **trống**. Dữ liệu MISA đã nạp nằm ở CSDL dev trên máy phát triển, chuyển sang máy chủ bằng bản sao lưu:
  1. Trên máy dev: `pg_dump -Fc -h localhost -p 5544 -U pg foodland_misa26 -f foodland.dump`
  2. Chép `foodland.dump` vào `BACKUP_DIR\2026\` trên máy chủ (qua ổ USB hoặc mạng nội bộ; **không đưa lên mạng ngoài**).
  3. Trên máy chủ (cần Git Bash hoặc WSL để chạy `.sh`): `./restore.sh 2026/foodland.dump`
- Dữ liệu này gồm cả chứng từ do nhân viên ảo (công cụ test) tạo ra ở dev. Muốn bỏ thì phải làm sạch trước khi chuyển; hỏi người phát triển.
- Tài khoản đăng nhập nằm trong CSDL nên sau khi khôi phục sẽ là tài khoản của dữ liệu đã chép, không phải `SEED_ADMIN_EMAIL`.

## 5. Vận hành
- Cập nhật phiên bản mới: `docker compose run --rm backup now`, rồi `git pull`, rồi `docker compose up -d --build`.
- Sao lưu tự chạy lúc 01:00 vào `BACKUP_DIR`; thử khôi phục trên máy khác vài tháng một lần. Xem thêm [README.md](README.md).
- Cuối năm: khóa sổ 31/12 rồi `docker compose run --rm backup now` để có bản chốt năm.

## 6. Tắt đường ra internet (làm sau khi máy chủ công ty chạy ổn)
- Máy phát triển: `./cloudflare-pages.sh stop` để tắt tunnel.
- Cloudflare → Workers & Pages → `foodland-noibo` → xóa project (hoặc bật Cloudflare Access) để link `foodland-noibo.pages.dev` không còn dùng được.
