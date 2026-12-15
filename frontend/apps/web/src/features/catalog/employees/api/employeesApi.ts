import type { AccountObject, AccountObjectInput } from '@foodland/shared';
import { accountObjectsApi } from '@/features/catalog/account-objects';

/** Nhân viên là các đối tượng có vai trò nhân viên (cùng bảng với khách hàng, nhà cung cấp). */
export const employeesApi = {
  async list(): Promise<AccountObject[]> {
    return (await accountObjectsApi.list()).filter((o) => o.isEmployee);
  },
  create: (input: AccountObjectInput): Promise<AccountObject> => accountObjectsApi.create(input),
  update: (id: string, input: AccountObjectInput): Promise<AccountObject> => accountObjectsApi.update(id, input),
  remove: (id: string): Promise<void> => accountObjectsApi.remove(id, 'employee'),
  nextCode: (): Promise<string> => accountObjectsApi.nextCode('employee'),
};
