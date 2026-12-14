import type { PaymentForm } from '@foodland/shared';
import { catalogApi, type CatalogApi } from '@/shared/api/catalog';
import { USE_BACKEND } from '@/shared/api/http';
import { paymentFormsDb } from '@/mocks/otherCatalogsDb';

/** Có backend (VITE_USE_BACKEND=true) thì gọi máy chủ, không thì dùng dữ liệu giả. */
export const paymentFormsApi: CatalogApi<PaymentForm> = USE_BACKEND ? catalogApi<PaymentForm>('payment-forms') : paymentFormsDb;
