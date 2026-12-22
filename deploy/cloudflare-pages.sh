#!/usr/bin/env bash
# Đưa phần mềm lên link cố định Cloudflare Pages (https://foodland-noibo.pages.dev).
#   Web (file tĩnh) nằm trên Pages. Mọi yêu cầu /api được chuyển tiếp qua Cloudflare Tunnel về bộ Docker
#   (`docker compose up -d` trong thư mục này) đang chạy trên MÁY NÀY. Máy tắt, Docker tắt hoặc tunnel chết thì trang báo lỗi.
#
#   ./cloudflare-pages.sh           mở tunnel nếu chưa có, build, deploy. Chạy lại mỗi khi tunnel có địa chỉ mới.
#   ./cloudflare-pages.sh stop      tắt tunnel (link Pages còn nhưng không đăng nhập được)
#
# Tunnel dùng loại tạm (trycloudflare.com): địa chỉ đổi mỗi lần tunnel khởi động lại, nên sau khi khởi động lại máy
# phải chạy lại script (mất khoảng 1 phút). Muốn địa chỉ cố định: dùng tunnel có tên (cần một tên miền trong tài khoản Cloudflare).
set -euo pipefail
cd "$(dirname "$0")/.."
port=$(grep -E '^HTTP_PORT=' deploy/.env 2>/dev/null | cut -d= -f2 || true); port=${port:-8080}
project=${PAGES_PROJECT:-foodland-noibo}
state=deploy/.tunnel
mkdir -p "$state"

# Sau khi khởi động lại máy, số tiến trình cũ có thể thuộc chương trình khác: phải đúng là cloudflared mới tính.
alive() { [ -f "$state/pid" ] && ps -p "$(cat "$state/pid")" -o comm= 2>/dev/null | grep -q cloudflared; }

if [ "${1:-}" = stop ]; then
  alive && kill "$(cat "$state/pid")" && echo "Đã tắt tunnel." || echo "Tunnel không chạy."
  rm -f "$state/pid" "$state/url"
  exit 0
fi

curl -fsS -o /dev/null "http://localhost:$port/" || { echo "Bộ Docker chưa chạy ở cổng $port. Chạy: cd deploy && docker compose up -d"; exit 1; }

if alive && [ -s "$state/url" ]; then
  url=$(cat "$state/url")
  echo "Dùng lại tunnel đang chạy: $url"
else
  rm -f "$state/url"
  nohup cloudflared tunnel --no-autoupdate --url "http://localhost:$port" >"$state/cloudflared.log" 2>&1 &
  echo $! >"$state/pid"
  url=
  for _ in $(seq 1 40); do
    url=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$state/cloudflared.log" | head -n 1 || true)
    [ -n "$url" ] && break
    sleep 1
  done
  [ -n "$url" ] || { echo "Không mở được tunnel, xem $state/cloudflared.log"; exit 1; }
  echo "$url" >"$state/url"
  echo "Tunnel mới: $url"
fi

# Tunnel cần vài giây để nhận yêu cầu; 401 (chưa đăng nhập) nghĩa là backend đã trả lời.
code=000
for _ in $(seq 1 45); do
  code=$(curl -s --max-time 8 -o /dev/null -w "%{http_code}" "$url/api/settings/period" || true)
  [ "$code" = 401 ] && break
  sleep 2
done
[ "$code" = 401 ] || { echo "Backend không trả lời qua tunnel (mã $code)."; exit 1; }

fn=frontend/apps/web/functions/api
mkdir -p "$fn"
sed "s#__BACKEND_ORIGIN__#$url#" deploy/pages-api-proxy.js >"$fn/[[path]].js"

(cd frontend && pnpm install --frozen-lockfile >/dev/null && pnpm build)
# Ghim wrangler 4.86.0 vì máy dùng Node 20 (bản mới cần Node 22).
(cd frontend/apps/web && npx --yes wrangler@4.86.0 pages deploy dist --project-name "$project" --branch main --commit-dirty=true)
echo "Xong. Mở https://$project.pages.dev"
