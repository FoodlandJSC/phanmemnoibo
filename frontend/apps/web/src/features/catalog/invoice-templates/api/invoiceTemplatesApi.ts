import type { InvoiceTemplate } from '@foodland/shared';
import { catalogApi, type CatalogApi } from '@/shared/api/catalog';
import { USE_BACKEND } from '@/shared/api/http';
import { invoiceTemplatesDb } from '@/mocks/otherCatalogsDb';

/** Có backend (VITE_USE_BACKEND=true) thì gọi máy chủ, không thì dùng dữ liệu giả. */
export const invoiceTemplatesApi: CatalogApi<InvoiceTemplate> = USE_BACKEND ? catalogApi<InvoiceTemplate>('invoice-templates') : invoiceTemplatesDb;
