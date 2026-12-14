import { useAccountObjects } from '@/features/catalog/account-objects';

export const useCustomers = () => useAccountObjects('customer');
