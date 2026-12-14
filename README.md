# phanmemnoibo — Hệ thống nội bộ Foodland

Phần mềm quản lý nội bộ cho Foodland JSC (mua hàng, bán hàng, kho, quỹ, ngân hàng, báo cáo), thay cho MISA.

Giai đoạn hiện tại: phân tích yêu cầu xong phần lớn, chuẩn bị dựng Frontend (React + TypeScript, Ant Design, AG Grid, monorepo pnpm).

Tài liệu nằm trong thư mục [`docs/`](docs/). Bắt đầu từ [`docs/ROADMAP.md`](docs/ROADMAP.md). Hướng dẫn cho Claude Code: [`CLAUDE.md`](CLAUDE.md).

## Chạy để phát triển

```bash
./dev.sh          # backend (:3000) + frontend (:5173, gọi backend thật); Ctrl+C để tắt cả hai
./dev.sh --mock   # chỉ frontend với dữ liệu giả, không cần database
```

Lần đầu script tự cài thư viện, tạo `backend/.env`, bật PostgreSQL bằng Docker (nếu Docker đang chạy; nếu không thì dùng `DATABASE_URL` trong `backend/.env`), chạy migration và tạo tài khoản `admin@example.com` / `Foodland@123`.
