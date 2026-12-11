import type { Department, DepartmentInput } from '@foodland/shared';
import { departmentsDb } from '@/mocks/departmentsDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const departmentsApi = {
  list: (): Promise<Department[]> => departmentsDb.list(),
  create: (input: DepartmentInput): Promise<Department> => departmentsDb.create(input),
  update: (id: string, input: DepartmentInput): Promise<Department> => departmentsDb.update(id, input),
  setActive: (id: string, isActive: boolean): Promise<void> => departmentsDb.setActive(id, isActive),
  remove: (id: string): Promise<void> => departmentsDb.remove(id),
};
