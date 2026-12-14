import type { AccountObject, AccountObjectInput, PartnerRole } from '@foodland/shared';
import { accountObjectsDb } from '@/mocks/accountObjectsDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const accountObjectsApi = {
  list: (): Promise<AccountObject[]> => accountObjectsDb.list(),
  create: (input: AccountObjectInput): Promise<AccountObject> => accountObjectsDb.create(input),
  update: (id: string, input: AccountObjectInput): Promise<AccountObject> => accountObjectsDb.update(id, input),
  remove: (id: string, role: PartnerRole): Promise<void> => accountObjectsDb.remove(id, role),
  nextCode: (role: PartnerRole): Promise<string> => accountObjectsDb.nextCode(role),
};
