# docs/database

- `accounting_schema.sql`: SQL v9, 40 bảng, PostgreSQL 14+. Bản chốt tạm 02/12/2026, **giữ nguyên để đối chiếu**, đừng sửa. Tên "Tâm An" bên trong là tên cũ của FoodlandJSC.
- `accounting_schema_v10.sql`: SQL v10, 46 bảng, dựng 14/12/2026 sau khi FE bước 1 xong (`[ĐỀ XUẤT]`, người dùng đồng ý làm theo rà soát). Lý do từng thay đổi: `../DB_REVIEW_TRUOC_BACKEND.md`. Đã nạp thử vào PostgreSQL 16.
- `ERD_v10.md`: ERD v10 dạng Mermaid, sinh từ khóa ngoại của chính SQL v10.
- ERD v9 (artifact "Database"): xuất ra PNG, SVG hoặc PDF rồi đặt tên `erd-v9.*` nếu cần giữ.
- Cột FE đã dùng mà v10 chưa có: `../BE_TODO.md`.

Các thay đổi trong `../CHANGES_FSD_DB.md` mục 5 đã được đưa vào v10, riêng mục "Kiểm kê hàng hóa không có chứng từ" và "Điều chuyển kho loại 3 → 4 qua chi nhánh" ở file đó **đã lỗi thời** (xem DB_REVIEW mục 6).
