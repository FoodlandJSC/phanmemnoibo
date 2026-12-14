import type { ToolDecreaseCandidate, ToolDecreaseVoucher, ToolDecreaseVoucherInput } from '@foodland/shared';
import { toolDecreasesDb } from '@/mocks/toolDecreasesDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const toolDecreasesApi = {
  list: (): Promise<ToolDecreaseVoucher[]> => toolDecreasesDb.list(),
  get: (id: string): Promise<ToolDecreaseVoucher> => toolDecreasesDb.get(id),
  candidates: (exceptId?: string): Promise<ToolDecreaseCandidate[]> => toolDecreasesDb.candidates(exceptId),
  create: (input: ToolDecreaseVoucherInput): Promise<ToolDecreaseVoucher> => toolDecreasesDb.create(input),
  update: (id: string, input: ToolDecreaseVoucherInput): Promise<ToolDecreaseVoucher> => toolDecreasesDb.update(id, input),
  remove: (id: string): Promise<void> => toolDecreasesDb.remove(id),
  nextNo: (): Promise<string> => toolDecreasesDb.nextNo(),
};
