import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ExpenseItemInput } from '@foodland/shared';
import { expenseItemsApi } from '../api/expenseItemsApi';

export function useExpenseItems() {
  return useQuery({ queryKey: ['expense-items'], queryFn: expenseItemsApi.list, staleTime: Infinity });
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['expense-items'] });
}

export function useSaveExpenseItem() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: ExpenseItemInput }) => (id ? expenseItemsApi.update(id, input) : expenseItemsApi.create(input)),
    onSuccess: invalidate,
  });
}

export function useSetExpenseItemActive() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => expenseItemsApi.setActive(id, isActive), onSuccess: invalidate });
}

export function useDeleteExpenseItem() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => expenseItemsApi.remove(id), onSuccess: invalidate });
}
