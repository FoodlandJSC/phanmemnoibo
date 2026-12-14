import { createCatalogHooks } from '@/shared/hooks/createCatalogHooks';
import { paymentFormsApi } from '../api/paymentFormsApi';

export const paymentFormHooks = createCatalogHooks('payment-forms', paymentFormsApi);
