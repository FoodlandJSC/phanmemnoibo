import type { ExpenseItem, ExpenseItemInput } from '@foodland/shared';
import { expenseItemsDb } from '@/mocks/expenseItemsDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const expenseItemsApi = {
  list: (): Promise<ExpenseItem[]> => expenseItemsDb.list(),
  create: (input: ExpenseItemInput): Promise<ExpenseItem> => expenseItemsDb.create(input),
  update: (id: string, input: ExpenseItemInput): Promise<ExpenseItem> => expenseItemsDb.update(id, input),
  setActive: (id: string, isActive: boolean): Promise<void> => expenseItemsDb.setActive(id, isActive),
  remove: (id: string): Promise<void> => expenseItemsDb.remove(id),
};
