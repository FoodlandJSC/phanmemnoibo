import type { Warehouse } from '@foodland/shared';
import { clone, delay } from '@/mocks/delay';
import { WAREHOUSES_SEED } from '@/mocks/catalogSeed';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const warehousesApi = {
  async list(): Promise<Warehouse[]> {
    await delay(80);
    return clone(WAREHOUSES_SEED);
  },
};
