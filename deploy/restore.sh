#!/usr/bin/env bash
# Khôi phục CSDL từ một file trong thư mục sao lưu. GHI ĐÈ toàn bộ dữ liệu hiện tại (có sao lưu trước khi ghi).
#   ./restore.sh 2026/foodland-20261215-010000.dump     bản hằng ngày
#   ./restore.sh 2026/chot-nam-2026.dump                bản chốt năm 2026
#   ./restore.sh foodland-20261215-010000.dump          chỉ tên file cũng được (tìm trong các thư mục năm)
set -euo pipefail
cd "$(dirname "$0")"
compose=(docker compose)

name=${1:?Cách dùng: ./restore.sh <đường dẫn file trong thư mục sao lưu, vd 2026/foodland-20261215-010000.dump>}
[[ "$name" =~ ^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)?$ && "$name" != *..* ]] || { echo "Tên file không hợp lệ: $name"; exit 1; }
# Tên đã kiểm tra ở trên nên đưa vào lệnh được. Không có đường dẫn đầy đủ thì tìm theo tên trong các thư mục năm.
rel=$("${compose[@]}" run --rm -T --no-deps --entrypoint bash backup -c "cd /backups && if [ -f '$name' ]; then echo '$name'; else find . -name '$(basename "$name")' -type f | head -n 1 | sed 's#^\./##'; fi")
rel=$(echo "$rel" | tr -d '\r')
[ -n "$rel" ] || { echo "Không có file $name trong thư mục sao lưu."; exit 1; }

read -r -p "Toàn bộ dữ liệu hiện tại sẽ được thay bằng $rel. Gõ KHOI PHUC để tiếp tục: " answer
[ "$answer" = "KHOI PHUC" ] || { echo "Đã hủy."; exit 1; }

echo "Sao lưu dữ liệu hiện tại trước khi ghi đè..."
"${compose[@]}" run --rm -T backup now
"${compose[@]}" stop api web
"${compose[@]}" run --rm -T --entrypoint bash backup -c "set -e; dropdb --force foodland; createdb foodland; pg_restore --exit-on-error --no-owner -d foodland '/backups/$rel'"
# Bản sao lưu cũ hơn mã nguồn thì chạy nốt các migration còn thiếu.
"${compose[@]}" up -d
echo "Đã khôi phục từ $rel."
