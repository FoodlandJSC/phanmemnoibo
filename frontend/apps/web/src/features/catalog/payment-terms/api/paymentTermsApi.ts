import type { PaymentTerm } from '@foodland/shared';
import { catalogApi, type CatalogApi } from '@/shared/api/catalog';

export const paymentTermsApi: CatalogApi<PaymentTerm> = catalogApi<PaymentTerm>('payment-terms');
