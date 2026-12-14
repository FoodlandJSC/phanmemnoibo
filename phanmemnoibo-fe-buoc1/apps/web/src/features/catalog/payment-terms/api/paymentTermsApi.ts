import { paymentTermsDb } from '@/mocks/otherCatalogsDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const paymentTermsApi = paymentTermsDb;
