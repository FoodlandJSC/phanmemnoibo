import { Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { z } from 'zod';
import { levelOf } from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, forbidden, notFound } from '@/common/errors';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import type { DB } from '@/db/schema';
import { auditActorOf, AuditService } from '../audit/audit.service';

type Trx = Transaction<DB>;

const reading = z.object({
  prefix: z.string().trim().max(100).default(''),
  name: z.string().trim().max(100).default(''),
  separator: z.string().trim().max(50).default(''),
  subUnit: z.string().trim().max(50).default(''),
  ratio: z.number().gt(0).max(1e6).default(100),
  suffix: z.string().trim().max(50).default(''),
});

export const currencySchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, 'Mã loại tiền gồm đúng 3 chữ cái (ví dụ USD).'),
  name: z.string().trim().min(1, 'Nhập tên loại tiền.').max(255),
  operator: z.enum(['*', '/']).default('*'),
  cashAccount: z.string().trim().max(20).default(''),
  bankAccount: z.string().trim().max(20).default(''),
  readingVi: reading,
  readingEn: reading,
  denominations: z.array(z.object({ id: z.string().optional(), value: z.number().gt(0, 'Mệnh giá phải lớn hơn 0.'), note: z.string().trim().max(255).default('') })).default([]),
  rates: z
    .array(
      z.object({
        id: z.string().optional(),
        buy: z.number().gt(0, 'Mỗi dòng tỷ giá cần tỷ giá mua, bán và ngày hiệu lực.'),
        sell: z.number().gt(0, 'Mỗi dòng tỷ giá cần tỷ giá mua, bán và ngày hiệu lực.'),
        effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Mỗi dòng tỷ giá cần tỷ giá mua, bán và ngày hiệu lực.'),
        updatedAt: z.string().optional(),
        note: z.string().trim().max(255).default(''),
      }),
    )
    .default([]),
  isActive: z.boolean().default(true),
});
export type CurrencyInput = z.infer<typeof currencySchema>;

const BASE = 'VND';

@Injectable()
export class CurrenciesService {
  private usageColumns?: Promise<{ table: string; column: string }[]>;

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  private can(actor: Actor) {
    if (levelOf(actor.role, 'accounting') !== 'full') throw forbidden();
  }

  private async load(db: Db | Trx, code?: string) {
    let q = db.selectFrom('catalogEntry').selectAll().where('kind', '=', 'CURRENCY');
    if (code) q = q.where('code', '=', code);
    const entries = await q.orderBy('code').execute();
    let rq = db.selectFrom('exchangeRate').selectAll().orderBy('effectiveDate', 'desc');
    if (code) rq = rq.where('currencyCode', '=', code);
    const rates = await rq.execute();
    return entries.map((e) => {
      const a = (e.attrs ?? {}) as Record<string, any>;
      const own = rates.filter((r) => r.currencyCode === e.code);
      return {
        id: e.code,
        code: e.code,
        name: e.name,
        operator: a.operator === '/' ? '/' : '*',
        cashAccount: a.cashAccount ?? '',
        bankAccount: a.bankAccount ?? '',
        readingVi: a.readingVi ?? {},
        readingEn: a.readingEn ?? {},
        denominations: ((a.denominations as { value: number; note: string }[]) ?? []).map((d, i) => ({ id: `d${i + 1}`, ...d })),
        // Đồng tiền hạch toán luôn có tỷ giá 1, không lưu.
        rates:
          e.code === BASE
            ? [{ id: 'VND', buy: 1, sell: 1, effectiveDate: '2000-01-01', updatedAt: '', note: '' }]
            : own.map((r) => ({ id: `${r.currencyCode}-${r.effectiveDate}`, buy: r.buyRate, sell: r.sellRate, effectiveDate: r.effectiveDate, updatedAt: r.updatedAt.toISOString(), note: r.note ?? '' })),
        isActive: e.isActive,
      };
    });
  }

  list() {
    return this.load(this.db);
  }

  private async assertAccounts(trx: Trx, input: CurrencyInput) {
    const codes = [input.cashAccount, input.bankAccount].filter(Boolean);
    if (!codes.length) return;
    const found = new Set((await trx.selectFrom('account').select('accountNo').where('accountNo', 'in', codes).execute()).map((r) => r.accountNo));
    const missing = codes.filter((c) => !found.has(c));
    if (missing.length) throw badRequest(`Tài khoản không có trong hệ thống tài khoản: ${missing.join(', ')}.`);
  }

  private attrs(input: CurrencyInput) {
    return JSON.stringify({
      operator: input.operator,
      cashAccount: input.cashAccount,
      bankAccount: input.bankAccount,
      readingVi: input.readingVi,
      readingEn: input.readingEn,
      denominations: input.denominations.map((d) => ({ value: d.value, note: d.note })),
    });
  }

  private async saveRates(trx: Trx, input: CurrencyInput) {
    await trx.deleteFrom('exchangeRate').where('currencyCode', '=', input.code).execute();
    if (input.code === BASE || input.rates.length === 0) return;
    const dates = input.rates.map((r) => r.effectiveDate);
    if (new Set(dates).size !== dates.length) throw badRequest('Có hai dòng tỷ giá cùng ngày hiệu lực.');
    await trx.insertInto('exchangeRate').values(input.rates.map((r) => ({ currencyCode: input.code, effectiveDate: r.effectiveDate, buyRate: r.buy, sellRate: r.sell, note: r.note || null }))).execute();
  }

