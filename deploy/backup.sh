#!/usr/bin/env bash
# Chạy trong container `backup`. Không tham số: sao lưu ngay rồi lặp lại mỗi ngày lúc BACKUP_AT. `now`: sao lưu một lần.
#
# Bố cục thư mục sao lưu, chia theo năm:
#   <BACKUP_PATH>/2026/foodland-20261215-010000.dump   bản hằng ngày của năm 2026, xóa sau BACKUP_KEEP_DAYS ngày
#   <BACKUP_PATH>/2026/chot-nam-2026.dump              bản chốt năm 2026, lập một lần khi đã khóa sổ hết 31/12/2026, KHÔNG tự xóa
# Mỗi file là bản sao CSDL đầy đủ (khôi phục được riêng từng file). Thư mục một năm chép đi lưu riêng được.
set -uo pipefail
dir=${BACKUP_PATH:-/backups}
keep=${BACKUP_KEEP_DAYS:-30}
at=${BACKUP_AT:-01:00}

# Ghi sao lưu vào file tạm; đọc lại được mục lục thì mới coi là bản sao lưu tốt.
make_dump() {
  if pg_dump -Fc -f "$1.tmp" && pg_restore --list "$1.tmp" >/dev/null; then
    mv "$1.tmp" "$1"
  else
    rm -f "$1.tmp"
    return 1
  fi
}

# Năm đã khóa sổ trọn năm (ngày khóa từ 31/12 trở đi), để trống nếu chưa có. Ngày khóa nằm ở app_setting (key lock_date).
closed_year() {
  local lock year
  lock=$(psql -Atq -c "SELECT setting_value #>> '{}' FROM app_setting WHERE setting_key = 'lock_date'" 2>/dev/null) || return 0
  [[ "$lock" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || return 0
  year=${lock:0:4}
  if [[ "$lock" < "$year-12-31" ]]; then year=$((year - 1)); fi
  echo "$year"
}

dump() {
  local year closed file
  year=$(date +%Y)
  mkdir -p "$dir/$year"
  file="$dir/$year/foodland-$(date +%Y%m%d-%H%M%S).dump"
  # Chỉ xóa bản cũ sau khi đã có bản mới tốt.
  if make_dump "$file"; then
    echo "$(date '+%F %T') đã sao lưu $year/$(basename "$file") ($(du -h "$file" | cut -f1))"
    find "$dir" -name 'foodland-*.dump' -mtime +"$keep" -delete
    find "$dir" -mindepth 1 -maxdepth 1 -type d -empty -delete
  else
    echo "$(date '+%F %T') SAO LƯU LỖI" >&2
    return 1
  fi
  # Khóa sổ xong lần sao lưu đầu tiên giữ thêm một bản chốt năm.
  closed=$(closed_year)
  if [ -n "$closed" ] && [ ! -f "$dir/$closed/chot-nam-$closed.dump" ]; then
    mkdir -p "$dir/$closed"
    if cp "$file" "$dir/$closed/chot-nam-$closed.dump"; then
      echo "$(date '+%F %T') đã lưu bản chốt năm $closed: $closed/chot-nam-$closed.dump"
    fi
  fi
}

if [ "${1:-}" = now ]; then
  dump
  exit
fi

dump
while true; do
  now=$(date +%s)
  next=$(date -d "today $at" +%s)
  if [ "$next" -le "$now" ]; then next=$(date -d "tomorrow $at" +%s); fi
  sleep $((next - now))
  dump
done
