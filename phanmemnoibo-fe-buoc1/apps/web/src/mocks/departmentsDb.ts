import { uid, type Department, type DepartmentInput } from '@foodland/shared';
import { accountObjectsDb } from './accountObjectsDb';
import { DEPARTMENTS_SEED } from './catalogSeed';
import { clone, delay } from './delay';

let departments: Department[] = clone(DEPARTMENTS_SEED);

function find(id: string): Department {
  const found = departments.find((d) => d.id === id);
  if (!found) throw new Error('Không tìm thấy đơn vị.');
  return found;
}

function assertValid(input: DepartmentInput, exceptId?: string) {
  if (departments.some((d) => d.id !== exceptId && d.code.toLowerCase() === input.code.toLowerCase())) {
    throw new Error(`Mã đơn vị "${input.code}" đã tồn tại.`);
  }
  // Đơn vị cha không được là chính nó hoặc đơn vị con cháu của nó.
  let parentId = input.parentId;
  while (parentId) {
    if (parentId === exceptId) throw new Error('Không thể đặt đơn vị vào chính nó hoặc đơn vị con của nó.');
    parentId = find(parentId).parentId;
  }
}

export const departmentsDb = {
  async list(): Promise<Department[]> {
    await delay(60);
    return clone(departments);
  },

  async create(input: DepartmentInput): Promise<Department> {
    await delay();
    assertValid(input);
    const created: Department = { ...input, id: `dp-${uid()}` };
    departments = [...departments, created];
    return clone(created);
  },

  async update(id: string, input: DepartmentInput): Promise<Department> {
    await delay();
    const current = find(id);
    assertValid(input, id);
    const updated: Department = { ...input, id };
    departments = departments.map((d) => (d.id === id ? updated : d));
    if (current.code !== updated.code) accountObjectsDb.renameDepartment(current.code, updated.code);
    return clone(updated);
  },

  async setActive(id: string, isActive: boolean): Promise<void> {
    await delay();
    find(id);
    departments = departments.map((d) => (d.id === id ? { ...d, isActive } : d));
  },

  /** [GIẢ ĐỊNH] Không xóa đơn vị gốc, đơn vị còn đơn vị con hoặc còn nhân viên. */
  async remove(id: string): Promise<void> {
    await delay();
    const current = find(id);
    if (!current.parentId) throw new Error('Không thể xóa đơn vị gốc.');
    if (departments.some((d) => d.parentId === id)) {
      throw new Error('Đơn vị đang có đơn vị con, không thể xóa. Hãy xóa đơn vị con trước.');
    }
    if (accountObjectsDb.hasDepartmentMember(current.code)) {
      throw new Error('Đơn vị đang có nhân viên, không thể xóa. Hãy tích "Ngừng theo dõi".');
    }
    departments = departments.filter((d) => d.id !== id);
  },
};
