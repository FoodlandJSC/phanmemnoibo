import type { BankTransfer, BankTransferInput } from '@foodland/shared';
import { http } from '@/shared/api/http';

export const bankTransfersApi = {
  get: (id: string) => http.get<BankTransfer>(`/bank-transfers/${id}`),
  create: (input: BankTransferInput) => http.post<BankTransfer>('/bank-transfers', input),
  update: (id: string, input: BankTransferInput) => http.put<BankTransfer>(`/bank-transfers/${id}`, input),
  remove: (id: string) => http.delete(`/bank-transfers/${id}`),
  nextNo: () => http.get<{ no: string }>('/bank-transfers/next-no').then((r) => r.no),
};
