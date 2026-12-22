import { Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { canonicalProvince, guessProvince, levelOf, regionOfProvince, type FunctionKey } from '@foodland/shared';
import { changed } from '@/common/audit-diff';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, forbidden, notFound } from '@/common/errors';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import type { DB } from '@/db/schema';
import { ownCustomersOf } from '@/common/ownership';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { PERSONAL_FIELDS, toColumns, toObject, type AssignCustomersInput, type ObjectInput, type ObjectRow } from './objects.mapper';

type Trx = Transaction<DB>;
export type ObjectRole = 'customer' | 'vendor' | 'employee';

const ROLE_FN: Record<ObjectRole, FunctionKey> = { customer: 'customers', vendor: 'vendors', employee: 'employees' };
const ROLE_LABEL: Record<ObjectRole, string> = { customer: 'Khách hàng', vendor: 'Nhà cung cấp', employee: 'Nhân viên' };
const ROLE_NOUN: Record<ObjectRole, string> = { customer: 'khách hàng', vendor: 'nhà cung cấp', employee: 'nhân viên' };
const ROLE_FLAG = { customer: 'isCustomer', vendor: 'isVendor', employee: 'isEmployee' } as const;
const CODE_PREFIX: Record<ObjectRole, string> = { customer: 'KH', vendor: 'NCC', employee: 'NV' };

const rolesOf = (o: { isCustomer: boolean; isVendor: boolean; isEmployee: boolean }): ObjectRole[] =>
  (['customer', 'vendor', 'employee'] as const).filter((role) => o[ROLE_FLAG[role]]);

interface Reference {
  table: string;
  column: string;
}

@Injectable()
export class ObjectsService {
  private references?: Promise<Reference[]>;

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  /** Mọi người dùng đã đăng nhập đọc được (các trang khác dùng làm ô chọn); lương, CCCD, ngày sinh chỉ trả cho vai trò được xem. */
  async list(actor: Actor) {
    const own = ownCustomersOf(actor);
    let query = this.db.selectFrom('accountObject').selectAll().orderBy('objectCode');
    // Tổ bán chỉ thấy khách hàng do mình phụ trách; nhà cung cấp, nhân viên (không phải khách) vẫn thấy để chọn.
    if (own !== null) query = query.where((eb) => eb.or([eb('isCustomer', '=', false), eb('salesPersonId', '=', own)]));
    const rows = await query.execute();
    return rows.map((row) => toObject(row, actor.role.viewPersonal));
  }

  async listPartners(actor: Actor) {
    const own = ownCustomersOf(actor);
    let query = this.db.selectFrom('accountObject').select(['accountObjectId', 'objectCode', 'objectName', 'address', 'taxCode', 'phone', 'groupCodes']).orderBy('objectCode');
    if (own !== null) query = query.where((eb) => eb.or([eb('isCustomer', '=', false), eb('salesPersonId', '=', own)]));
    const rows = await query.execute();
    return rows.map((r) => ({ id: r.accountObjectId, code: r.objectCode, name: r.objectName, address: r.address ?? '', taxCode: r.taxCode ?? '', phone: r.phone ?? '', groupCodes: r.groupCodes }));
  }

  /** [GIẢ ĐỊNH] Mã tự sinh: KH, NCC hoặc NV + số tiếp theo (3 chữ số); người dùng sửa tay được. */
  async nextCode(role: ObjectRole): Promise<string> {
    const prefix = CODE_PREFIX[role];
    const rows = await this.db.selectFrom('accountObject').select('objectCode').where('objectCode', '~', `^${prefix}[0-9]+$`).execute();
    const max = Math.max(0, ...rows.map((r) => Number(r.objectCode.slice(prefix.length))));
    return `${prefix}${String(max + 1).padStart(3, '0')}`;
  }

  private assertCanWrite(actor: Actor, roles: ObjectRole[]) {
    if (roles.length === 0) throw badRequest('Đối tượng phải là khách hàng, nhà cung cấp hoặc nhân viên.');
    for (const role of roles) if (levelOf(actor.role, ROLE_FN[role]) !== 'full') throw forbidden();
  }

