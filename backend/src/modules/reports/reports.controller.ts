import { Body, Controller, Get, Header, HttpCode, Param, Post } from '@nestjs/common';
import type { z } from 'zod';
import { CurrentActor, type Actor } from '@/common/auth-context';
import { badRequest } from '@/common/errors';
import { ZodPipe } from '@/common/zod.pipe';
import { periodSchema, reportRunSchema, statsBodySchema } from './reports.schemas';
import { ReportsRunner } from './reports.runner';
import type { StatsMethod } from './reports.service';

/** Kết quả từ luồng báo cáo đã là chuỗi JSON nên phải khai báo kiểu nội dung. */
const JSON_BODY = ['content-type', 'application/json; charset=utf-8'] as const;

/** Các lệnh POST ở đây chỉ đọc (tham số dài nên gửi trong thân), quyền kiểm tra trong service. */
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsRunner) {}

  @Get('options')
  @Header(...JSON_BODY)
  options(@CurrentActor() actor: Actor) {
    return this.reports.run('options', actor);
  }

  @Post('run')
  @Header(...JSON_BODY)
  @HttpCode(200)
  run(@Body(new ZodPipe(reportRunSchema)) body: z.infer<typeof reportRunSchema>, @CurrentActor() actor: Actor) {
    return this.reports.run('run', body, actor);
  }
}

const STATS: StatsMethod[] = ['overview', 'items', 'customers', 'breakdown', 'matrix', 'staff', 'detail'];

@Controller('sales-stats')
export class SalesStatsController {
  constructor(private readonly reports: ReportsRunner) {}

  @Post('order-lines/:voucherId')
  @Header(...JSON_BODY)
  @HttpCode(200)
  orderLines(@Param('voucherId') voucherId: string, @CurrentActor() actor: Actor) {
    return this.reports.run('orderLines', voucherId, actor);
  }

  @Post('customer-history/:customerId')
  @Header(...JSON_BODY)
  @HttpCode(200)
  customerHistory(@Param('customerId') customerId: string, @Body(new ZodPipe(periodSchema)) body: z.infer<typeof periodSchema>, @CurrentActor() actor: Actor) {
    return this.reports.run('customerHistory', customerId, body, actor);
  }

  @Post(':method')
  @Header(...JSON_BODY)
  @HttpCode(200)
  stats(@Param('method') method: string, @Body(new ZodPipe(statsBodySchema)) body: z.infer<typeof statsBodySchema>, @CurrentActor() actor: Actor) {
    if (!STATS.includes(method as StatsMethod)) throw badRequest('Không có thống kê này.');
    return this.reports.run('stats', method as StatsMethod, body, actor);
  }
}

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly reports: ReportsRunner) {}

  @Post()
  @Header(...JSON_BODY)
  @HttpCode(200)
  get(@Body(new ZodPipe(periodSchema)) body: z.infer<typeof periodSchema>, @CurrentActor() actor: Actor) {
    return this.reports.run('dashboard', body, actor);
  }
}
