import type { StatCode } from '@foodland/shared';
import { catalogApi, type CatalogApi } from '@/shared/api/catalog';

export const statCodesApi: CatalogApi<StatCode> = catalogApi<StatCode>('stat-codes');
