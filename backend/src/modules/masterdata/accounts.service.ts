import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { levelOf } from '@foodland/shared';
import { changed } from '@/common/audit-diff';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, forbidden, notFound } from '@/common/errors';
import { isReferenced } from '@/common/references';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { AccountListsService } from '../settings/account-lists.service';

const level = z.enum(['warn', 'required']).nullable();
export const accountSchema = z.object({
  code: z.string().trim().min(1, 'Nhập số tài khoản.').max(20, 'Số tài khoản tối đa 20 ký tự.'),
  name: z.string().trim().min(1, 'Nhập tên tài khoản.').max(255),
  parentId: z.string().trim().min(1).nullable().default(null),
  isActive: z.boolean().default(true),
  description: z.string().trim().max(500).default(''),
  nameEn: z.string().trim().max(255).default(''),
  nameZh: z.string().trim().max(255).default(''),
  nameKo: z.string().trim().max(255).default(''),
  nature: z.enum(['debit', 'credit', 'both', 'none']).default('debit'),
  foreignCurrency: z.boolean().default(false),
  trackObject: z.boolean().default(false),
  objectKind: z.enum(['vendor', 'customer', 'employee']).default('customer'),
  trackBankAccount: z.boolean().default(false),
  tracking: z.record(z.string(), level).default({}),
});
export type AccountInput = z.infer<typeof accountSchema>;

const PROFILE = ['nameEn', 'nameZh', 'nameKo', 'nature', 'foreignCurrency', 'trackObject', 'objectKind', 'trackBankAccount', 'tracking'] as const;

interface AccountRow {
  accountNo: string;
  accountName: string;
  parentNo: string | null;
  isActive: boolean;
  description: string | null;
  profile: unknown;
}
const toDto = (row: AccountRow) => {
  const p = (row.profile ?? {}) as Record<string, unknown>;
  return {
    id: row.accountNo,
    code: row.accountNo,
    name: row.accountName,
    parentId: row.parentNo,
    isActive: row.isActive,
    description: row.description ?? '',
    nameEn: p.nameEn ?? '',
    nameZh: p.nameZh ?? '',
    nameKo: p.nameKo ?? '',
    nature: p.nature ?? 'debit',
    foreignCurrency: p.foreignCurrency === true,
    trackObject: p.trackObject === true,
    objectKind: p.objectKind ?? 'customer',
    trackBankAccount: p.trackBankAccount === true,
    tracking: p.tracking ?? {},
  };
};

