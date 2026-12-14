import type { PaymentTerm } from '@foodland/shared';
import { catalogApi, type CatalogApi } from '@/shared/api/catalog';
import { USE_BACKEND } from '@/shared/api/http';
import { paymentTermsDb } from '@/mocks/otherCatalogsDb';

/** Có backend (VITE_USE_BACKEND=true) thì gọi máy chủ, không thì dùng dữ liệu giả. */
export const paymentTermsApi: CatalogApi<PaymentTerm> = USE_BACKEND ? catalogApi<PaymentTerm>('payment-terms') : paymentTermsDb;
