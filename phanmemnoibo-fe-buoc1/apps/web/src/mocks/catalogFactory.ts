import { uid } from '@foodland/shared';
import { clone, delay } from './delay';

/**
 * CRUD trong bộ nhớ cho các danh mục đơn giản. `check` ném lỗi khi dữ liệu không hợp lệ;
 * `blocked` trả lý do không được xóa.
 */
export function createCatalogDb<T extends { id: string }>(
  prefix: string,
  seed: T[],
  options: { check?: (input: Omit<T, 'id'>, others: T[], exceptId?: string) => void; blocked?: (record: T, all: T[]) => string | null } = {},
) {
  let rows: T[] = seed;
  const find = (id: string): T => {
    const found = rows.find((r) => r.id === id);
    if (!found) throw new Error('Không tìm thấy dòng cần thao tác.');
    return found;
  };
  const others = (id?: string) => rows.filter((r) => r.id !== id);
  return {
    all: () => rows,
    async list(): Promise<T[]> {
      await delay(60);
      return clone(rows);
    },
    async create(input: Omit<T, 'id'>): Promise<T> {
      await delay();
      options.check?.(input, rows);
      const created = { ...input, id: `${prefix}-${uid()}` } as T;
      rows = [...rows, created];
      return clone(created);
    },
    async update(id: string, input: Omit<T, 'id'>): Promise<T> {
      await delay();
      find(id);
      options.check?.(input, others(id), id);
      const updated = { ...input, id } as T;
      rows = rows.map((r) => (r.id === id ? updated : r));
      return clone(updated);
    },
    async setActive(id: string, isActive: boolean): Promise<void> {
      await delay();
      find(id);
      rows = rows.map((r) => (r.id === id ? { ...r, isActive } : r));
    },
    async remove(id: string): Promise<void> {
      await delay();
      const reason = options.blocked?.(find(id), rows);
      if (reason) throw new Error(reason);
      rows = others(id);
    },
  };
}

/** Mã không được trống và không trùng. */
export function assertUniqueCode<T extends { code: string }>(code: string, others: T[], label = 'Mã') {
  if (!code.trim()) throw new Error(`Nhập ${label.toLowerCase()}.`);
  if (others.some((r) => r.code.toLowerCase() === code.trim().toLowerCase())) throw new Error(`${label} "${code}" đã tồn tại.`);
}

/** Cây: cha không được là chính nó hoặc con cháu của nó. */
export function assertParent<T extends { id: string; parentId: string | null }>(parentId: string | null, others: T[], selfId?: string) {
  let current = parentId;
  while (current) {
    if (current === selfId) throw new Error('Không thể đặt vào chính nó hoặc dòng con của nó.');
    current = others.find((r) => r.id === current)?.parentId ?? null;
  }
}

export const hasChildren = <T extends { id: string; parentId: string | null }>(record: T, all: T[]) =>
  all.some((r) => r.parentId === record.id) ? 'Còn dòng con, không thể xóa. Hãy xóa dòng con trước.' : null;