/** Hệ thống tài khoản. id = số tài khoản (các bảng khác chỉ lưu số tài khoản). */
@Injectable()
export class AccountsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
    private readonly lists: AccountListsService,
  ) {}

  async list() {
    const rows = await this.db.selectFrom('account').selectAll().orderBy('accountNo').execute();
    return rows.map(toDto);
  }

  private can(actor: Actor) {
    if (levelOf(actor.role, 'accounting') !== 'full') throw forbidden();
  }

  private async get(db: Db | import('kysely').Transaction<import('@/db/schema').DB>, code: string) {
    const row = await db.selectFrom('account').selectAll().where('accountNo', '=', code).executeTakeFirst();
    if (!row) throw notFound('Không tìm thấy tài khoản.');
    return row;
  }

  private async checkParent(db: Db | import('kysely').Transaction<import('@/db/schema').DB>, parent: string | null, self?: string) {
    let current = parent;
    const seen = new Set<string>();
    while (current) {
      if (current === self) throw badRequest('Không thể đặt tài khoản vào chính nó hoặc tài khoản con của nó.');
      if (seen.has(current)) break;
      seen.add(current);
      const row = await db.selectFrom('account').select('parentNo').where('accountNo', '=', current).executeTakeFirst();
      if (!row) throw badRequest('Tài khoản tổng hợp không còn tồn tại.');
      current = row.parentNo;
    }
  }

  private values(input: AccountInput) {
    const profile: Record<string, unknown> = {};
    for (const key of PROFILE) profile[key] = input[key];
    return { accountName: input.name, parentNo: input.parentId, isActive: input.isActive, description: input.description || null, profile: JSON.stringify(profile) };
  }

  async create(input: AccountInput, actor: Actor) {
    this.can(actor);
    return this.db.transaction().execute(async (trx) => {
      if (await trx.selectFrom('account').select('accountNo').where('accountNo', '=', input.code).executeTakeFirst()) throw conflict(`Số tài khoản "${input.code}" đã tồn tại.`);
      await this.checkParent(trx, input.parentId);
      const row = await trx.insertInto('account').values({ accountNo: input.code, ...this.values(input) }).returningAll().executeTakeFirstOrThrow();
      await this.audit.record(auditActorOf(actor), { object: 'Hệ thống tài khoản', action: 'add', reference: `${row.accountNo} - ${row.accountName}` }, trx);
      return toDto(row);
    });
  }

  async update(code: string, input: AccountInput, actor: Actor) {
    this.can(actor);
    return this.db.transaction().execute(async (trx) => {
      const before = await this.get(trx, code);
      await this.checkParent(trx, input.parentId, code);
      if (input.code !== code) {
        if (await trx.selectFrom('account').select('accountNo').where('accountNo', '=', input.code).executeTakeFirst()) throw conflict(`Số tài khoản "${input.code}" đã tồn tại.`);
        // Số tài khoản là khóa ngoại ở nhiều bảng (vật tư, kho, sổ...) nên chỉ đổi khi chưa ai dùng.
        if ((await isReferenced(trx, 'account', code)) || (await this.lists.usesAccount(trx, code))) throw badRequest('Tài khoản đang được sử dụng, không đổi số được.');
        if ((await trx.selectFrom('account').select('accountNo').where('parentNo', '=', code).executeTakeFirst())) throw badRequest('Tài khoản đang có tài khoản con, không đổi số được.');
        await trx.insertInto('account').values({ accountNo: input.code, ...this.values(input) }).execute();
        await trx.deleteFrom('account').where('accountNo', '=', code).execute();
      } else {
        await trx.updateTable('account').set(this.values(input)).where('accountNo', '=', code).execute();
      }
      const after = await this.get(trx, input.code);
      const lines: string[] = [];
      if (before.accountNo !== after.accountNo) lines.push(changed('Số tài khoản', before.accountNo, after.accountNo));
      if (before.accountName !== after.accountName) lines.push(changed('Tên', before.accountName, after.accountName));
      if (before.parentNo !== after.parentNo) lines.push(changed('TK tổng hợp', before.parentNo, after.parentNo));
      if (before.isActive !== after.isActive) lines.push(changed('Trạng thái', before.isActive ? 'Đang theo dõi' : 'Ngừng theo dõi', after.isActive ? 'Đang theo dõi' : 'Ngừng theo dõi'));
      if (JSON.stringify(before.profile) !== JSON.stringify(after.profile)) lines.push('Đã sửa thuộc tính tài khoản (tính chất, theo dõi chi tiết...).');
      if (lines.length) await this.audit.record(auditActorOf(actor), { object: 'Hệ thống tài khoản', action: 'edit', reference: `${after.accountNo} - ${after.accountName}`, detail: lines.map((l) => `- ${l}`).join('\n') }, trx);
      return toDto(after);
    });
  }

  async setActive(code: string, isActive: boolean, actor: Actor) {
    this.can(actor);
    await this.db.transaction().execute(async (trx) => {
      const before = await this.get(trx, code);
      if (before.isActive === isActive) return;
      await trx.updateTable('account').set({ isActive }).where('accountNo', '=', code).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Hệ thống tài khoản', action: 'edit', reference: `${before.accountNo} - ${before.accountName}`, detail: `- ${changed('Trạng thái', before.isActive ? 'Đang theo dõi' : 'Ngừng theo dõi', isActive ? 'Đang theo dõi' : 'Ngừng theo dõi')}` }, trx);
    });
  }

  async remove(code: string, actor: Actor) {
    this.can(actor);
    await this.db.transaction().execute(async (trx) => {
      const row = await this.get(trx, code);
      if (await trx.selectFrom('account').select('accountNo').where('parentNo', '=', code).executeTakeFirst()) throw conflict('Tài khoản đang có tài khoản con, không thể xóa.');
      if ((await isReferenced(trx, 'account', code)) || (await this.lists.usesAccount(trx, code))) throw conflict('Tài khoản đang được sử dụng, không thể xóa. Hãy tích "Ngừng theo dõi".');
      await trx.deleteFrom('account').where('accountNo', '=', code).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Hệ thống tài khoản', action: 'delete', reference: `${row.accountNo} - ${row.accountName}` }, trx);
    });
  }
}
