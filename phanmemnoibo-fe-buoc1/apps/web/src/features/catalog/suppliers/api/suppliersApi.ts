import type { Supplier } from '@foodland/shared';
import { clone, delay } from '@/mocks/delay';
import { SUPPLIERS_SEED } from '@/mocks/catalogSeed';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const suppliersApi = {
  async list(): Promise<Supplier[]> {
    await delay(80);
    return clone(SUPPLIERS_SEED);
  },
};
