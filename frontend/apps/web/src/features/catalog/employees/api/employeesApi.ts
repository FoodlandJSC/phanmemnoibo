import type { AccountObject, AccountObjectInput } from '@foodland/shared';
import { accountObjectsApi } from '@/features/catalog/account-objects';
import { http } from '@/shared/api/http';

/** Nhân viên là các đối tượng có vai trò nhân viên (cùng bảng với khách hàng, nhà cung cấp). */
export const employeesApi = {
  async list(): Promise<AccountObject[]> {
    return (await accountObjectsApi.list()).filter((o) => o.isEmployee);
  },
  create: (input: AccountObjectInput): Promise<AccountObject> => accountObjectsApi.create(input),
  update: (id: string, input: AccountObjectInput): Promise<AccountObject> => accountObjectsApi.update(id, input),
  remove: (id: string): Promise<void> => accountObjectsApi.remove(id, 'employee'),
  /** Nhận thêm khách chưa có người chăm (`add`) hoặc bỏ tích thôi chăm (`remove`). */
  assignCustomers: (id: string, input: { add?: string[]; remove?: string[] }): Promise<{ added: number; removed: number }> =>
    http.post(`/objects/${id}/customers`, input),
  nextCode: (): Promise<string> => accountObjectsApi.nextCode('employee'),
};
