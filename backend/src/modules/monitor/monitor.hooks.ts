import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Actor } from '@/common/auth-context';
import { loadEnv } from '@/config/env';
import { metaOf } from '../auth/auth.guard';
import { MonitorStore, type ActiveRequest } from './monitor.store';

type Tracked = FastifyRequest & { actor?: Actor; monitorCtx?: ReturnType<MonitorStore['begin']>; monitorActive?: ActiveRequest; monitorError?: string; monitorDetail?: string };

/** Gắn đo đạc vào Fastify: mỗi yêu cầu được đo thời gian, kết quả, thời gian chờ CSDL. Không đo chính các đường dẫn /api/monitor để số liệu không bị nhiễu. */
export function installMonitor(app: NestFastifyApplication): void {
  if (!loadEnv().MONITOR_TOKEN) return;
  const store = app.get(MonitorStore);
  const fastify = app.getHttpAdapter().getInstance();
  const skip = (request: FastifyRequest) => request.url.startsWith('/api/monitor');

  fastify.addHook('onRequest', (request: Tracked, _reply: FastifyReply, done) => {
    if (skip(request)) return done();
    const ctx = store.begin();
    request.monitorCtx = ctx;
    const since = Date.now();
    request.monitorActive = () => ({ userId: request.actor?.user.id, computer: metaOf(request).computer, ip: request.ip, method: request.method, route: request.routeOptions?.url ?? '', since });
    store.active.add(request.monitorActive);
    store.als.run(ctx, done);
  });

  // Đến đây Nest đã chọn đường dẫn; ghi lại để gắn câu truy vấn chậm vào đúng chức năng.
  fastify.addHook('preHandler', (request: Tracked, _reply: FastifyReply, done) => {
    if (request.monitorCtx) request.monitorCtx.route = `${request.method} ${request.routeOptions?.url ?? request.url.split('?')[0]}`;
    done();
  });

  fastify.addHook('onSend', (request: Tracked, reply: FastifyReply, payload: unknown, done) => {
    if (request.monitorCtx && reply.statusCode >= 400 && typeof payload === 'string') {
      try {
        const message = (JSON.parse(payload) as { message?: unknown }).message;
        if (typeof message === 'string') request.monitorError = message.slice(0, 300);
      } catch {
        /* nội dung không phải JSON */
      }
    }
    done(null, payload);
  });

  fastify.addHook('onResponse', (request: Tracked, reply: FastifyReply, done) => {
    const ctx = request.monitorCtx;
    if (ctx) {
      request.monitorCtx = undefined;
      store.active.delete(request.monitorActive!);
      const { computer, os } = metaOf(request);
      store.finish({
        at: Date.now(),
        method: request.method,
        route: request.routeOptions?.url ?? '(không khớp đường dẫn nào)',
        status: reply.statusCode,
        ms: Math.round(reply.elapsedTime * 10) / 10,
        dbMs: Math.round(ctx.dbMs * 10) / 10,
        queries: ctx.queries,
        user: request.actor?.user.fullName ?? null,
        ip: request.ip,
        ...(request.actor ? { userId: request.actor.user.id, role: request.actor.role.name, computer, os } : {}),
        ...(request.monitorError ? { error: request.monitorError } : {}),
        ...(request.monitorDetail ? { detail: request.monitorDetail } : {}),
      });
    }
    done();
  });

  // Người dùng đóng trình duyệt giữa chừng: không còn tính là đang xử lý.
  fastify.addHook('onRequestAbort', (request: Tracked, done) => {
    if (request.monitorActive) store.active.delete(request.monitorActive);
    if (request.monitorCtx) {
      request.monitorCtx = undefined;
      store.inflight = Math.max(0, store.inflight - 1);
    }
    done();
  });
}