  private async get(db: Db | Trx, id: string): Promise<ObjectRow> {
    if (!/^\d+$/.test(id)) throw notFound('Không tìm thấy đối tượng.');
    const row = await db.selectFrom('accountObject').selectAll().where('accountObjectId', '=', id).executeTakeFirst();
    if (!row) throw notFound('Không tìm thấy đối tượng.');
    return row;
  }

  private async validate(trx: Trx, input: ObjectInput, exceptId?: string) {
    const lower = input.code.toLocaleLowerCase('vi');
    let dup = trx.selectFrom('accountObject').select('accountObjectId').where(sql<boolean>`lower(object_code) = ${lower}`);
    if (exceptId) dup = dup.where('accountObjectId', '<>', exceptId);
    if (await dup.executeTakeFirst()) throw conflict(`Mã "${input.code}" đã tồn tại.`);

    if (input.idCardNo) {
      let card = trx.selectFrom('accountObject').select('accountObjectId').where('idCardNo', '=', input.idCardNo);
      if (exceptId) card = card.where('accountObjectId', '<>', exceptId);
      if (await card.executeTakeFirst()) throw conflict(`Số CMND "${input.idCardNo}" đã có ở đối tượng khác.`);
    }

    const codesOf = async (kind: string, codes: string[]) => {
      if (codes.length === 0) return [] as string[];
      const rows = await trx.selectFrom('catalogEntry').select('code').where('kind', '=', kind).where('code', 'in', codes).execute();
      const found = new Set(rows.map((r) => r.code));
      return codes.filter((c) => !found.has(c));
    };
    const missingGroups = await codesOf('PARTNER_GROUP', input.groupCodes);
    if (missingGroups.length) throw badRequest(`Nhóm không còn tồn tại: ${missingGroups.join(', ')}.`);
    if (input.paymentTerm && (await codesOf('PAYMENT_TERM', [input.paymentTerm])).length) throw badRequest('Điều khoản thanh toán không còn tồn tại.');
    if (input.departmentCode && (await codesOf('DEPARTMENT', [input.departmentCode])).length) throw badRequest('Đơn vị không còn tồn tại.');

    for (const [label, id] of [['NV mua hàng', input.buyerId], ['NV bán hàng', input.salesPersonId]] as const) {
      if (!id) continue;
      const emp = await trx.selectFrom('accountObject').select('isEmployee').where('accountObjectId', '=', id).executeTakeFirst();
      if (!emp?.isEmployee) throw badRequest(`${label} phải là nhân viên đang có trong danh mục.`);
    }
  }

  private foreignReferences(): Promise<Reference[]> {
    this.references ??= sql<Reference>`
      SELECT c.conrelid::regclass::text AS "table", a.attname AS "column"
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
      WHERE c.contype = 'f' AND c.confrelid = 'account_object'::regclass`
      .execute(this.db)
      .then((r) => r.rows);
    return this.references;
  }

  /**
   * Vai trò đã có chứng từ thì không được bỏ hay xóa. Dò mọi khóa ngoại trỏ tới account_object:
   * nhân viên = cột khác `account_object_id`; khách hàng, nhà cung cấp = cột đối tượng, bảng `sales_*`/`quotation*` tính cho khách,
   * `purchase_*` tính cho nhà cung cấp, bảng còn lại (quỹ, kho, số dư...) tính cho cả hai. `[GIẢ ĐỊNH]`
   */
  private async hasDocuments(db: Db | Trx, id: string, role: ObjectRole): Promise<boolean> {
    for (const { table, column } of await this.foreignReferences()) {
      let applies: boolean;
      if (role === 'employee') applies = column !== 'account_object_id' && column !== 'agent_object_id';
      else if (column !== 'account_object_id' && column !== 'agent_object_id') applies = false;
      else if (/^(sales_|quotation)/.test(table)) applies = role === 'customer';
      else if (/^purchase_/.test(table)) applies = role === 'vendor';
      else applies = true;
      if (!applies) continue;
      const hit = await sql`SELECT 1 FROM ${sql.table(table)} WHERE ${sql.ref(column)} = ${id} LIMIT 1`.execute(db);
      if (hit.rows.length > 0) return true;
    }
    return false;
  }

