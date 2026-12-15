import type { Department, DepartmentInput } from '@foodland/shared';
import { catalogApi, type CatalogApi } from '@/shared/api/catalog';

export const departmentsApi: CatalogApi<Department, DepartmentInput> = catalogApi<Department, DepartmentInput>('departments');
