import { useQuery } from '@tanstack/react-query';
import { customerPricesApi } from '../api/customerPricesApi';

export function useCustomerPrices(customerId: string | null | undefined) {
  return useQuery({
    queryKey: ['customer-prices', customerId],
    queryFn: () => customerPricesApi.list(customerId!),
    enabled: Boolean(customerId),
    staleTime: 0,
  });
}
