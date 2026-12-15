import { Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import type { DB } from '@/db/schema';
import { z } from 'zod';
import { levelOf } from '@foodland/shared';
import { changed } from '@/common/audit-diff';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, forbidden, notFound } from '@/common/errors';
import { isReferenced } from '@/common/references';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import { auditActorOf, AuditService } from '../audit/audit.service';

/** Tài khoản ngân hàng mặc định cho tài khoản kế toán tiền gửi (TK 1121). */
const BANK_ACCOUNT_NO = '1121';

type Trx = Transaction<DB>;

export const bankAccountSchema = z.object({
  accountNumber: z.string().trim().min(1, 'Nhập số tài khoản.').max(50, 'Số tài khoản tối đa 50 ký tự.'),
  bankId: z.string().trim().min(1, 'Chọn ngân hàng.').max(50),
  branch: z.string().trim().max(255).default(''),
  province: z.string().trim().max(100).default(''),
  branchAddress: z.string().trim().max(500).default(''),
  holder: z.string().trim().max(255).default(''),
  defaultFor: z.string().trim().max(50).default(''),
  description: z.string().trim().max(500).default(''),
  isActive: z.boolean().default(true),
});
export type BankAccountInput = z.infer<typeof bankAccountSchema>;

@Injectable()
export class BankAccountsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  private can(actor: Actor) {
    if (levelOf(actor.role, 'accounting') !== 'full') throw forbidden();
  }

  /** Tên ngân hàng lấy từ danh mục Ngân hàng nên đổi tên ở đó thì tài khoản đổi theo. */
  private async rows(ids?: string[], db: Db | Trx = this.db) {
    let query = db
      .selectFrom('fundAccount as f')
      .leftJoin('catalogEntry as b', (join) => join.on('b.kind', '=', 'BANK').on(sql<boolean>`b.code = f.profile->>'bankId'`))
      .selectAll('f')
      .select('b.name as bankFullName')
      .where('f.fundType', '=', 'BANK');
    if (ids) query = query.where('f.fundId', 'in', ids);
    return query.orderBy('f.bankAccountNumber').execute();
  }

  private toDto(row: Awaited<ReturnType<BankAccountsService['rows']>>[number]) {
    const p = (row.profile ?? {}) as Record<string, string>;
    return {
      id: row.fundId,
      accountNumber: row.bankAccountNumber ?? '',
      bankId: p.bankId ?? '',
      bankName: row.bankFullName ?? row.bankName ?? '',
      branch: row.bankBranch ?? '',
      province: p.province ?? '',
      branchAddress: p.branchAddress ?? '',
      holder: p.holder ?? '',
      defaultFor: p.defaultFor ?? '',
      description: p.description ?? '',
      isActive: row.isActive,
    };
  }

  async list() {
    return (await this.rows()).map((r) => this.toDto(r));
  }

  private async one(id: string) {
    const [row] = /^\d+$/.test(id) ? await this.rows([id]) : [];
    if (!row) throw notFound('Không tìm thấy tài khoản ngân hàng.');
    return row;
  }

  private async values(input: BankAccountInput) {
    const bank = await this.db.selectFrom('catalogEntry').select('name').where('kind', '=', 'BANK').where('code', '=', input.bankId).executeTakeFirst();
    if (!bank) throw badRequest('Ngân hàng không còn tồn tại trong danh mục.');
    return {
      fundCode: `BANK-${input.accountNumber}`.slice(0, 50),
      fundName: `${bank.name} - ${input.accountNumber}`.slice(0, 255),
      accountNo: BANK_ACCOUNT_NO,
      bankAccountNumber: input.accountNumber,
      bankName: bank.name,
      bankBranch: input.branch || null,
      isActive: input.isActive,
      profile: JSON.stringify({ bankId: input.bankId, province: input.province, branchAddress: input.branchAddress, holder: input.holder, defaultFor: input.defaultFor, description: input.description }),
    };
  }

  private async assertUnique(accountNumber: string, exceptId?: string) {
    let q = this.db.selectFrom('fundAccount').select('fundId').where((eb) => eb(eb.fn('lower', ['bankAccountNumber']), '=', accountNumber.toLocaleLowerCase('vi')));
    if (exceptId) q = q.where('fundId', '<>', exceptId);
    if (await q.executeTakeFirst()) throw conflict(`Số tài khoản "${accountNumber}" đã tồn tại.`);
  }

  async create(input: BankAccountInput, actor: Actor) {
    this.can(actor);
    await this.assertUnique(input.accountNumber);
    const values = await this.values(input);
    return this.db.transaction().execute(async (trx) => {
      const { fundId } = await trx.insertInto('fundAccount').values({ fundType: 'BANK', ...values }).returning('fundId').executeTakeFirstOrThrow();
      await this.audit.record(auditActorOf(actor), { object: 'Tài khoản ngân hàng', action: 'add', reference: `${input.accountNumber} - ${values.bankName}` }, trx);
      return this.toDto((await this.rows([fundId], trx))[0]!);
    });
  }

  async update(id: string, input: BankAccountInput, actor: Actor) {
    this.can(actor);
    const before = this.toDto(await this.one(id));
    await this.assertUnique(input.accountNumber, id);
    const values = await this.values(input);
    return this.db.transaction().execute(async (trx) => {
      await trx.updateTable('fundAccount').set(values).where('fundId', '=', id).execute();
      const after = this.toDto((await this.rows([id], trx))[0]!);
      const labels: Record<string, string> = { accountNumber: 'Số tài khoản', bankName: 'Ngân hàng', branch: 'Chi nhánh', province: 'Tỉnh/TP', holder: 'Chủ tài khoản', defaultFor: 'Ngầm định khi', description: 'Diễn giải' };
      const a = before as Record<string, unknown>;
      const b = after as Record<string, unknown>;
      const detail = Object.keys(labels).filter((k) => String(a[k] ?? '') !== String(b[k] ?? '')).map((k) => `- ${changed(labels[k]!, a[k], b[k])}`).join('\n');
      if (detail) await this.audit.record(auditActorOf(actor), { object: 'Tài khoản ngân hàng', action: 'edit', reference: `${after.accountNumber} - ${after.bankName}`, detail }, trx);
      return after;
    });
  }

  async setActive(id: string, isActive: boolean, actor: Actor) {
    this.can(actor);
    const row = await this.one(id);
    if (row.isActive === isActive) return;
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('fundAccount').set({ isActive }).where('fundId', '=', id).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Tài khoản ngân hàng', action: 'edit', reference: row.bankAccountNumber ?? '', detail: `- Trạng thái: ${row.isActive ? 'Đang theo dõi' : 'Ngừng theo dõi'} → ${isActive ? 'Đang theo dõi' : 'Ngừng theo dõi'}` }, trx);
    });
  }

  /** Không xóa tài khoản đã có phiếu tiền gửi, chuyển tiền nội bộ hoặc số dư ban đầu. */
  async remove(id: string, actor: Actor) {
    this.can(actor);
    const row = await this.one(id);
    await this.db.transaction().execute(async (trx) => {
      if (await isReferenced(trx, 'fund_account', id)) throw conflict('Tài khoản đã có chứng từ, không thể xóa. Hãy tích "Ngừng theo dõi".');
      await trx.deleteFrom('fundAccount').where('fundId', '=', id).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Tài khoản ngân hàng', action: 'delete', reference: row.bankAccountNumber ?? '' }, trx);
    });
  }
}
