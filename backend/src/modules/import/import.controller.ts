import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import type { ImportEntity, ImportRequest } from '@foodland/shared';
import { CurrentActor, type Actor } from '@/common/auth-context';
import { ZodPipe } from '@/common/zod.pipe';
import { ImportService } from './import.service';

const entity = new ZodPipe(z.enum(['customers', 'vendors', 'items', 'opening-stock'], { error: 'Không nhập được loại dữ liệu này.' }));
const request = new ZodPipe(
  z.object({
    rows: z.array(z.object({ row: z.number().int(), values: z.record(z.string().max(40), z.union([z.string().max(5000), z.number()])) })).max(20000, 'Mỗi lần nhập tối đa 20.000 dòng.'),
    updateExisting: z.boolean().default(false),
    dryRun: z.boolean().default(true),
    performerId: z.string().regex(/^\d+$/).optional(),
    receiptDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    valuesIncludeVat: z.boolean().optional(),
  }),
);

/** Nhập từ Excel. Quyền: Toàn quyền ở chức năng tương ứng (kiểm tra trong service). */
@Controller('import')
export class ImportController {
  constructor(private readonly imports: ImportService) {}

  @Post(':entity')
  @HttpCode(200)
  run(@Param('entity', entity) kind: ImportEntity, @Body(request) body: ImportRequest, @CurrentActor() actor: Actor) {
    return this.imports.run(kind, body, actor);
  }
}
