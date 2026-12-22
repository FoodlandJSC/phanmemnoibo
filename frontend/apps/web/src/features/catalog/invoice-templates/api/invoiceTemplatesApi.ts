import type { InvoiceTemplate } from '@foodland/shared';
import { catalogApi, type CatalogApi } from '@/shared/api/catalog';

export const invoiceTemplatesApi: CatalogApi<InvoiceTemplate> = catalogApi<InvoiceTemplate>('invoice-templates');
