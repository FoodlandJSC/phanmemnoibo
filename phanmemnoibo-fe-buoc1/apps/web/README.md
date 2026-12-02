# apps/web — Frontend Hệ thống nội bộ Foodland

React 18 + TypeScript + Vite, Ant Design 5, AG Grid Community, TanStack Query, react-router. Dữ liệu giả sau lớp API giả (chưa có backend).

## Chạy

Từ thư mục gốc của mã FE (`phanmemnoibo-fe-buoc1/`):

```bash
pnpm install
pnpm dev          # http://localhost:5173
pnpm typecheck
pnpm lint
pnpm build
```

Mở `/mua-hang/don-mua-hang` (đây là trang mặc định).

## Cấu trúc

```
src/
  app/            khung ứng dụng: router, providers, theme, nav (menu lấy từ tài liệu phân tích), layout
  features/       mã theo lĩnh vực/chức năng: features/<lĩnh vực>/<chức năng>/{pages,components,api,hooks,config}
  shared/
    ui/           lớp DUY NHẤT được import 'antd' (bọc Toolbar, PeriodFilterBar...)
    grid/         DataGrid bọc AG Grid
    lib/, hooks/  tiện ích dùng chung
  mocks/          dữ liệu giả trong bộ nhớ (tải lại trang là về dữ liệu mẫu)
  styles/         global.css (biến màu, bố cục, ghi đè AG Grid)
```

## Đã có ở bước đầu

- Khung chung: thanh menu trên, ô tìm tính năng (Ctrl+Q), menu con bên trái, tab theo module.
- Trang **Mua hàng → Đơn mua hàng**: bộ lọc kỳ, lưới master có hàng lọc theo cột, lưới chi tiết dòng hàng bên dưới, thanh công cụ (vào trang chỉ **Thêm** sáng; chọn một dòng thì Chi tiết/Sửa/Xóa/Gửi... sáng), F9 để thêm, nhấp đúp dòng để sửa.
- Form chứng từ (Thêm / Sửa / Chi tiết): lưới dòng hàng sửa trực tiếp, tự tính thành tiền/chiết khấu/thuế, Cất, Cất và Thêm, Hủy bỏ.
- Mọi đường dẫn khác trong menu hiện trang giữ chỗ.

## Giới hạn của bước đầu (cần biết)

- Đã chạy `typecheck`, `lint`, `build` và thử trang Đơn mua hàng trên Chrome (02/12/2026). Chưa có bộ kiểm thử tự động trong repo.
- Trường của form là **tạm**, chưa đối chiếu ảnh form Đơn mua hàng của MISA.
- Công thức tính tiền và làm tròn là `[GIẢ ĐỊNH]` (xem `computeLine` trong `packages/shared`).
- Form dùng `Form` của antd, chưa dùng React Hook Form + Zod; chưa có MSW; "Xuất excel" xuất CSV (bản Community không xuất .xlsx).
- Lưới chạy client-side; danh sách lớn (11 nghìn hàng hóa, 14 nghìn khách hàng) sẽ cần phân trang phía server khi có backend.
- Ô chọn Mã hàng là danh sách thả đơn giản; sẽ làm ô tìm kiếm khi có danh mục thật.
