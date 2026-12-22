import { isMainThread, workerData } from 'node:worker_threads';
import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import { finalize } from 'rxjs';

/**
 * Bộ đếm dùng chung giữa luồng chính và các luồng báo cáo (SharedArrayBuffer): luồng chính đếm các yêu cầu ghi,
 * luồng báo cáo đọc để biết bản dữ liệu đã nạp còn mới không.
 */
const shared = new Int32Array(
  !isMainThread && (workerData as { dataVersion?: unknown } | null)?.dataVersion instanceof SharedArrayBuffer
    ? ((workerData as { dataVersion: SharedArrayBuffer }).dataVersion)
    : new SharedArrayBuffer(4),
);

/** Giao cho luồng báo cáo lúc tạo (`workerData.dataVersion`). */
export const dataVersionBuffer = shared.buffer as SharedArrayBuffer;

/** Số tăng mỗi khi có yêu cầu ghi dữ liệu xong; bản nạp sẵn cho báo cáo chỉ dùng lại khi số này chưa đổi. */
export const dataVersion = () => Atomics.load(shared, 0);

/** Các API dùng POST để đọc (thống kê, báo cáo, bàn làm việc, đăng nhập) không làm đổi dữ liệu. */
const READ_ONLY_POSTS = /^\/api\/(sales-stats|reports|dashboard|auth)(\/|\?|$)/;

/** Đếm các yêu cầu ghi (cả khi lỗi, vì giao dịch có thể đã ghi một phần). */
@Injectable()
export class DataVersionInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest<{ method: string; url: string }>();
    if (request.method === 'GET' || request.method === 'HEAD' || READ_ONLY_POSTS.test(request.url)) return next.handle();
    return next.handle().pipe(finalize(() => void Atomics.add(shared, 0, 1)));
  }
}
