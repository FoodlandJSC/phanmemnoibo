import type { CostAllocationItem, CostAllocationVoucher, CostAllocationVoucherInput, CostDistribution } from '@foodland/shared';
import { costAllocationsDb } from '@/mocks/costAllocationsDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const costAllocationsApi = {
  list: (): Promise<CostAllocationVoucher[]> => costAllocationsDb.list(),
  get: (id: string): Promise<CostAllocationVoucher> => costAllocationsDb.get(id),
  findByPeriod: (month: number, year: number): Promise<CostAllocationVoucher | null> => costAllocationsDb.findByPeriod(month, year),
  propose: (month: number, year: number): Promise<{ items: CostAllocationItem[]; distributions: CostDistribution[] }> => costAllocationsDb.propose(month, year),
  create: (input: CostAllocationVoucherInput): Promise<CostAllocationVoucher> => costAllocationsDb.create(input),
  update: (id: string, input: CostAllocationVoucherInput): Promise<CostAllocationVoucher> => costAllocationsDb.update(id, input),
  remove: (id: string): Promise<void> => costAllocationsDb.remove(id),
  nextNo: (): Promise<string> => costAllocationsDb.nextNo(),
};
