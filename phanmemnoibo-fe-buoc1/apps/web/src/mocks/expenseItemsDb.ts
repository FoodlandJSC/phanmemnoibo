import { uid, type ExpenseItem, type ExpenseItemInput } from '@foodland/shared';
import { expenseItemsSeed } from './banksSeed';
import { clone, delay } from './delay';
import { toolStore } from './toolStore';

let items: ExpenseItem[] = expenseItemsSeed();

function find(id: string): ExpenseItem {
  const found = items.find((x) => x.id === id);
  if (!found) throw new Error('Không tìm thấy khoản mục chi phí.');
  return found;
}

function assertValid(input: ExpenseItemInput, exceptId?: string) {
  if (items.some((x) => x.id !== exceptId && x.code.toLowerCase() === input.code.trim().toLowerCase())) throw new Error(`Mã "${input.code}" đã tồn tại.`);
  let parentId = input.parentId;
  while (parentId) {
    if (parentId === exceptId) throw new Error('Không thể đặt khoản mục vào chính nó hoặc khoản mục con của nó.');
    parentId = find(parentId).parentId;
  }
}

/** Khoản mục đang được ghi ở phân bổ công cụ dụng cụ (chứng từ lưu thẳng mã). */
const isUsed = (code: string) =>
  toolStore.tools.some((t) => t.allocations.some((a) => a.expenseItem === code)) ||
  toolStore.costVouchers.some((v) => v.distributions.some((d) => d.expenseItem === code));

export const expenseItemsDb = {
  async list(): Promise<ExpenseItem[]> {
    await delay(60);
    return clone(items);
  },
  async create(input: ExpenseItemInput): Promise<ExpenseItem> {
    await delay();
    assertValid(input);
    const created: ExpenseItem = { ...input, id: `ei-${uid()}` };
    items = [...items, created];
    return clone(created);
  },
  async update(id: string, input: ExpenseItemInput): Promise<ExpenseItem> {
    await delay();
    const current = find(id);
    assertValid(input, id);
    if (current.code !== input.code && isUsed(current.code)) throw new Error('Khoản mục đang được dùng, không đổi mã được.');
    const updated: ExpenseItem = { ...input, id };
    items = items.map((x) => (x.id === id ? updated : x));
    return clone(updated);
  },
  async setActive(id: string, isActive: boolean): Promise<void> {
    await delay();
    find(id);
    items = items.map((x) => (x.id === id ? { ...x, isActive } : x));
  },
  async remove(id: string): Promise<void> {
    await delay();
    const current = find(id);
    if (items.some((x) => x.parentId === id)) throw new Error('Khoản mục đang có khoản mục con, không thể xóa.');
    if (isUsed(current.code)) throw new Error('Khoản mục đang được dùng, không thể xóa. Hãy tích "Ngừng theo dõi".');
    items = items.filter((x) => x.id !== id);
  },
};
