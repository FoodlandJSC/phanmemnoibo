import { createCatalogHooks } from '@/shared/hooks/createCatalogHooks';
import { resourceTaxApi, specialTaxApi } from '../api/taxRatesApi';

export const specialTaxHooks = createCatalogHooks('special-tax', specialTaxApi);
export const resourceTaxHooks = createCatalogHooks('resource-tax', resourceTaxApi);
