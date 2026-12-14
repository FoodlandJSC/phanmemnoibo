import type { AccountObject, AccountObjectInput } from '@foodland/shared';
import { accountObjectsDb } from '@/mocks/accountObjectsDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const employeesApi = {
  async list(): Promise<AccountObject[]> {
    return (await accountObjectsDb.list()).filter((o) => o.isEmployee);
  },
  create: (input: AccountObjectInput): Promise<AccountObject> => accountObjectsDb.create(input),
  update: (id: string, input: AccountObjectInput): Promise<AccountObject> => accountObjectsDb.update(id, input),
  remove: (id: string): Promise<void> => accountObjectsDb.remove(id, 'employee'),
  nextCode: (): Promise<string> => accountObjectsDb.nextCode('employee'),
};
