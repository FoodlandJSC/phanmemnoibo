import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { levelOf } from '@foodland/shared';
import { describeChanges } from '@/common/audit-diff';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, forbidden, notFound } from '@/common/errors';
import { isReferenced } from '@/common/references';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import { auditActorOf, AuditService } from '../audit/audit.service';

export const warehouseSchema = z.object({
  code: z.string().trim().min(1, 'Nhập mã kho.').max(50, 'Mã kho tối đa 50 ký tự.'),
  name: z.string().trim().min(1, 'Nhập tên kho.').max(255),
  inventoryAccount: z.string().trim().max(20).default(''),
  address: z.string().trim().max(500).default(''),
  isActive: z.boolean().default(true),
});
export type WarehouseInput = z.infer<typeof warehouseSchema>;

interface WarehouseRow {
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  address: string | null;
  inventoryAccount: string | null;
  isActive: boolean;
}
const toDto = (row: WarehouseRow) => ({ id: row.warehouseId, code: row.warehouseCode, name: row.warehouseName, inventoryAccount: row.inventoryAccount ?? '', address: row.address ?? '', isActive: row.isActive });

const LABELS = { code: 'Mã kho', name: 'Tên kho', inventoryAccount: 'TK kho', address: 'Địa chỉ', isActive: 'Đang theo dõi' } as const;

@Injectable()
export class WarehousesService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  async list() {
    return (await this.db.selectFrom('warehouse').selectAll().orderBy('warehouseCode').execute()).map(toDto);
  }

  private can(actor: Actor) {
    if (levelOf(actor.role, 'warehouses') !== 'full') throw forbidden();
  }

  private async get(id: string) {
    const row = /^\d+$/.test(id) ? await this.db.selectFrom('warehouse').selectAll().where('warehouseId', '=', id).executeTakeFirst() : undefined;
    if (!row) throw notFound('Không tìm thấy kho.');
    return row;
  }

  private async validate(input: WarehouseInput, exceptId?: string) {
    let dup = this.db.selectFrom('warehouse').select('warehouseId').where((eb) => eb(eb.fn('lower', ['warehouseCode']), '=', input.code.toLocaleLowerCase('vi')));
    if (exceptId) dup = dup.where('warehouseId', '<>', exceptId);
    if (await dup.executeTakeFirst()) throw conflict(`Mã kho "${input.code}" đã tồn tại.`);
    if (input.inventoryAccount && !(await this.db.selectFrom('account').select('accountNo').where('accountNo', '=', input.inventoryAccount).executeTakeFirst())) {
      throw badRequest(`Tài khoản kho "${input.inventoryAccount}" không có trong hệ thống tài khoản.`);
    }
  }

  private values(input: WarehouseInput) {
    return { warehouseCode: input.code, warehouseName: input.name, address: input.address || null, inventoryAccount: input.inventoryAccount || null, isActive: input.isActive };
  }

  async create(input: WarehouseInput, actor: Actor) {
    this.can(actor);
    await this.validate(input);
    return this.db.transaction().execute(async (trx) => {
      const row = await trx.insertInto('warehouse').values(this.values(input)).returningAll().executeTakeFirstOrThrow();
      await this.audit.record(auditActorOf(actor), { object: 'Kho', action: 'add', reference: `${row.warehouseCode} - ${row.warehouseName}` }, trx);
      return toDto(row);
    });
  }

  async update(id: string, input: WarehouseInput, actor: Actor) {
    this.can(actor);
    const before = toDto(await this.get(id));
    await this.validate(input, id);
    return this.db.transaction().execute(async (trx) => {
      const row = await trx.updateTable('warehouse').set(this.values(input)).where('warehouseId', '=', id).returningAll().executeTakeFirstOrThrow();
      const after = toDto(row);
      const detail = describeChanges({ ...before, isActive: before.isActive ? 'Có' : 'Không' }, { ...after, isActive: after.isActive ? 'Có' : 'Không' }, LABELS);
      if (detail) await this.audit.record(auditActorOf(actor), { object: 'Kho', action: 'edit', reference: `${row.warehouseCode} - ${row.warehouseName}`, detail }, trx);
      return after;
    });
  }

  async setActive(id: string, isActive: boolean, actor: Actor) {
    this.can(actor);
    const before = await this.get(id);
    if (before.isActive === isActive) return;
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('warehouse').set({ isActive }).where('warehouseId', '=', id).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Kho', action: 'edit', reference: `${before.warehouseCode} - ${before.warehouseName}`, detail: `- Trạng thái: ${before.isActive ? 'Đang theo dõi' : 'Ngừng theo dõi'} → ${isActive ? 'Đang theo dõi' : 'Ngừng theo dõi'}` }, trx);
    });
  }

  async remove(id: string, actor: Actor) {
    this.can(actor);
    const row = await this.get(id);
    await this.db.transaction().execute(async (trx) => {
      if (await isReferenced(trx, 'warehouse', id)) throw conflict('Kho đã phát sinh chứng từ hoặc đang là kho ngầm định của vật tư, không thể xóa. Hãy tích "Ngừng theo dõi".');
      await trx.deleteFrom('warehouse').where('warehouseId', '=', id).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Kho', action: 'delete', reference: `${row.warehouseCode} - ${row.warehouseName}` }, trx);
    });
  }
}
