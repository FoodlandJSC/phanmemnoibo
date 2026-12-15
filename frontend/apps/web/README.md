# apps/web — Frontend Hệ thống nội bộ Foodland

React 18 + TypeScript + Vite, Ant Design 5, AG Grid Community, TanStack Query, react-router. Dữ liệu lấy từ backend (`../../backend`) qua lớp `api/` của từng chức năng.

## Chạy

Từ thư mục gốc của mã FE (`frontend/`):

```bash
pnpm install
pnpm dev          # http://localhost:5173, cần backend ở cổng 3000 (hoặc chạy ./dev.sh ở thư mục gốc)
pnpm typecheck
pnpm lint
pnpm build
```

Đăng nhập bằng tài khoản do backend tạo (xem `backend/README.md`).

## Cấu trúc

```
src/
  app/            khung ứng dụng: router, providers, theme, nav (menu lấy từ tài liệu phân tích), layout
  features/       mã theo lĩnh vực/chức năng: features/<lĩnh vực>/<chức năng>/{pages,components,api,hooks,config}
  shared/
    ui/           lớp DUY NHẤT được import 'antd' (bọc Toolbar, PeriodFilterBar...)
    grid/         DataGrid bọc AG Grid
    lib/, hooks/  tiện ích dùng chung
  styles/         global.css (biến màu, bố cục, ghi đè AG Grid)
```

## Giới hạn cần biết

- Công thức tính tiền và làm tròn là `[GIẢ ĐỊNH]` (xem `computeLine` trong `packages/shared`).
- "Xuất excel" xuất CSV (AG Grid Community không xuất .xlsx).
- Lưới chạy phía trình duyệt; danh sách lớn (11 nghìn hàng hóa, 14 nghìn khách hàng) sẽ cần phân trang phía máy chủ.
- Chưa kết nối ngân hàng điện tử và nguồn tỷ giá ngân hàng.