  private columnsFor(input: ObjectInput, current?: ObjectRow, showPersonal = true) {
    const columns = toColumns(input);
    // Người không được xem lương, CCCD, ngày sinh thì không sửa được các trường này: giữ nguyên giá trị đang có.
    if (current && current.isEmployee && !showPersonal) {
      const p = (current.profile ?? {}) as Record<string, unknown>;
      columns.idCardNo = current.idCardNo;
      columns.idCardIssueDate = current.idCardIssueDate;
      columns.idCardIssuePlace = current.idCardIssuePlace;
      columns.birthDate = current.birthDate;
      for (const key of ['agreedSalary', 'salaryCoefficient', 'insuranceSalary'] as const) columns.profile[key] = p[key] ?? 0;
    }
    return { ...columns, profile: JSON.stringify(columns.profile) };
  }

  private describe(o: ObjectRow, showPersonal: boolean): Record<string, string> {
    const dto = toObject(o, showPersonal) as Record<string, unknown>;
    return Object.fromEntries(
      ['code', 'name', 'address', 'taxCode', 'phone', 'email', 'paymentTerm', 'creditDays', 'maxDebtAmount', 'departmentCode', 'jobTitle', 'region', 'province']
        .map((key) => [key, dto[key] === null || dto[key] === undefined ? '' : String(dto[key])])
        .concat([['groupCodes', (o.groupCodes ?? []).join(', ')], ['isActive', o.isActive ? 'Đang theo dõi' : 'Ngừng theo dõi']]),
    );
  }

  private diff(before: ObjectRow, after: ObjectRow): string {
    const labels: Record<string, string> = {
      code: 'Mã', name: 'Tên', address: 'Địa chỉ', taxCode: 'Mã số thuế', phone: 'Điện thoại', email: 'Email', paymentTerm: 'Điều khoản thanh toán',
      creditDays: 'Số ngày được nợ', maxDebtAmount: 'Số nợ tối đa', departmentCode: 'Đơn vị', jobTitle: 'Chức danh', region: 'Vùng miền', province: 'Tỉnh/TP',
      groupCodes: 'Nhóm', isActive: 'Trạng thái',
    };
    // Số liệu nhân sự nhạy cảm (lương, CCCD, ngày sinh): nhật ký chỉ ghi là đã đổi, không ghi giá trị.
    const a = this.describe(before, true);
    const b = this.describe(after, true);
    const lines = Object.keys(labels).filter((k) => a[k] !== b[k]).map((k) => `- ${changed(labels[k]!, a[k], b[k])}`);
    const ap = toObject(before, true) as Record<string, unknown>;
    const bp = toObject(after, true) as Record<string, unknown>;
    if (PERSONAL_FIELDS.some((k) => String(ap[k] ?? '') !== String(bp[k] ?? ''))) lines.push('- Đã sửa thông tin nhân sự (lương, CCCD, ngày sinh).');
    const roles = (o: ObjectRow) => rolesOf(o).map((r) => ROLE_NOUN[r]).join(', ');
    if (roles(before) !== roles(after)) lines.push(`- ${changed('Vai trò', roles(before), roles(after))}`);
    return lines.join('\n');
  }

  private reference(row: ObjectRow) {
    return `${row.objectCode} - ${row.objectName}`;
  }

  private labelOf(roles: ObjectRole[]) {
    return ROLE_LABEL[roles[0] ?? 'customer'];
  }

  /** Thêm hoặc sửa một đối tượng trong giao dịch có sẵn (nhập từ Excel); không ghi nhật ký từng dòng. */
  async write(trx: Trx, input: ObjectInput, actor: Actor, current?: ObjectRow) {
    this.assertCanWrite(actor, [...new Set([...(current ? rolesOf(current) : []), ...rolesOf(input)])]);
    await this.validate(trx, input, current?.accountObjectId);
    if (!current) await trx.insertInto('accountObject').values(this.columnsFor(input)).execute();
    else await trx.updateTable('accountObject').set(this.columnsFor(input, current, actor.role.viewPersonal)).where('accountObjectId', '=', current.accountObjectId).execute();
  }

