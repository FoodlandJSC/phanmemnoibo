import type { Item, ItemInput, ItemRow } from '@foodland/shared';
import { http } from '@/shared/api/http';

interface ItemsApi {
  list: () => Promise<ItemRow[]>;
  create: (input: ItemInput) => Promise<Item>;
  update: (id: string, input: ItemInput) => Promise<Item>;
  remove: (id: string) => Promise<void>;
  nextCode: () => Promise<string>;
  image: (id: string) => Promise<string>;
}

export const itemsApi: ItemsApi = {
      list: () => http.get<ItemRow[]>('/items'),
      image: async (id) => (await http.get<{ image: string }>(`/items/${id}/image`)).image,
      create: (input) => http.post<Item>('/items', input),
      update: (id, input) => http.put<Item>(`/items/${id}`, input),
      remove: (id) => http.delete(`/items/${id}`),
      nextCode: async () => (await http.get<{ code: string }>('/items/next-code')).code,
    };
