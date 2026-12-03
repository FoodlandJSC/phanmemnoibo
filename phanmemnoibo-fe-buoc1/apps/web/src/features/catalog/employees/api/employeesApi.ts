import type { Employee } from '@foodland/shared';
import { clone, delay } from '@/mocks/delay';
import { EMPLOYEES_SEED } from '@/mocks/catalogSeed';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const employeesApi = {
  async list(): Promise<Employee[]> {
    await delay(80);
    return clone(EMPLOYEES_SEED);
  },
};
