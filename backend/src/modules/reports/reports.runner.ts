import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isMainThread, Worker } from 'node:worker_threads';
import { HttpException, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { dataVersionBuffer } from '@/common/data-version';
import { loadEnv } from '@/config/env';
import { ReportsService } from './reports.service';

export type ReportMethod = 'run' | 'options' | 'stats' | 'dashboard' | 'orderLines' | 'customerHistory';
export type ReportArgs<M extends ReportMethod> = Parameters<ReportsService[M]>;

/** Kết quả luồng báo cáo gửi về. Số liệu đã chuyển sẵn thành chuỗi JSON để luồng chính không phải làm lại. */
export type ReportReply =
  | { ok: true; json: string }
  | { ok: false; status?: number; body?: string | object; message?: string; stack?: string };

interface Job {
  method: ReportMethod;
  args: unknown[];
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

/** Bản build đặt file luồng báo cáo cạnh main.js. Chạy bằng tsx hay vitest thì không có file này. */
const WORKER_FILE = new URL('./reports.worker.js', import.meta.url);

/**
 * Nạp và tính báo cáo ở luồng phụ (worker thread) để người mở báo cáo không làm người khác phải chờ.
 * `REPORT_WORKERS` là số báo cáo tính cùng lúc; 0 thì tính ngay trong luồng chính.
 */
@Injectable()
export class ReportsRunner implements OnApplicationShutdown {
  private readonly size = isMainThread && existsSync(fileURLToPath(WORKER_FILE)) ? loadEnv().REPORT_WORKERS : 0;
  private readonly idle: Worker[] = [];
  private readonly busy = new Map<Worker, Job>();
  private readonly queue: Job[] = [];
  private closed = false;

  constructor(private readonly service: ReportsService) {}

  /** Trả về số liệu (tính tại chỗ) hoặc chuỗi JSON của số liệu (tính ở luồng phụ). */
  run<M extends ReportMethod>(method: M, ...args: ReportArgs<M>): Promise<unknown> {
    if (this.size === 0) return Promise.resolve().then(() => (this.service[method] as (...a: unknown[]) => unknown).apply(this.service, args));
    return new Promise((resolve, reject) => {
      this.queue.push({ method, args, resolve, reject });
      this.next();
    });
  }

  private next() {
    if (this.closed || this.queue.length === 0) return;
    const worker = this.idle.pop() ?? (this.busy.size < this.size ? this.spawn() : undefined);
    if (!worker) return;
    const job = this.queue.shift()!;
    this.busy.set(worker, job);
    worker.postMessage({ method: job.method, args: job.args });
  }

  private spawn() {
    const worker = new Worker(WORKER_FILE, { workerData: { dataVersion: dataVersionBuffer } });
    worker.on('message', (reply: ReportReply) => {
      const job = this.busy.get(worker);
      this.busy.delete(worker);
      this.idle.push(worker);
      if (job) {
        if (reply.ok) job.resolve(reply.json);
        else if (reply.status) job.reject(new HttpException(reply.body!, reply.status));
        else job.reject(Object.assign(new Error(reply.message), { stack: reply.stack }));
      }
      this.next();
    });
    worker.on('error', (error) => this.drop(worker, error as Error));
    worker.on('exit', (code) => this.drop(worker, new Error(`Luồng báo cáo dừng đột ngột (mã ${code}).`)));
    return worker;
  }

  /** Luồng hỏng (thường do hết bộ nhớ): báo lỗi cho yêu cầu đang chờ, lần sau tạo luồng mới. */
  private drop(worker: Worker, error: Error) {
    const job = this.busy.get(worker);
    this.busy.delete(worker);
    const at = this.idle.indexOf(worker);
    if (at >= 0) this.idle.splice(at, 1);
    job?.reject(error);
    this.next();
  }

  async onApplicationShutdown() {
    this.closed = true;
    await Promise.all([...this.idle, ...this.busy.keys()].map((worker) => worker.terminate()));
  }
}
