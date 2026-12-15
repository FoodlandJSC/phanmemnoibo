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
type Rec = { id: string } & Record<string, unknown>;

interface ListSpec {
  slug: string;
  /** Khóa trong app_setting; giá trị là mảng JSON các bản ghi có `id`. */
  key: string;
  label: string;
  /** Tiền tố id; id mới = tiền tố + chuỗi ngẫu nhiên. */
  prefix: string;
  schema: z.ZodType<Record<string, unknown>>;
  /** Mô tả bản ghi để ghi nhật ký. */
  reference: (r: Record<string, unknown>) => string;
  /** Các số tài khoản bản ghi nhắc tới (để kiểm tra có thật và chặn xóa tài khoản đang dùng). */
  accountsOf: (r: Record<string, unknown>) => string[];
  /** Luật riêng; ném lỗi bằng badRequest hoặc conflict. */
  validate: (input: Record<string, unknown>, others: Rec[]) => void;
  sort?: (a: Rec, b: Rec) => number;
}

const text = (message: string) => z.string().trim().min(1, message).max(255);
const account = z.string().trim().max(20);

const defaultAccountSpec: ListSpec = {
  slug: 'default-accounts',
  key: 'list:default-accounts',
  label: 'Tài khoản ngầm định',
  prefix: 'da',
  schema: z.object({
    name: text('Nhập tên loại chứng từ.'),
    details: z.array(z.object({ id: z.string().optional(), column: text('Mỗi dòng chi tiết cần có tên cột.'), filterAccounts: z.array(account).default([]), defaultAccount: account.default('') })).default([]),
  }),
  reference: (r) => String(r.name),
  accountsOf: (r) => (r.details as { filterAccounts: string[]; defaultAccount: string }[]).flatMap((d) => [...d.filterAccounts, d.defaultAccount].filter(Boolean)),
  validate: (input, others) => {
    const name = String(input.name).toLocaleLowerCase('vi');
    if (others.some((o) => String(o.name).toLocaleLowerCase('vi') === name)) throw conflict(`Loại chứng từ "${input.name}" đã tồn tại.`);
    for (const d of input.details as { column: string; filterAccounts: string[]; defaultAccount: string }[]) {
      if (d.defaultAccount && d.filterAccounts.length > 0 && !d.filterAccounts.includes(d.defaultAccount)) {
        throw badRequest(`TK ngầm định "${d.defaultAccount}" của cột "${d.column}" không nằm trong danh sách lọc tài khoản.`);
      }
    }
  },
};

const closingAccountSpec: ListSpec = {
  slug: 'closing-accounts',
  key: 'list:closing-accounts',
  label: 'Tài khoản kết chuyển',
  prefix: 'cl',
  schema: z.object({
    code: text('Nhập mã kết chuyển.'),
    type: z.enum(['production', 'businessResult']),
    fromAccount: z.string().trim().min(1, 'Chọn tài khoản kết chuyển từ.').max(20),
    toAccount: z.string().trim().min(1, 'Chọn tài khoản kết chuyển đến.').max(20),
    order: z.number({ error: 'Thứ tự kết chuyển phải là số.' }).gt(0, 'Thứ tự kết chuyển phải lớn hơn 0.'),
    side: z.enum(['debit', 'credit', 'both', '']).default(''),
    description: z.string().trim().max(500).default(''),
    isActive: z.boolean().default(true),
  }),
  reference: (r) => String(r.code),
  accountsOf: (r) => [String(r.fromAccount), String(r.toAccount)],
  validate: (input, others) => {
    const code = String(input.code).toLocaleLowerCase('vi');
    if (others.some((o) => String(o.code).toLocaleLowerCase('vi') === code)) throw conflict(`Mã kết chuyển "${input.code}" đã tồn tại.`);
    if (input.fromAccount === input.toAccount) throw badRequest('Tài khoản kết chuyển từ và đến phải khác nhau.');
  },
  sort: (a, b) => {
    const key = (c: Rec) => `${c.type === 'businessResult' ? '0' : '1'}${String(c.order).padStart(6, '0')}${c.code}`;
    return key(a).localeCompare(key(b));
  },
};

const autoPostingSpec: ListSpec = {
  slug: 'auto-postings',
  key: 'list:auto-postings',
  label: 'Định khoản tự động',
  prefix: 'ap',
  schema: z.object({
    docType: z.enum(['cashReceipt', 'cashPayment', 'bankReceipt', 'bankPayment', 'other', 'advanceSettlement'], { error: 'Chọn loại chứng từ.' }),
    name: text('Nhập tên định khoản.'),
    debitAccount: account.default(''),
    creditAccount: account.default(''),
  }),
  reference: (r) => String(r.name),
  accountsOf: (r) => [String(r.debitAccount), String(r.creditAccount)].filter(Boolean),
  validate: (input, others) => {
    const name = String(input.name).toLocaleLowerCase('vi');
    if (others.some((o) => o.docType === input.docType && String(o.name).toLocaleLowerCase('vi') === name)) throw conflict(`Định khoản "${input.name}" đã có ở loại chứng từ này.`);
  },
};

const SPECS = [defaultAccountSpec, closingAccountSpec, autoPostingSpec];

/**
 * Ba danh sách cấu hình tài khoản. Mỗi danh sách là một mảng JSON trong app_setting (số lượng nhỏ, ít người sửa),
 * nên mỗi lần sửa khóa dòng cấu hình để hai người không ghi đè nhau.
 */
