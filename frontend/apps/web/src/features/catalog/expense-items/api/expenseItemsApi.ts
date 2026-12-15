import type { ExpenseItem, ExpenseItemInput } from '@foodland/shared';
import { catalogApi, type CatalogApi } from '@/shared/api/catalog';

export const expenseItemsApi: CatalogApi<ExpenseItem, ExpenseItemInput> = catalogApi<ExpenseItem, ExpenseItemInput>('expense-items');
