import type { Unit, UnitInput } from '@foodland/shared';
import { catalogApi, type CatalogApi } from '@/shared/api/catalog';

export const unitsApi: CatalogApi<Unit, UnitInput> = catalogApi<Unit, UnitInput>('units');
