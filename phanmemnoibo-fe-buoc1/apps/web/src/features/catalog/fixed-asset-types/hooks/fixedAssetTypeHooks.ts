import type { FixedAssetType } from '@foodland/shared';
import { createCatalogHooks } from '@/shared/hooks/createCatalogHooks';
import { fixedAssetTypesApi } from '../api/fixedAssetTypesApi';

export const fixedAssetTypeHooks = createCatalogHooks<FixedAssetType>('fixed-asset-types', fixedAssetTypesApi);
