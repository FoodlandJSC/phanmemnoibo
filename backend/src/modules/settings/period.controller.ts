import { Body, Controller, Get, Put } from '@nestjs/common';
import { z } from 'zod';
import { CurrentActor, Permission, type Actor } from '@/common/auth-context';
import { ZodPipe } from '@/common/zod.pipe';
import { PeriodService } from './period.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const lockBody = z.object({ lockDate: date.nullable() });
const openingBody = z.object({ openingDate: date });

/** Kỳ kế toán: mọi người dùng đọc được (để biết ngày khóa sổ); chỉ quản trị viên đổi. */
@Controller('settings/period')
export class PeriodController {
  constructor(private readonly period: PeriodService) {}

  @Get() get() { return this.period.get(); }

  @Put('lock') @Permission('admin')
  setLock(@Body(new ZodPipe(lockBody)) body: z.infer<typeof lockBody>, @CurrentActor() actor: Actor) { return this.period.setLock(body.lockDate, actor); }

  @Put('opening-date') @Permission('admin')
  setOpening(@Body(new ZodPipe(openingBody)) body: z.infer<typeof openingBody>, @CurrentActor() actor: Actor) { return this.period.setOpeningDate(body.openingDate, actor); }
}
