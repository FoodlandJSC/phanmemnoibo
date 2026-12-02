import type { Item } from '@foodland/shared';
import { clone, delay } from '@/mocks/delay';
import { ITEMS_SEED } from '@/mocks/catalogSeed';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const itemsApi = {
  async list(): Promise<Item[]> {
    await delay(80);
    return clone(ITEMS_SEED);
  },
};
