import { http } from './http';

const path = (slug: string, id?: string) => `/account-lists/${slug}${id ? `/${encodeURIComponent(id)}` : ''}`;

/** Danh sách cấu hình tài khoản trên backend (/api/account-lists/<slug>). */
export function accountListApi<T extends { id: string }, I>(slug: string) {
  return {
    list: () => http.get<T[]>(path(slug)),
    create: (input: I) => http.post<T>(path(slug), input),
    update: (id: string, input: I) => http.put<T>(path(slug, id), input),
    setActive: (id: string, isActive: boolean) => http.put(`${path(slug, id)}/active`, { isActive }),
    remove: (id: string) => http.delete(path(slug, id)),
  };
}
