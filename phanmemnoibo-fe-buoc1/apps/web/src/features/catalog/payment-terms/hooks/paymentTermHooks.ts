import { createCatalogHooks } from '@/shared/hooks/createCatalogHooks';
import { paymentTermsApi } from '../api/paymentTermsApi';

export const paymentTermHooks = createCatalogHooks('payment-terms', paymentTermsApi);
