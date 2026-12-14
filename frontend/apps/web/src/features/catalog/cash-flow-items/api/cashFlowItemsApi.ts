import type { CashFlowItem } from '@foodland/shared';
import { catalogApi, type CatalogApi } from '@/shared/api/catalog';
import { USE_BACKEND } from '@/shared/api/http';
import { cashFlowItemsDb } from '@/mocks/otherCatalogsDb';

/** Có backend (VITE_USE_BACKEND=true) thì gọi máy chủ, không thì dùng dữ liệu giả. */
export const cashFlowItemsApi: CatalogApi<CashFlowItem> = USE_BACKEND ? catalogApi<CashFlowItem>('cash-flow-items') : cashFlowItemsDb;
