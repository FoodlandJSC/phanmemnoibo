import { createCatalogHooks } from '@/shared/hooks/createCatalogHooks';
import { cashFlowItemsApi } from '../api/cashFlowItemsApi';

export const cashFlowItemHooks = createCatalogHooks('cash-flow-items', cashFlowItemsApi);
