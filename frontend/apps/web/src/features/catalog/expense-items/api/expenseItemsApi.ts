import type { ExpenseItem, ExpenseItemInput } from '@foodland/shared';
import { catalogApi, type CatalogApi } from '@/shared/api/catalog';
import { USE_BACKEND } from '@/shared/api/http';
import { expenseItemsDb } from '@/mocks/expenseItemsDb';

/** Có backend (VITE_USE_BACKEND=true) thì gọi máy chủ, không thì dùng dữ liệu giả. */
export const expenseItemsApi: CatalogApi<ExpenseItem, ExpenseItemInput> = USE_BACKEND ? catalogApi<ExpenseItem, ExpenseItemInput>('expense-items') : expenseItemsDb;
