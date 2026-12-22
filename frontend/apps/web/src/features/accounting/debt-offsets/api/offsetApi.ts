import type { CollectionDrive, CollectionDriveInput, DebtDoc, DebtKind, DebtNetting, DebtOffset, DebtOffsetLine, ID, ISODate, OffsetPartnerRow, OffsetPreview } from '@foodland/shared';
import { http, query } from '@/shared/api/http';

export interface AmountOf {
  docId: ID;
  amount: number;
}

const base = '/debt-offsets';

export const offsetApi = {
  candidates: (kind: DebtKind, partnerId: ID, asOf: ISODate) =>
    http.get<{ payments: DebtDoc[]; debts: DebtDoc[] }>(`${base}/${kind}/candidates/${partnerId}${query({ asOf })}`),
  partners: (kind: DebtKind, asOf: ISODate) => http.get<OffsetPartnerRow[]>(`${base}/${kind}/partners${query({ asOf })}`),
  create: (kind: DebtKind, partnerId: ID, date: ISODate, payments: AmountOf[], debts: AmountOf[]) =>
    http.post<DebtOffset>(base, { kind, partnerId, date, payments, debts }),
  preview: (kind: DebtKind, partnerIds: ID[], date: ISODate) => http.post<OffsetPreview[]>(`${base}/preview`, { kind, partnerIds, date }),
  commit: (kind: DebtKind, date: ISODate, previews: OffsetPreview[]) =>
    http.post<{ count: number }>(`${base}/commit`, { kind, date, partnerIds: previews.map((p) => p.partnerId) }),
  lines: (kind: DebtKind, partnerId: ID) => http.get<(DebtOffsetLine & { offsetId: ID; offsetDate: ISODate })[]>(`${base}/${kind}/lines/${partnerId}`),
  remove: (kind: DebtKind, lineIds: ID[]) => http.post<{ count: number }>(`${base}/${kind}/remove`, { lineIds }),
  nettingPartners: (asOf: ISODate) =>
    http.get<{ id: ID; code: string; name: string; receivable: number; payable: number }[]>(`${base}/netting/partners${query({ asOf })}`),
  nettingDocs: (partnerId: ID, asOf: ISODate) =>
    http.get<{ receivables: DebtDoc[]; payables: DebtDoc[] }>(`${base}/netting/docs/${partnerId}${query({ asOf })}`),
  netting: (input: { partnerId: ID; code?: string; name?: string; date: ISODate; description?: string; receivables: AmountOf[]; payables: AmountOf[] }) =>
    http.post<DebtNetting>(`${base}/netting`, input),
  totalReceivable: (asOf: ISODate) => http.get<{ total: number }>(`${base}/drives/total-receivable${query({ asOf })}`).then((r) => r.total),
  createDrive: (input: CollectionDriveInput) => http.post<CollectionDrive>(`${base}/drives`, input),
};
