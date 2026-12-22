import type { AllocatedLine, LotAllocation, WaitingData } from '@foodland/shared';
import { http } from '@/shared/api/http';

/** Chờ hàng về: dòng đã xuất khi chưa có hàng và phiếu nhập còn tồn để gán. */
export const waitingApi = {
  list: (): Promise<WaitingData> => http.get<WaitingData>('/waiting'),
  allocate: (allocations: LotAllocation[]): Promise<void> =>
    http.post('/waiting/allocate', { allocations }),
  allocatedFrom: (receiptNo: string): Promise<AllocatedLine[]> =>
    http.get<AllocatedLine[]>(`/waiting/allocated-from/${encodeURIComponent(receiptNo)}`),
  unallocate: (receiptNo: string): Promise<void> =>
    http.post(`/waiting/unallocate/${encodeURIComponent(receiptNo)}`),
};
