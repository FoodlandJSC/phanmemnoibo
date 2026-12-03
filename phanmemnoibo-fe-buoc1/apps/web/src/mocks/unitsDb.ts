import { uid, type Unit, type UnitInput } from '@foodland/shared';
import { UNITS_SEED } from './catalogSeed';
import { clone, delay } from './delay';
import { itemsDb } from './itemsDb';

let units: Unit[] = clone(UNITS_SEED);

function find(id: string): Unit {
  const found = units.find((u) => u.id === id);
  if (!found) throw new Error('Không tìm thấy đơn vị tính.');
  return found;
}

function assertUnique(name: string, exceptId?: string) {
  if (units.some((u) => u.id !== exceptId && u.name.toLowerCase() === name.toLowerCase())) {
    throw new Error(`Đơn vị tính "${name}" đã tồn tại.`);
  }
}

export const unitsDb = {
  async list(): Promise<Unit[]> {
    await delay(60);
    return clone(units);
  },

  async create(input: UnitInput): Promise<Unit> {
    await delay();
    assertUnique(input.name);
    const created: Unit = { ...input, id: `un-${uid()}` };
    units = [...units, created];
    return clone(created);
  },

  async update(id: string, input: UnitInput): Promise<Unit> {
    await delay();
    const current = find(id);
    assertUnique(input.name, id);
    // [GIẢ ĐỊNH] CSDL lưu thẳng tên đơn vị nên không đổi tên đơn vị đang được dùng.
    if (current.name !== input.name && itemsDb.usesUnit(current.name)) {
      throw new Error('Đơn vị tính đang được vật tư sử dụng, không đổi tên được.');
    }
    const updated: Unit = { ...input, id };
    units = units.map((u) => (u.id === id ? updated : u));
    return clone(updated);
  },

  async remove(id: string): Promise<void> {
    await delay();
    if (itemsDb.usesUnit(find(id).name)) {
      throw new Error('Đơn vị tính đang được vật tư sử dụng, không thể xóa. Hãy tích "Ngừng theo dõi".');
    }
    units = units.filter((u) => u.id !== id);
  },
};
