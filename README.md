# phanmemnoibo — Hệ thống nội bộ Foodland

Phần mềm quản lý nội bộ cho Foodland JSC (mua hàng, bán hàng, kho, quỹ, ngân hàng, báo cáo), thay cho MISA.

Đã có Backend (`backend/`, NestJS + PostgreSQL) và Frontend (`frontend/`, React + TypeScript, Ant Design, AG Grid) nối vào API thật; đang ở bước chạy thử.

Tài liệu nằm trong thư mục [`docs/`](docs/). Bắt đầu từ [`docs/HANDOVER.md`](docs/HANDOVER.md). Hướng dẫn cho Claude Code: [`CLAUDE.md`](CLAUDE.md). Đưa lên máy chủ: [`deploy/README.md`](deploy/README.md).

## Chạy để phát triển

```bash
./dev.sh          # backend (:3000) + frontend (:5173, gọi backend thật); Ctrl+C để tắt cả hai
```

Lần đầu script tự cài thư viện, tạo `backend/.env`, bật PostgreSQL bằng Docker (nếu Docker đang chạy; nếu không thì dùng `DATABASE_URL` trong `backend/.env`), chạy migration và tạo tài khoản `admin@example.com` / `Foodland@123`.

Dữ liệu thử: chạy `pnpm db:seed:demo` trong `backend/` khi backend đang chạy. Chi tiết backend: [`backend/README.md`](backend/README.md).
