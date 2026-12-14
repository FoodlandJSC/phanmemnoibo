import type { Unit, UnitInput } from '@foodland/shared';
import { catalogApi, type CatalogApi } from '@/shared/api/catalog';
import { USE_BACKEND } from '@/shared/api/http';
import { unitsDb } from '@/mocks/unitsDb';

/** Có backend (VITE_USE_BACKEND=true) thì gọi máy chủ, không thì dùng dữ liệu giả. */
export const unitsApi: CatalogApi<Unit, UnitInput> = USE_BACKEND
  ? catalogApi<Unit, UnitInput>('units')
  : {
      list: () => unitsDb.list(),
      create: (input) => unitsDb.create(input),
      update: (id, input) => unitsDb.update(id, input),
      // Mock chưa có "ngừng theo dõi" riêng: trang đơn vị tính sửa qua update.
      setActive: async () => undefined,
      remove: (id) => unitsDb.remove(id),
    };
