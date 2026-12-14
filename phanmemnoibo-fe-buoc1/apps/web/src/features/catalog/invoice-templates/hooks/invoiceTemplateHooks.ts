import { createCatalogHooks } from '@/shared/hooks/createCatalogHooks';
import { invoiceTemplatesApi } from '../api/invoiceTemplatesApi';

export const invoiceTemplateHooks = createCatalogHooks('invoice-templates', invoiceTemplatesApi);
