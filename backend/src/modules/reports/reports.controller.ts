import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import type { z } from 'zod';
import { CurrentActor, type Actor } from '@/common/auth-context';
import { badRequest } from '@/common/errors';
import { ZodPipe } from '@/common/zod.pipe';
import { periodSchema, reportRunSchema, statsBodySchema } from './reports.schemas';
import { ReportsService, type StatsMethod } from './reports.service';

/** Các lệnh POST ở đây chỉ đọc (tham số dài nên gửi trong thân), quyền kiểm tra trong service. */
@Controller('reports')
export class ReportsController {
  constructor(private readonly service: ReportsService) {}

  @Get('options')
  options(@CurrentActor() actor: Actor) {
    return this.service.options(actor);
  }

  @Post('run')
  @HttpCode(200)
  run(@Body(new ZodPipe(reportRunSchema)) body: z.infer<typeof reportRunSchema>, @CurrentActor() actor: Actor) {
    return this.service.run(body, actor);
  }
}

const STATS: StatsMethod[] = ['overview', 'items', 'customers', 'breakdown', 'staff', 'detail'];

@Controller('sales-stats')
export class SalesStatsController {
  constructor(private readonly service: ReportsService) {}

  @Post('order-lines/:voucherId')
  @HttpCode(200)
  orderLines(@Param('voucherId') voucherId: string, @CurrentActor() actor: Actor) {
    return this.service.orderLines(voucherId, actor);
  }

  @Post('customer-history/:customerId')
  @HttpCode(200)
  customerHistory(@Param('customerId') customerId: string, @Body(new ZodPipe(periodSchema)) body: z.infer<typeof periodSchema>, @CurrentActor() actor: Actor) {
    return this.service.customerHistory(customerId, body, actor);
  }

  @Post(':method')
  @HttpCode(200)
  stats(@Param('method') method: string, @Body(new ZodPipe(statsBodySchema)) body: z.infer<typeof statsBodySchema>, @CurrentActor() actor: Actor) {
    if (!STATS.includes(method as StatsMethod)) throw badRequest('Không có thống kê này.');
    return this.service.stats(method as StatsMethod, body, actor);
  }
}

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly service: ReportsService) {}

  @Post()
  @HttpCode(200)
  get(@Body(new ZodPipe(periodSchema)) body: z.infer<typeof periodSchema>, @CurrentActor() actor: Actor) {
    return this.service.dashboard(body, actor);
  }
}