  /**
   * Tổ bán: khách mới thêm thì do chính người thêm chăm (nhân viên phụ trách là nhân viên gắn với tài khoản, không chọn được),
   * và chỉ sửa, xóa được khách của mình. Vai trò khác nhập tự do.
   */
  private async scopeCustomer(input: ObjectInput, actor: Actor, current?: ObjectRow): Promise<ObjectInput> {
    const own = ownCustomersOf(actor);
    if (own === null) return input;
    if (current?.isCustomer && String(current.salesPersonId ?? '') !== own) throw notFound('Không tìm thấy đối tượng.');
    if (!input.isCustomer) return input;
    if (own === '0') throw badRequest('Tài khoản chưa gắn với nhân viên nên chưa thêm hoặc sửa được khách hàng. Nhờ quản trị gắn nhân viên cho tài khoản.');
    return { ...input, salesPersonId: own };
  }

  /**
   * `[XÁC NHẬN 21/12/2026]` Khách hàng bắt buộc có Tỉnh/TP. Chưa chọn thì lấy từ dòng địa chỉ; không nhận ra thì báo lỗi.
   * Tên tỉnh viết khác ("TP HCM") được đổi về tên chuẩn, và Vùng miền để trống thì tự điền theo tỉnh.
   */
  private withLocation(input: ObjectInput): ObjectInput {
    // [XÁC NHẬN 21/12/2026] Các ô đánh dấu * trên form không được để trống: khách hàng và nhà cung cấp phải có địa chỉ.
    if ((input.isCustomer || input.isVendor) && !input.address.trim()) throw badRequest('Nhập địa chỉ.');
    if (!input.isCustomer) return input;
    const typed = input.province.trim();
    const province = (typed ? (canonicalProvince(typed) ?? typed) : guessProvince(input.address)) ?? '';
    if (!province) throw badRequest('Khách hàng phải có Tỉnh/TP: chọn ở tab Khác hoặc ghi rõ tỉnh trong địa chỉ.');
    return { ...input, province, region: input.region || regionOfProvince(province) || '' };
  }

  async create(raw: ObjectInput, actor: Actor) {
    this.assertCanWrite(actor, rolesOf(raw));
    const input = this.withLocation(await this.scopeCustomer(raw, actor));
    return this.db.transaction().execute(async (trx) => {
      await this.validate(trx, input);
      const row = await trx.insertInto('accountObject').values(this.columnsFor(input)).returningAll().executeTakeFirstOrThrow();
      await this.audit.record(auditActorOf(actor), { object: this.labelOf(rolesOf(row)), action: 'add', reference: this.reference(row) }, trx);
      return toObject(row, actor.role.viewPersonal);
    });
  }

