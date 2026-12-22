# apps/web — quy tắc cho Frontend

Đọc `CLAUDE.md` và `docs/ROADMAP.md` ở thư mục gốc trước. Trả lời và viết tài liệu bằng tiếng Việt.

## Cấu trúc feature
- Một chức năng = một thư mục `src/features/<lĩnh vực>/<chức năng>/` gồm `pages/`, `components/`, `api/`, `hooks/`, `config/` và `index.ts`.
- `index.ts` chỉ export những gì feature khác hoặc `app/` được dùng. Import feature khác chỉ qua `@/features/<lĩnh vực>/<chức năng>` (ESLint chặn import sâu hơn).
- `shared/` không import `features/` hay `app/`; `features/` không import `app/`.
- Trang mới: export từ `index.ts` của feature rồi đăng ký trong `src/app/featureRoutes.tsx` theo đường dẫn ở `src/app/nav.tsx`. Đường dẫn chưa đăng ký sẽ hiện trang giữ chỗ.

## Giao diện
- Chỉ `src/shared/ui` được import `antd`. Nơi khác import từ `@/shared/ui`; cần thêm component antd thì export thêm ở đó.
- Lưới dùng `DataGrid` ở `@/shared/grid`; truyền `defaultColDef` là hằng số khai báo ngoài component. Chỉ dùng tính năng AG Grid Community (không Enterprise: không rich select, không xuất .xlsx, không master/detail có sẵn, không nhóm hàng). Xuất Excel dùng `exportGrid` ở `@/shared/grid/exportGrid`; nhập Excel dùng `ImportExcelModal` ở `@/shared/import`.
- Giữ bố cục và hành vi giống MISA (thanh công cụ, hàng lọc cột, tab, F9/F3). Trang danh sách: vào trang chỉ **Thêm** sáng, chọn một dòng thì Sửa/Xóa/Nhân bản sáng theo dòng đó. Dòng đang chọn bị bộ lọc cột ẩn đi thì bỏ chọn (nút tắt, lưới chi tiết trống) `[XÁC NHẬN]` 02/12/2026.

## Dữ liệu
- Hook gọi `api/<tên>Api.ts`; file này là nơi duy nhất gọi HTTP (`shared/api/http`). Không dùng dữ liệu giả ở FE (quyết định 15/12/2026); cần dữ liệu thử thì seed ở backend.
- Kiểu dữ liệu dùng chung đặt ở `packages/shared`. Tiền/số lượng làm tròn theo `computeLine` (đang là `[GIẢ ĐỊNH]`).

## Quy trình
- Với chức năng chưa có ảnh/thông tin về trường, tab, quy tắc: hỏi người dùng, không tự bịa. Phần nào tự đặt tạm phải gắn nhãn `[GIẢ ĐỊNH]` trong mã và tài liệu.
- Mỗi phần làm dứt điểm, người dùng duyệt rồi mới sang phần sau. Cập nhật `docs/` khi có quyết định mới.
