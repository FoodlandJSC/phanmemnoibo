import { authDb } from '@/mocks/authDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const authApi = authDb;
