/** Luồng phụ tính báo cáo: cùng mã với máy chủ nhưng không mở cổng HTTP, có hồ kết nối CSDL riêng. */
import 'reflect-metadata';
import { parentPort } from 'node:worker_threads';
import { HttpException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../../app.module';
import type { ReportMethod, ReportReply } from './reports.runner';
import { ReportsService } from './reports.service';

const context = NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
const reply = (message: ReportReply) => parentPort!.postMessage(message);

parentPort!.on('message', async ({ method, args }: { method: ReportMethod; args: unknown[] }) => {
  try {
    const service = (await context).get(ReportsService);
    const result = await (service[method] as (...a: unknown[]) => unknown).apply(service, args);
    reply({ ok: true, json: JSON.stringify(result) });
  } catch (error) {
    if (error instanceof HttpException) return reply({ ok: false, status: error.getStatus(), body: error.getResponse() });
    const e = error as Error;
    reply({ ok: false, message: e.message, stack: e.stack });
  }
});
