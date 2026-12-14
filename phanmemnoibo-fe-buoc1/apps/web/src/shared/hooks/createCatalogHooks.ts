import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

export interface CatalogApi<T> {
  list: () => Promise<T[]>;
  create: (input: Omit<T, 'id'>) => Promise<T>;
  update: (id: string, input: Omit<T, 'id'>) => Promise<T>;
  setActive: (id: string, isActive: boolean) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

/** Bộ hook đọc, lưu, ngừng theo dõi, xóa của một danh mục; khi có backend chỉ thay `api`. */
export function createCatalogHooks<T extends { id: string }>(key: string, api: CatalogApi<T>) {
  function useInvalidate() {
    const queryClient = useQueryClient();
    return () => queryClient.invalidateQueries({ queryKey: [key] });
  }
  return {
    useList: () => useQuery({ queryKey: [key], queryFn: api.list, staleTime: Infinity }),
    useSave: () => {
      const invalidate = useInvalidate();
      return useMutation({
        mutationFn: ({ id, input }: { id?: string; input: Omit<T, 'id'> }) => (id ? api.update(id, input) : api.create(input)),
        onSuccess: invalidate,
      });
    },
    useSetActive: () => {
      const invalidate = useInvalidate();
      return useMutation({ mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => api.setActive(id, isActive), onSuccess: invalidate });
    },
    useRemove: () => {
      const invalidate = useInvalidate();
      return useMutation({ mutationFn: (id: string) => api.remove(id), onSuccess: invalidate });
    },
  };
}
