import { Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { levelOf } from '@foodland/shared';
import { changed } from '@/common/audit-diff';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, forbidden, notFound } from '@/common/errors';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import type { DB } from '@/db/schema';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { specOf, type CatalogRow, type KindSpec } from './catalog.kinds';

type Trx = Transaction<DB>;

interface UsageColumn {
  table: string;
  column: string;
}

@Injectable()
export class CatalogService {
  /** Cột nào ở bảng nào đang lưu mã danh mục: tra một lần từ CSDL rồi nhớ lại (cấu trúc bảng không đổi khi chạy). */
  private usageColumnCache = new Map<string, Promise<UsageColumn[]>>();

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  spec(slug: string): KindSpec {
    const spec = specOf(slug);
    if (!spec) throw notFound('Không có danh mục này.');
    return spec;
  }

  async list(slug: string): Promise<Record<string, unknown>[]> {
    const spec = this.spec(slug);
    const rows = await this.db.selectFrom('catalogEntry').selectAll().where('kind', 'in', spec.dbKinds).orderBy('sortOrder').orderBy('code').execute();
    return rows.map(spec.dtoOf);
  }

  private parse(spec: KindSpec, body: unknown) {
    const result = spec.schema.safeParse(body);
    if (!result.success) throw badRequest(result.error.issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)).join('\n'));
    return result.data;
  }

  private assertCanWrite(spec: KindSpec, actor: Actor) {
    if (levelOf(actor.role, spec.fn) !== 'full') throw forbidden();
  }

  private async find(db: Db | Trx, spec: KindSpec, code: string): Promise<CatalogRow> {
    const row = await db.selectFrom('catalogEntry').selectAll().where('kind', 'in', spec.dbKinds).where('code', '=', code).executeTakeFirst();
    if (!row) throw notFound(`Không tìm thấy ${spec.label.toLocaleLowerCase('vi')} cần thao tác.`);
    return row;
  }

  /** Mã không trùng (không phân biệt hoa thường) trong cùng danh sách. */
  private async assertUniqueCode(db: Db | Trx, spec: KindSpec, code: string, exceptCode?: string) {
    let query = db.selectFrom('catalogEntry').select('code').where('kind', 'in', spec.dbKinds).where(sql<boolean>`lower(code) = ${code.toLocaleLowerCase('vi')}`);
    if (exceptCode) query = query.where('code', '<>', exceptCode);
    if (await query.executeTakeFirst()) throw conflict(`${spec.codeLabel} "${code}" đã tồn tại.`);
  }

  /** Cha phải có thật, và không được là chính nó hoặc con cháu của nó. */
  private async parentOf(db: Db | Trx, spec: KindSpec, parentCode: string | null, selfCode?: string): Promise<CatalogRow | undefined> {
    if (!spec.tree || !parentCode) return undefined;
    const parent = await db.selectFrom('catalogEntry').selectAll().where('kind', 'in', spec.dbKinds).where('code', '=', parentCode).executeTakeFirst();
    if (!parent) throw badRequest('Dòng "Thuộc" không còn tồn tại.');
    let current: CatalogRow | undefined = parent;
    const seen = new Set<string>();
    while (current) {
      if (selfCode && current.code === selfCode) throw badRequest('Không thể đặt vào chính nó hoặc dòng con của nó.');
      if (seen.has(current.code)) break;
      seen.add(current.code);
      current = current.parentCode
        ? await db.selectFrom('catalogEntry').selectAll().where('kind', '=', current.kind).where('code', '=', current.parentCode).executeTakeFirst()
        : undefined;
    }
    return parent;
  }

  private usageColumns(spec: KindSpec): Promise<UsageColumn[]> {
    if (spec.usageColumns.length === 0) return Promise.resolve([]);
    const key = spec.usageColumns.join(',');
    let cached = this.usageColumnCache.get(key);
    if (!cached) {
      cached = sql<{ table: string; column: string }>`
        SELECT c.table_name AS "table", c.column_name AS "column"
        FROM information_schema.columns c
        JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
        WHERE c.table_schema = current_schema() AND t.table_type = 'BASE TABLE'
          AND c.column_name = ANY(${spec.usageColumns}::text[])
        ORDER BY c.table_name, c.column_name`
        .execute(this.db)
        .then((r) => r.rows);
      this.usageColumnCache.set(key, cached);
    }
    return cached;
  }

  private async isUsed(db: Db | Trx, spec: KindSpec, code: string): Promise<boolean> {
    if (spec.members) {
      const { table, column } = spec.members;
      const hit = await sql`SELECT 1 FROM ${sql.table(table)} WHERE ${code} = ANY(${sql.ref(column)}) LIMIT 1`.execute(db);
      if (hit.rows.length > 0) return true;
    }
    if (spec.usageSql && (await spec.usageSql(code).execute(db)).rows.length > 0) return true;
    for (const { table, column } of await this.usageColumns(spec)) {
      const hit = await sql`SELECT 1 FROM ${sql.table(table)} WHERE ${sql.ref(column)} = ${code} LIMIT 1`.execute(db);
      if (hit.rows.length > 0) return true;
    }
    return false;
  }

  private async renameUsage(trx: Trx, spec: KindSpec, from: string, to: string) {
    for (const { table, column } of await this.usageColumns(spec)) {
      await sql`UPDATE ${sql.table(table)} SET ${sql.ref(column)} = ${to} WHERE ${sql.ref(column)} = ${from}`.execute(trx);
    }
  }

  /** Đặt lại thành viên của nhóm; `oldCode` khác `code` khi nhóm được đổi mã. `memberIds` bỏ trống = giữ thành viên, chỉ theo đổi mã. */
  private async setMembers(trx: Trx, spec: KindSpec, oldCode: string | null, code: string, memberIds: string[] | undefined) {
    if (!spec.members) return;
    const { table, idColumn, column } = spec.members;
    const t = sql.table(table);
    const col = sql.ref(column);
    const id = sql.ref(idColumn);
    if (memberIds === undefined) {
      if (oldCode && oldCode !== code) await sql`UPDATE ${t} SET ${col} = array_replace(${col}, ${oldCode}, ${code}) WHERE ${oldCode} = ANY(${col})`.execute(trx);
      return;
    }
    const codes = oldCode && oldCode !== code ? [oldCode, code] : [code];
    for (const c of codes) await sql`UPDATE ${t} SET ${col} = array_remove(${col}, ${c}) WHERE ${c} = ANY(${col})`.execute(trx);
    if (memberIds.length > 0) {
      const found = await sql<{ n: string }>`SELECT count(*)::text AS n FROM ${t} WHERE ${id} = ANY(${memberIds}::bigint[])`.execute(trx);
      if (Number(found.rows[0]!.n) !== new Set(memberIds).size) throw badRequest('Có thành viên không còn tồn tại.');
      await sql`UPDATE ${t} SET ${col} = array_append(${col}, ${code}) WHERE ${id} = ANY(${memberIds}::bigint[])`.execute(trx);
    }
  }

  private async hasChildren(db: Db | Trx, row: CatalogRow): Promise<boolean> {
    const child = await db.selectFrom('catalogEntry').select('code').where('kind', '=', row.kind).where('parentCode', '=', row.code).limit(1).executeTakeFirst();
    return !!child;
  }

  /** Nội dung ghi nhật ký: các trường có nhãn. */
  private describe(spec: KindSpec, row: CatalogRow) {
    const attrs = (row.attrs ?? {}) as Record<string, unknown>;
    return {
      code: row.code,
      name: row.name,
      parent: row.parentCode,
      description: row.description,
      active: row.isActive ? 'Đang theo dõi' : 'Ngừng theo dõi',
      ...Object.fromEntries(Object.keys(spec.attrLabels ?? {}).map((key) => [key, attrs[key] ?? ''])),
    } as Record<string, unknown>;
  }

  private diff(spec: KindSpec, before: CatalogRow, after: CatalogRow): string {
    const a = this.describe(spec, before);
    const b = this.describe(spec, after);
    const labels: Record<string, string> = { code: spec.codeLabel, name: 'Tên', parent: 'Thuộc', description: 'Mô tả', active: 'Trạng thái', ...spec.attrLabels };
    return Object.keys(labels)
      .filter((key) => String(a[key] ?? '') !== String(b[key] ?? ''))
      .map((key) => `- ${changed(labels[key]!, a[key], b[key])}`)
      .join('\n');
  }

  private reference(spec: KindSpec, row: CatalogRow) {
    return `${spec.label}: ${row.code}${row.code === row.name ? '' : ` - ${row.name}`}`;
  }

  async create(slug: string, body: unknown, actor: Actor): Promise<Record<string, unknown>> {
    const spec = this.spec(slug);
    this.assertCanWrite(spec, actor);
    const input = this.parse(spec, body);
    const code = spec.codeOf(input).trim();
    const parts = spec.rowOf(input);
    return this.db.transaction().execute(async (trx) => {
      await this.assertUniqueCode(trx, spec, code);
      const parent = await this.parentOf(trx, spec, parts.parentCode);
      spec.check?.(input, parent);
      const [created] = await trx
        .insertInto('catalogEntry')
        .values({ kind: spec.dbKindOf(input), code, name: parts.name, description: parts.description, parentCode: spec.tree ? parts.parentCode : null, isActive: input.isActive ?? true, attrs: JSON.stringify(parts.attrs) })
        .returningAll()
        .execute();
      await this.setMembers(trx, spec, null, code, (input as { memberIds?: string[] }).memberIds);
      await this.audit.record(auditActorOf(actor), { object: spec.label, action: 'add', reference: this.reference(spec, created!) }, trx);
      return spec.dtoOf(created!);
    });
  }

  async update(slug: string, code: string, body: unknown, actor: Actor): Promise<Record<string, unknown>> {
    const spec = this.spec(slug);
    this.assertCanWrite(spec, actor);
    const input = this.parse(spec, body);
    const newCode = spec.codeOf(input).trim();
    const parts = spec.rowOf(input);
    return this.db.transaction().execute(async (trx) => {
      const before = await this.find(trx, spec, code);
      const newKind = spec.dbKindOf(input);
      const keyChanged = newCode !== before.code || newKind !== before.kind;
      if (keyChanged) await this.assertUniqueCode(trx, spec, newCode, before.code);
      const parent = await this.parentOf(trx, spec, parts.parentCode, before.code);
      spec.check?.(input, parent);
      const values = { name: parts.name, description: parts.description, parentCode: spec.tree ? parts.parentCode : null, isActive: input.isActive ?? before.isActive, attrs: JSON.stringify(parts.attrs) };

      let after: CatalogRow;
      if (!keyChanged) {
        after = (await trx.updateTable('catalogEntry').set(values).where('kind', '=', before.kind).where('code', '=', before.code).returningAll().executeTakeFirstOrThrow())!;
      } else {
        // Đổi mã (hoặc loại): khóa chính đổi nên thêm dòng mới, chuyển các dòng con sang, rồi xóa dòng cũ.
        const hasChildren = await this.hasChildren(trx, before);
        if (newKind !== before.kind && hasChildren) throw badRequest('Còn dòng con nên không đổi loại được.');
        if (spec.rename === 'block' && (await this.isUsed(trx, spec, before.code))) {
          throw badRequest(`${spec.label} đang được sử dụng, không đổi ${spec.codeLabel.toLocaleLowerCase('vi')} được.`);
        }
        after = (await trx.insertInto('catalogEntry').values({ kind: newKind, code: newCode, sortOrder: before.sortOrder, ...values, parentCode: null }).returningAll().executeTakeFirstOrThrow())!;
        await trx.updateTable('catalogEntry').set({ parentCode: newCode }).where('kind', '=', before.kind).where('parentCode', '=', before.code).execute();
        await trx.deleteFrom('catalogEntry').where('kind', '=', before.kind).where('code', '=', before.code).execute();
        if (spec.rename === 'cascade') await this.renameUsage(trx, spec, before.code, newCode);
        if (values.parentCode) after = await trx.updateTable('catalogEntry').set({ parentCode: values.parentCode }).where('kind', '=', newKind).where('code', '=', newCode).returningAll().executeTakeFirstOrThrow();
      }
      await this.setMembers(trx, spec, before.code, after.code, (input as { memberIds?: string[] }).memberIds);
      const detail = this.diff(spec, before, after);
      if (detail) await this.audit.record(auditActorOf(actor), { object: spec.label, action: 'edit', reference: this.reference(spec, after), detail }, trx);
      return spec.dtoOf(after);
    });
  }

  async setActive(slug: string, code: string, isActive: boolean, actor: Actor): Promise<void> {
    const spec = this.spec(slug);
    this.assertCanWrite(spec, actor);
    await this.db.transaction().execute(async (trx) => {
      const before = await this.find(trx, spec, code);
      if (before.isActive === isActive) return;
      const after = await trx.updateTable('catalogEntry').set({ isActive }).where('kind', '=', before.kind).where('code', '=', before.code).returningAll().executeTakeFirstOrThrow();
      await this.audit.record(auditActorOf(actor), { object: spec.label, action: 'edit', reference: this.reference(spec, after), detail: this.diff(spec, before, after) }, trx);
    });
  }

  async remove(slug: string, code: string, actor: Actor): Promise<void> {
    const spec = this.spec(slug);
    this.assertCanWrite(spec, actor);
    await this.db.transaction().execute(async (trx) => {
      const row = await this.find(trx, spec, code);
      const reason = spec.protect?.(row);
      if (reason) throw badRequest(reason);
      if (await this.hasChildren(trx, row)) throw conflict('Còn dòng con, không thể xóa. Hãy xóa dòng con trước.');
      if (await this.isUsed(trx, spec, row.code)) throw conflict(`${spec.label} đang được sử dụng, không thể xóa. Hãy tích "Ngừng theo dõi".`);
      await trx.deleteFrom('catalogEntry').where('kind', '=', row.kind).where('code', '=', row.code).execute();
      await this.audit.record(auditActorOf(actor), { object: spec.label, action: 'delete', reference: this.reference(spec, row) }, trx);
    });
  }
}
