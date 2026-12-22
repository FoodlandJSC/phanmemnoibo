# Dựng từ thư mục gốc dự án (xem docker-compose.yml). Hai đích: `api` (backend) và `web` (Caddy + FE đã build).
FROM node:22-bookworm-slim AS base
ENV CI=true
RUN npm install -g pnpm@12.21.0
WORKDIR /app

FROM base AS web-build
COPY frontend/ frontend/
RUN cd frontend && pnpm install --frozen-lockfile && pnpm build

FROM base AS api-build
# Backend gộp thẳng kiểu và hàm dùng chung của FE vào bản build.
COPY frontend/packages/shared/ frontend/packages/shared/
COPY backend/package.json backend/pnpm-lock.yaml backend/pnpm-workspace.yaml backend/
RUN cd backend && pnpm install --frozen-lockfile
COPY backend/ backend/
RUN cd backend && pnpm build

FROM base AS api-deps
COPY backend/package.json backend/pnpm-lock.yaml backend/pnpm-workspace.yaml backend/
RUN cd backend && pnpm install --frozen-lockfile --prod

FROM node:22-bookworm-slim AS api
ENV NODE_ENV=production TZ=Asia/Ho_Chi_Minh
WORKDIR /app/backend
COPY --from=api-deps /app/backend/node_modules ./node_modules
COPY --from=api-build /app/backend/dist ./dist
COPY backend/package.json ./
COPY backend/db ./db
USER node
EXPOSE 3000
CMD ["node", "--enable-source-maps", "dist/main.js"]

FROM caddy:2-alpine AS web
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=web-build /app/frontend/apps/web/dist /srv
