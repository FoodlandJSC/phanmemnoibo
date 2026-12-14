import type { Department, DepartmentInput } from '@foodland/shared';
import { catalogApi, type CatalogApi } from '@/shared/api/catalog';
import { USE_BACKEND } from '@/shared/api/http';
import { departmentsDb } from '@/mocks/departmentsDb';

/** Có backend (VITE_USE_BACKEND=true) thì gọi máy chủ, không thì dùng dữ liệu giả. */
export const departmentsApi: CatalogApi<Department, DepartmentInput> = USE_BACKEND ? catalogApi<Department, DepartmentInput>('departments') : departmentsDb;
