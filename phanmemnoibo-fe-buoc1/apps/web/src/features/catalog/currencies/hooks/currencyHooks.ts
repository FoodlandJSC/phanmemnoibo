import { createCatalogHooks } from '@/shared/hooks/createCatalogHooks';
import { currenciesApi } from '../api/currenciesApi';

export const currencyHooks = createCatalogHooks('currencies', currenciesApi);
