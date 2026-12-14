import type { TaxRate } from '@foodland/shared';
import { catalogApi, type CatalogApi } from '@/shared/api/catalog';
import { USE_BACKEND } from '@/shared/api/http';
import { resourceTaxDb, specialTaxDb } from '@/mocks/otherCatalogsDb';

/** Có backend (VITE_USE_BACKEND=true) thì gọi máy chủ, không thì dùng dữ liệu giả. */
export const specialTaxApi: CatalogApi<TaxRate> = USE_BACKEND ? catalogApi<TaxRate>('special-taxes') : specialTaxDb;
export const resourceTaxApi: CatalogApi<TaxRate> = USE_BACKEND ? catalogApi<TaxRate>('resource-taxes') : resourceTaxDb;
