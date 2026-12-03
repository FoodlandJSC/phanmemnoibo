import type { Item, ItemInput, ItemRow } from '@foodland/shared';
import { itemsDb } from '@/mocks/itemsDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const itemsApi = {
  list: (): Promise<ItemRow[]> => itemsDb.list(),
  create: (input: ItemInput): Promise<Item> => itemsDb.create(input),
  update: (id: string, input: ItemInput): Promise<Item> => itemsDb.update(id, input),
  remove: (id: string): Promise<void> => itemsDb.remove(id),
  nextCode: (): Promise<string> => itemsDb.nextCode(),
};
