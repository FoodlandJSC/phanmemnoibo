import { Injectable, SetMetadata, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { sql } from 'kysely';
import { mergeMap } from 'rxjs';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';

/** Bảng chứng từ và cột khóa của nó (tên cố định trong mã, không lấy từ người dùng). */
export interface CreatorSource {
  table: 'sales_order' | 'sales_voucher' | 'quotation' | 'sales_return' | 'purchase_voucher' | 'purchase_order' | 'purchase_return' | 'cash_voucher' | 'stock_receipt' | 'stock_issue' | 'stocktake';
  idColumn: string;
}
type Pick = CreatorSource | ((row: Record<string, unknown>) => CreatorSource | null);

const KEY = 'creator-of';

/**
 * Gắn thêm `createdByName` (người lập) và `createdAt` (lúc lập) vào từng chứng từ trả về.
 * Dùng cho API danh sách và chi tiết; mỗi bảng chỉ tốn một truy vấn cho cả danh sách.
 */
export const WithCreator = (pick: Pick) => SetMetadata(KEY, pick);

@Injectable()
export class CreatorInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    @InjectDb() private readonly db: Db,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    const pick = this.reflector.get<Pick | undefined>(KEY, context.getHandler());
    if (!pick) return next.handle();
    return next.handle().pipe(mergeMap(async (data: unknown) => (await this.attach(pick, data), data)));
  }

  private async attach(pick: Pick, data: unknown) {
    const rows = (Array.isArray(data) ? data : [data]).filter((r): r is Record<string, unknown> => !!r && typeof r === 'object');
    const groups = new Map<string, { source: CreatorSource; rows: Map<string, Record<string, unknown>[]> }>();
    for (const row of rows) {
      const id = row.id;
      const source = typeof pick === 'function' ? pick(row) : pick;
      if (!source || typeof id !== 'string' || !/^\d+$/.test(id)) continue;
      const key = `${source.table}.${source.idColumn}`;
      const group = groups.get(key) ?? { source, rows: new Map() };
      group.rows.set(id, [...(group.rows.get(id) ?? []), row]);
      groups.set(key, group);
    }
    for (const { source, rows: byId } of groups.values()) {
      const found = await sql<{ id: string; name: string | null; at: Date | null }>`
        SELECT t.${sql.id(source.idColumn)}::text AS id, u.full_name AS name, t.created_at AS at
        FROM ${sql.id(source.table)} t LEFT JOIN app_user u ON u.user_id = t.created_by
        WHERE t.${sql.id(source.idColumn)} = ANY(${[...byId.keys()]}::bigint[])`.execute(this.db.withoutPlugins());
      for (const f of found.rows) {
        for (const row of byId.get(f.id) ?? []) {
          row.createdByName = f.name ?? '';
          row.createdAt = f.at ? new Date(f.at).toISOString() : null;
        }
      }
    }
  }
}
