import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { periodApi } from '../api/periodApi';

const KEY = 'period';

/** Ngày khóa sổ và ngày số dư đầu kỳ. Ít đổi nên dùng chung cho mọi màn hình. */
export const usePeriod = () => useQuery({ queryKey: [KEY], queryFn: periodApi.get, staleTime: 5 * 60_000 });

/** Đổi kỳ thì chứng từ, tồn kho, số dư, báo cáo đều có thể đổi theo (bị chặn hoặc tính lại), nên nạp lại tất cả. */
function usePeriodMutation<T>(mutationFn: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => queryClient.invalidateQueries() });
}

export const useSetLock = () => usePeriodMutation((lockDate: string | null) => periodApi.setLock(lockDate));
export const useSetOpeningDate = () => usePeriodMutation((openingDate: string) => periodApi.setOpeningDate(openingDate));
