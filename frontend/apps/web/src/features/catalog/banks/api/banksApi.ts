import type { Bank, BankInput } from '@foodland/shared';
import { catalogApi, type CatalogApi } from '@/shared/api/catalog';

export const banksApi: CatalogApi<Bank, BankInput> = catalogApi<Bank, BankInput>('banks');
