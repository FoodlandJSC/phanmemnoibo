// Mẫu hàm của Cloudflare Pages: chuyển mọi yêu cầu /api/* về backend (bộ Docker trên máy chủ) qua Cloudflare Tunnel.
// Không sửa file sinh ra ở frontend/apps/web/functions/api/[[path]].js: nó được tạo từ mẫu này bởi cloudflare-pages.sh.
const ORIGIN = '__BACKEND_ORIGIN__';

export function onRequest({ request }) {
  const from = new URL(request.url);
  return fetch(new Request(new URL(from.pathname + from.search, ORIGIN), request));
}
