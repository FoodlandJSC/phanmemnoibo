import type { Partner, PartnerGroup, PartnerGroupInput } from '@foodland/shared';
import { catalogApi, type CatalogApi } from '@/shared/api/catalog';
import { http } from '@/shared/api/http';

interface PartnerGroupsApi extends CatalogApi<PartnerGroup, PartnerGroupInput> {
  listPartners: () => Promise<Partner[]>;
}

export const partnerGroupsApi: PartnerGroupsApi = { ...catalogApi<PartnerGroup, PartnerGroupInput>('partner-groups'), listPartners: () => http.get<Partner[]>('/objects/partners') };
