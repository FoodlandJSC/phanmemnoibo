#!/bin/sh
# Bật cả bộ chạy thử trên máy này: phần mềm (CSDL foodland_misa26) ở http://localhost:5201 và trang giám sát ở http://localhost:5301.
#   sh monitor/chay-thu.sh                      chỉ bật; vào tab "Người dùng & thiết bị" bấm "Bắt đầu ca làm"
#   sh monitor/chay-thu.sh --staff              bật xong hai nhân viên ảo vào ca 8 giờ luôn
#   sh monitor/chay-thu.sh --staff --hours 4
# Ctrl+C để tắt. Đổi CSDL hoặc cổng: CSDL=ten_csdl API=3201 WEB=5201 GIAMSAT=5301 sh monitor/chay-thu.sh
set -e
cd "$(dirname "$0")/.."
CSDL=${CSDL:-foodland_misa26} API=${API:-3201} WEB=${WEB:-5201} GIAMSAT=${GIAMSAT:-5301}
set -a
. backend/.env
set +a
URL="${DATABASE_URL%/*}/$CSDL"
busy() { lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }
# Chỉ tắt đúng những gì script này bật.
PIDS=""
stop_all() {
  trap - INT TERM EXIT
  [ -n "$PIDS" ] && kill $PIDS 2>/dev/null
  wait 2>/dev/null
  exit 0
}
trap stop_all INT TERM EXIT

if busy "$API"; then
  echo "Cổng $API đang có chương trình chạy: dùng luôn phần mềm đó."
else
  echo "Dựng và bật phần mềm (CSDL $CSDL)..."
  (cd backend && npx tsup --out-dir "node_modules/.cache/dist-$CSDL" >/dev/null)
  # Chỉ máy này gọi được.
  sed 's/listen(env.PORT, "0.0.0.0")/listen(env.PORT, "127.0.0.1")/' "backend/node_modules/.cache/dist-$CSDL/main.js" > "backend/node_modules/.cache/dist-$CSDL/local.js"
  (cd backend && PORT="$API" DATABASE_URL="$URL" exec node "node_modules/.cache/dist-$CSDL/local.js") &
  PIDS="$PIDS $!"
  i=0
  until curl -sf "http://127.0.0.1:$API/api/health" >/dev/null 2>&1; do
    i=$((i + 1))
    [ "$i" -gt 60 ] && { echo "Phần mềm không lên được, xem lỗi ở trên."; exit 1; }
    sleep 1
  done
fi

if ! busy "$WEB"; then
  (cd frontend/apps/web && BACKEND_URL="http://127.0.0.1:$API" exec node node_modules/vite/bin/vite.js --host 127.0.0.1 --port "$WEB" --strictPort) &
  PIDS="$PIDS $!"
fi

if busy "$GIAMSAT"; then
  echo "Trang giám sát đã chạy sẵn: http://localhost:$GIAMSAT (bắt đầu ca ở tab Người dùng & thiết bị)."
  wait
else
  (cd monitor && npx vite build --logLevel error)
  (cd monitor && PORT="$GIAMSAT" TARGET_URL="http://127.0.0.1:$API" DATABASE_URL="$URL" exec node server/server.mjs "$@") &
  PIDS="$PIDS $!"
  wait
fi