@Injectable()
export class AccountListsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  private spec(slug: string) {
    const spec = SPECS.find((s) => s.slug === slug);
    if (!spec) throw notFound('Không có danh sách này.');
    return spec;
  }

  private can(actor: Actor) {
    if (levelOf(actor.role, 'accounting') !== 'full') throw forbidden();
  }

  private async read(db: Db | Trx, key: string, lock = false): Promise<Rec[]> {
    let query = db.selectFrom('appSetting').select('settingValue').where('settingKey', '=', key);
    if (lock) query = query.forUpdate();
    const row = await query.executeTakeFirst();
    return (row?.settingValue as Rec[] | undefined) ?? [];
  }

  private async write(trx: Trx, key: string, rows: Rec[]) {
    await trx
      .insertInto('appSetting')
      .values({ settingKey: key, settingValue: JSON.stringify(rows) })
      .onConflict((oc) => oc.column('settingKey').doUpdateSet({ settingValue: JSON.stringify(rows), updatedAt: new Date() }))
      .execute();
  }

  async list(slug: string) {
    const spec = this.spec(slug);
    const rows = await this.read(this.db, spec.key);
    return spec.sort ? [...rows].sort(spec.sort) : rows;
  }

  private parse(spec: ListSpec, body: unknown) {
    const result = spec.schema.safeParse(body);
    if (!result.success) throw badRequest(result.error.issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)).join('\n'));
    return result.data;
  }

  private async assertAccounts(trx: Trx, spec: ListSpec, input: Record<string, unknown>) {
    const codes = [...new Set(spec.accountsOf(input))];
    if (codes.length === 0) return;
    const found = new Set((await trx.selectFrom('account').select('accountNo').where('accountNo', 'in', codes).execute()).map((r) => r.accountNo));
    const missing = codes.filter((c) => !found.has(c));
    if (missing.length) throw badRequest(`Tài khoản không có trong hệ thống tài khoản: ${missing.join(', ')}.`);
  }

  private newId(prefix: string) {
    return `${prefix}-${globalThis.crypto.randomUUID().slice(0, 8)}`;
  }

  async create(slug: string, body: unknown, actor: Actor) {
    const spec = this.spec(slug);
    this.can(actor);
    const input = this.parse(spec, body);
    return this.db.transaction().execute(async (trx) => {
      const rows = await this.read(trx, spec.key, true);
      spec.validate(input, rows);
      await this.assertAccounts(trx, spec, input);
      const created = this.withIds(spec, { ...input, id: this.newId(spec.prefix) });
      await this.write(trx, spec.key, [...rows, created]);
      await this.audit.record(auditActorOf(actor), { object: spec.label, action: 'add', reference: spec.reference(created) }, trx);
      return created;
    });
  }

  /** Dòng chi tiết bên trong bản ghi cũng cần id (FE dùng làm khóa). */
  private withIds(spec: ListSpec, record: Rec): Rec {
    if (spec.slug !== 'default-accounts') return record;
    const details = (record.details as { id?: string }[]).map((d) => ({ ...d, id: d.id || this.newId('dd') }));
    return { ...record, details };
  }

  async update(slug: string, id: string, body: unknown, actor: Actor) {
    const spec = this.spec(slug);
    this.can(actor);
    const input = this.parse(spec, body);
    return this.db.transaction().execute(async (trx) => {
      const rows = await this.read(trx, spec.key, true);
      const current = rows.find((r) => r.id === id);
      if (!current) throw notFound(`Không tìm thấy ${spec.label.toLocaleLowerCase('vi')}.`);
      spec.validate(input, rows.filter((r) => r.id !== id));
      await this.assertAccounts(trx, spec, input);
      const updated = this.withIds(spec, { ...input, id });
      await this.write(trx, spec.key, rows.map((r) => (r.id === id ? updated : r)));
      await this.audit.record(auditActorOf(actor), { object: spec.label, action: 'edit', reference: spec.reference(updated) }, trx);
      return updated;
    });
  }

  async setActive(slug: string, id: string, isActive: boolean, actor: Actor) {
    const spec = this.spec(slug);
    this.can(actor);
    if (spec.slug !== 'closing-accounts') throw badRequest('Danh sách này không có "Ngừng theo dõi".');
    await this.db.transaction().execute(async (trx) => {
      const rows = await this.read(trx, spec.key, true);
      const current = rows.find((r) => r.id === id);
      if (!current) throw notFound('Không tìm thấy tài khoản kết chuyển.');
      await this.write(trx, spec.key, rows.map((r) => (r.id === id ? { ...r, isActive } : r)));
      await this.audit.record(auditActorOf(actor), { object: spec.label, action: 'edit', reference: spec.reference(current), detail: `- Trạng thái: ${current.isActive ? 'Đang theo dõi' : 'Ngừng theo dõi'} → ${isActive ? 'Đang theo dõi' : 'Ngừng theo dõi'}` }, trx);
    });
  }

  async remove(slug: string, id: string, actor: Actor) {
    const spec = this.spec(slug);
    this.can(actor);
    await this.db.transaction().execute(async (trx) => {
      const rows = await this.read(trx, spec.key, true);
      const current = rows.find((r) => r.id === id);
      if (!current) throw notFound(`Không tìm thấy ${spec.label.toLocaleLowerCase('vi')}.`);
      await this.write(trx, spec.key, rows.filter((r) => r.id !== id));
      await this.audit.record(auditActorOf(actor), { object: spec.label, action: 'delete', reference: spec.reference(current) }, trx);
    });
  }

  /** Số tài khoản có đang được dùng trong ba danh sách này không (để chặn xóa, đổi số tài khoản). */
  async usesAccount(db: Db | Trx, code: string): Promise<boolean> {
    for (const spec of SPECS) {
      if ((await this.read(db, spec.key)).some((r) => spec.accountsOf(r).includes(code))) return true;
    }
    return false;
  }
}
