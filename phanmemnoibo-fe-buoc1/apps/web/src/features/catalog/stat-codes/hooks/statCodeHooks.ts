import { createCatalogHooks } from '@/shared/hooks/createCatalogHooks';
import { statCodesApi } from '../api/statCodesApi';

export const statCodeHooks = createCatalogHooks('stat-codes', statCodesApi);
