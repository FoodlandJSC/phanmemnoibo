import { Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '@/common/auth-context';
import { ZodPipe } from '@/common/zod.pipe';
import { AuditService } from './audit.service';

const querySchema = z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });

@Controller('audit-log')
@Permission('admin')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  list(@Query(new ZodPipe(querySchema)) query: z.infer<typeof querySchema>) {
    return this.audit.list(query);
  }
}
