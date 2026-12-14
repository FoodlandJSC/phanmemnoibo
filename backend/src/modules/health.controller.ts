import { Controller, Get } from '@nestjs/common';
import { sql } from 'kysely';
import { Public } from '@/common/auth-context';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';

@Controller('health')
export class HealthController {
  constructor(@InjectDb() private readonly db: Db) {}

  @Public()
  @Get()
  async health() {
    await sql`SELECT 1`.execute(this.db);
    return { status: 'ok' };
  }
}
