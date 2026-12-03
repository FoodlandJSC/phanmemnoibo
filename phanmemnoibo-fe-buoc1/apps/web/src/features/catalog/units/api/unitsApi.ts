import type { Unit, UnitInput } from '@foodland/shared';
import { unitsDb } from '@/mocks/unitsDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const unitsApi = {
  list: (): Promise<Unit[]> => unitsDb.list(),
  create: (input: UnitInput): Promise<Unit> => unitsDb.create(input),
  update: (id: string, input: UnitInput): Promise<Unit> => unitsDb.update(id, input),
  remove: (id: string): Promise<void> => unitsDb.remove(id),
};
