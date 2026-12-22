import { http } from './http';

/** Các thao tác chung của danh mục nhỏ (backend: /api/catalog/<slug>, `id` chính là mã). */
export interface CatalogApi<T, I = Omit<T, 'id'>> {
  list: () => Promise<T[]>;
  create: (input: I) => Promise<T>;
  update: (id: string, input: I) => Promise<T>;
  setActive: (id: string, isActive: boolean) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

const idPath = (slug: string, id: string) => `/catalog/${slug}/${encodeURIComponent(id)}`;

export function catalogApi<T, I = Omit<T, 'id'>>(slug: string): CatalogApi<T, I> {
  return {
    list: () => http.get<T[]>(`/catalog/${slug}`),
    create: (input) => http.post<T>(`/catalog/${slug}`, input),
    update: (id, input) => http.put<T>(idPath(slug, id), input),
    setActive: (id, isActive) => http.put(`${idPath(slug, id)}/active`, { isActive }),
    remove: (id) => http.delete(idPath(slug, id)),
  };
}
