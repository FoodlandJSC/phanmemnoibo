import type { PaymentForm } from '@foodland/shared';
import { catalogApi, type CatalogApi } from '@/shared/api/catalog';

export const paymentFormsApi: CatalogApi<PaymentForm> = catalogApi<PaymentForm>('payment-forms');