  async create(input: CurrencyInput, actor: Actor) {
    this.can(actor);
    return this.db.transaction().execute(async (trx) => {
      if (await trx.selectFrom('catalogEntry').select('code').where('kind', '=', 'CURRENCY').where('code', '=', input.code).executeTakeFirst()) throw conflict(`Mã loại tiền "${input.code}" đã tồn tại.`);
      await this.assertAccounts(trx, input);
      await trx.insertInto('catalogEntry').values({ kind: 'CURRENCY', code: input.code, name: input.name, isActive: input.isActive, attrs: this.attrs(input) }).execute();
      await this.saveRates(trx, input);
      await this.audit.record(auditActorOf(actor), { object: 'Loại tiền', action: 'add', reference: `${input.code} - ${input.name}` }, trx);
      return (await this.load(trx, input.code))[0]!;
    });
  }

  async update(id: string, input: CurrencyInput, actor: Actor) {
    this.can(actor);
    return this.db.transaction().execute(async (trx) => {
      const [before] = await this.load(trx, id);
      if (!before) throw notFound('Không tìm thấy loại tiền.');
      if (input.code !== id) throw badRequest('Không đổi được mã loại tiền. Hãy thêm loại tiền mới.');
      if (id === BASE && !input.isActive) throw badRequest('Không ngừng theo dõi được đồng tiền hạch toán VND.');
      await this.assertAccounts(trx, input);
      await trx.updateTable('catalogEntry').set({ name: input.name, isActive: input.isActive, attrs: this.attrs(input) }).where('kind', '=', 'CURRENCY').where('code', '=', id).execute();
      await this.saveRates(trx, input);
      const after = (await this.load(trx, id))[0]!;
      const lines: string[] = [];
      if (before.name !== after.name) lines.push(`- Tên: ${before.name} → ${after.name}`);
      if (before.isActive !== after.isActive) lines.push(`- Trạng thái: ${before.isActive ? 'Đang theo dõi' : 'Ngừng theo dõi'} → ${after.isActive ? 'Đang theo dõi' : 'Ngừng theo dõi'}`);
      if (JSON.stringify(before.rates.map((r) => [r.buy, r.sell, r.effectiveDate])) !== JSON.stringify(after.rates.map((r) => [r.buy, r.sell, r.effectiveDate]))) lines.push('- Đã sửa bảng tỷ giá.');
      await this.audit.record(auditActorOf(actor), { object: 'Loại tiền', action: 'edit', reference: `${after.code} - ${after.name}`, detail: lines.join('\n') || undefined }, trx);
      return after;
    });
  }

  async setActive(id: string, isActive: boolean, actor: Actor) {
    this.can(actor);
    await this.db.transaction().execute(async (trx) => {
      const [before] = await this.load(trx, id);
      if (!before) throw notFound('Không tìm thấy loại tiền.');
      if (id === BASE && !isActive) throw badRequest('Không ngừng theo dõi được đồng tiền hạch toán VND.');
      if (before.isActive === isActive) return;
      await trx.updateTable('catalogEntry').set({ isActive }).where('kind', '=', 'CURRENCY').where('code', '=', id).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Loại tiền', action: 'edit', reference: `${before.code} - ${before.name}`, detail: `- Trạng thái: ${before.isActive ? 'Đang theo dõi' : 'Ngừng theo dõi'} → ${isActive ? 'Đang theo dõi' : 'Ngừng theo dõi'}` }, trx);
    });
  }

  private columns() {
    this.usageColumns ??= sql<{ table: string; column: string }>`
      SELECT c.table_name AS "table", c.column_name AS "column"
      FROM information_schema.columns c
      JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
      WHERE c.table_schema = current_schema() AND t.table_type = 'BASE TABLE' AND c.column_name = 'currency_code' AND c.table_name <> 'exchange_rate'`
      .execute(this.db)
      .then((r) => r.rows);
    return this.usageColumns;
  }

  async remove(id: string, actor: Actor) {
    this.can(actor);
    await this.db.transaction().execute(async (trx) => {
      const [row] = await this.load(trx, id);
      if (!row) throw notFound('Không tìm thấy loại tiền.');
      if (id === BASE) throw badRequest('Không xóa được đồng tiền hạch toán VND.');
      for (const { table, column } of await this.columns()) {
        const hit = await sql`SELECT 1 FROM ${sql.table(table)} WHERE ${sql.ref(column)} = ${id} LIMIT 1`.execute(trx);
        if (hit.rows.length) throw conflict('Loại tiền đã có chứng từ, không thể xóa. Hãy tích "Ngừng theo dõi".');
      }
      await trx.deleteFrom('exchangeRate').where('currencyCode', '=', id).execute();
      await trx.deleteFrom('catalogEntry').where('kind', '=', 'CURRENCY').where('code', '=', id).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Loại tiền', action: 'delete', reference: `${row.code} - ${row.name}` }, trx);
    });
  }
}