  async update(id: string, raw: ObjectInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const current = await this.get(trx, id);
      const input = this.withLocation(await this.scopeCustomer(raw, actor, current));
      this.assertCanWrite(actor, [...new Set([...rolesOf(current), ...rolesOf(input)])]);
      await this.validate(trx, input, id);
      for (const role of rolesOf(current)) {
        // [GIẢ ĐỊNH] Đã có chứng từ thì không bỏ được vai trò đang đứng tên trên chứng từ.
        if (!input[ROLE_FLAG[role]] && (await this.hasDocuments(trx, id, role))) {
          throw badRequest(`Đối tượng đã phát sinh chứng từ, không bỏ được vai trò ${ROLE_LABEL[role]}.`);
        }
      }
      const row = await trx.updateTable('accountObject').set(this.columnsFor(input, current, actor.role.viewPersonal)).where('accountObjectId', '=', id).returningAll().executeTakeFirstOrThrow();
      const detail = this.diff(current, row);
      if (detail) await this.audit.record(auditActorOf(actor), { object: this.labelOf(rolesOf(row)), action: 'edit', reference: this.reference(row), detail }, trx);
      return toObject(row, actor.role.viewPersonal);
    });
  }

  /**
   * `[XÁC NHẬN 18/12/2026]` Từ trang Nhân viên: nhận thêm khách chưa có người chăm (`add`) hoặc bỏ tích thôi chăm (`remove`, khách về "chưa giao ai").
   * Khách đang do người khác chăm thì không nhận thêm được; muốn đổi thì phải thôi chăm ở người đó hoặc sửa ô "NV bán hàng" của khách.
   */
  async assignCustomers(employeeId: string, { add, remove }: AssignCustomersInput, actor: Actor) {
    if (levelOf(actor.role, 'customers') !== 'full' || ownCustomersOf(actor) !== null) throw forbidden();
    return this.db.transaction().execute(async (trx) => {
      const employee = await trx.selectFrom('accountObject').select(['objectCode', 'objectName']).where('accountObjectId', '=', employeeId).where('isEmployee', '=', true).executeTakeFirst();
      if (!employee) throw notFound('Không tìm thấy nhân viên.');
      const addIds = [...new Set(add)];
      const removeIds = [...new Set(remove)].filter((id) => !addIds.includes(id));
      const rows = addIds.length + removeIds.length
        ? await trx.selectFrom('accountObject').select(['accountObjectId', 'objectCode', 'salesPersonId']).where('isCustomer', '=', true).where('accountObjectId', 'in', [...addIds, ...removeIds]).execute()
        : [];
      const byId = new Map(rows.map((r) => [r.accountObjectId, r]));
      const taken = addIds.map((id) => byId.get(id)).filter((r) => r?.salesPersonId && String(r.salesPersonId) !== employeeId);
      if (taken.length) throw conflict(`Khách ${taken.slice(0, 3).map((r) => r!.objectCode).join(', ')}${taken.length > 3 ? '...' : ''} đã có nhân viên khác chăm sóc.`);
      const toAdd = addIds.filter((id) => byId.has(id) && String(byId.get(id)!.salesPersonId ?? '') !== employeeId);
      const toRemove = removeIds.filter((id) => String(byId.get(id)?.salesPersonId ?? '') === employeeId);
      for (let i = 0; i < toAdd.length; i += 5000) {
        await trx.updateTable('accountObject').set({ salesPersonId: employeeId }).where('accountObjectId', 'in', toAdd.slice(i, i + 5000)).execute();
      }
      for (let i = 0; i < toRemove.length; i += 5000) {
        await trx.updateTable('accountObject').set({ salesPersonId: null }).where('accountObjectId', 'in', toRemove.slice(i, i + 5000)).execute();
      }
      if (toAdd.length || toRemove.length) {
        const parts = [toAdd.length && `nhận thêm ${toAdd.length} khách`, toRemove.length && `thôi chăm ${toRemove.length} khách`].filter(Boolean).join(', ');
        const codes = (ids: string[]) => ids.slice(0, 20).map((id) => byId.get(id)?.objectCode).join(', ') + (ids.length > 20 ? ', ...' : '');
        const detail = [toAdd.length && `Nhận thêm: ${codes(toAdd)}`, toRemove.length && `Thôi chăm: ${codes(toRemove)}`].filter(Boolean).join('\n');
        await this.audit.record(auditActorOf(actor), { object: 'Nhân viên', action: 'edit', reference: `${employee.objectCode} - ${employee.objectName}: ${parts}`, detail }, trx);
      }
      return { added: toAdd.length, removed: toRemove.length };
    });
  }

  /** Xóa ở một danh mục: đối tượng còn vai trò khác thì chỉ bỏ vai trò này, danh sách khác vẫn còn. */
  async remove(id: string, role: ObjectRole, actor: Actor) {
    this.assertCanWrite(actor, [role]);
    await this.db.transaction().execute(async (trx) => {
      const current = await this.get(trx, id);
      const own = ownCustomersOf(actor);
      if (own !== null && current.isCustomer && String(current.salesPersonId ?? '') !== own) throw notFound('Không tìm thấy đối tượng.');
      if (!current[ROLE_FLAG[role]]) throw notFound(`Đối tượng không phải ${ROLE_NOUN[role]}.`);
      if (await this.hasDocuments(trx, id, role)) throw conflict('Đối tượng đã phát sinh chứng từ, không thể xóa. Hãy tích "Ngừng theo dõi".');
      const others = rolesOf(current).filter((r) => r !== role);
      if (others.length === 0) {
        await trx.deleteFrom('accountObject').where('accountObjectId', '=', id).execute();
      } else {
        await trx.updateTable('accountObject').set({ [`is${role[0]!.toUpperCase()}${role.slice(1)}`]: false }).where('accountObjectId', '=', id).execute();
      }
      await this.audit.record(auditActorOf(actor), { object: ROLE_LABEL[role], action: 'delete', reference: this.reference(current), detail: others.length ? `Chỉ bỏ vai trò ${ROLE_NOUN[role]}, đối tượng vẫn là ${others.map((r) => ROLE_NOUN[r]).join(', ')}.` : undefined }, trx);
    });
  }
}
