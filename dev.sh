#!/usr/bin/env bash
# Chạy cả backend và frontend để phát triển.
#   ./dev.sh           chạy BE (cổng 3000) + FE (cổng 5173, gọi BE thật)
#   ./dev.sh --mock    chỉ chạy FE với dữ liệu giả, không cần database
# Lần đầu: tự cài thư viện, tạo backend/.env, bật PostgreSQL bằng Docker (nếu có),
# chạy migration và tạo tài khoản admin (admin@example.com / Foodland@123).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
BE="$ROOT/backend"
FE="$ROOT/frontend"

say() { printf '\033[1;32m[dev]\033[0m %s\n' "$*"; }

command -v pnpm >/dev/null || { echo "Cần cài pnpm (corepack enable)"; exit 1; }

[ -d "$FE/node_modules" ] || { say "Cài thư viện frontend..."; (cd "$FE" && pnpm install); }

if [ "${1:-}" = "--mock" ]; then
  say "Chạy FE với dữ liệu giả"
  cd "$FE" && exec pnpm dev
fi

[ -d "$BE/node_modules" ] || { say "Cài thư viện backend..."; (cd "$BE" && pnpm install); }

if [ ! -f "$BE/.env" ]; then
  say "Tạo backend/.env từ .env.example"
  cp "$BE/.env.example" "$BE/.env"
fi

# Bật PostgreSQL bằng Docker nếu có và chưa kết nối được
DB_URL="$(grep -E '^DATABASE_URL=' "$BE/.env" | cut -d= -f2-)"
if command -v docker >/dev/null && docker info >/dev/null 2>&1; then
  say "Bật PostgreSQL (docker compose)"
  (cd "$BE" && docker compose up -d --wait)
else
  say "Không thấy Docker đang chạy, dùng PostgreSQL có sẵn tại: $DB_URL"
fi

say "Chạy migration và tạo admin"
(cd "$BE" && pnpm db:migrate && pnpm db:seed)

PIDS=()
# Tắt cả cây tiến trình (pnpm sinh ra tiến trình con)
kill_tree() {
  local child
  for child in $(pgrep -P "$1" 2>/dev/null || true); do kill_tree "$child"; done
  kill "$1" 2>/dev/null || true
}
cleanup() { trap - INT TERM EXIT; say "Đang tắt..."; for pid in "${PIDS[@]}"; do kill_tree "$pid"; done; sleep 1; for pid in "${PIDS[@]}"; do kill_tree "$pid"; done; wait 2>/dev/null || true; }
trap cleanup INT TERM EXIT

say "Backend: http://localhost:3000   Frontend: http://localhost:5173"
(cd "$BE" && exec pnpm dev) & PIDS+=($!)
(cd "$FE/apps/web" && VITE_USE_BACKEND=true exec pnpm exec vite) & PIDS+=($!)

# bash 3.2 (macOS) không có wait -n: chờ tới khi một trong hai tiến trình dừng
while kill -0 "${PIDS[0]}" 2>/dev/null && kill -0 "${PIDS[1]}" 2>/dev/null; do sleep 1; done
