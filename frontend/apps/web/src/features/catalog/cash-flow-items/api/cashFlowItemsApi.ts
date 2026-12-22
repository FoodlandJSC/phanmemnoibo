import type { CashFlowItem } from '@foodland/shared';
import { catalogApi, type CatalogApi } from '@/shared/api/catalog';

export const cashFlowItemsApi: CatalogApi<CashFlowItem> = catalogApi<CashFlowItem>('cash-flow-items');
