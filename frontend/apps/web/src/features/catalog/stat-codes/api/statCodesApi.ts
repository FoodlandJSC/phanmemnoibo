import type { StatCode } from '@foodland/shared';
import { catalogApi, type CatalogApi } from '@/shared/api/catalog';
import { USE_BACKEND } from '@/shared/api/http';
import { statCodesDb } from '@/mocks/otherCatalogsDb';

/** Có backend (VITE_USE_BACKEND=true) thì gọi máy chủ, không thì dùng dữ liệu giả. */
export const statCodesApi: CatalogApi<StatCode> = USE_BACKEND ? catalogApi<StatCode>('stat-codes') : statCodesDb;
