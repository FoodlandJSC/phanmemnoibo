import type { TaxRate } from '@foodland/shared';
import { catalogApi, type CatalogApi } from '@/shared/api/catalog';

export const specialTaxApi: CatalogApi<TaxRate> = catalogApi<TaxRate>('special-taxes');
export const resourceTaxApi: CatalogApi<TaxRate> = catalogApi<TaxRate>('resource-taxes');
