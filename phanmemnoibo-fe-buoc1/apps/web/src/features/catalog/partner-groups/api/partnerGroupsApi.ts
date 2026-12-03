import type { Partner, PartnerGroup, PartnerGroupInput } from '@foodland/shared';
import { partnerGroupsDb } from '@/mocks/partnerGroupsDb';
import { accountObjectsDb } from '@/mocks/accountObjectsDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const partnerGroupsApi = {
  list: (): Promise<PartnerGroup[]> => partnerGroupsDb.list(),
  listPartners: (): Promise<Partner[]> => accountObjectsDb.listPartners(),
  create: (input: PartnerGroupInput): Promise<PartnerGroup> => partnerGroupsDb.create(input),
  update: (id: string, input: PartnerGroupInput): Promise<PartnerGroup> => partnerGroupsDb.update(id, input),
  setActive: (id: string, isActive: boolean): Promise<void> => partnerGroupsDb.setActive(id, isActive),
  remove: (id: string): Promise<void> => partnerGroupsDb.remove(id),
};
