import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DebtKind, ISODate, OffsetPreview } from '@foodland/shared';
import type { AmountOf } from '@/mocks/offsetDb';
import { offsetApi } from '../api/offsetApi';

/** Mọi thay đổi ở đây đổi công nợ: làm mới các truy vấn công nợ, báo cáo. */
function useRefresh() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all(
      ['offset', 'debts', 'report'].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ),
    );
}

export function useOffsetCandidates(kind: DebtKind, partnerId: string | null, asOf: ISODate) {
  return useQuery({
    queryKey: ['offset', 'candidates', kind, partnerId, asOf],
    queryFn: () => offsetApi.candidates(kind, partnerId as string, asOf),
    enabled: partnerId !== null,
    staleTime: 0,
  });
}

export function useOffsetPartners(kind: DebtKind, asOf: ISODate | null) {
  return useQuery({
    queryKey: ['offset', 'partners', kind, asOf],
    queryFn: () => offsetApi.partners(kind, asOf as ISODate),
    enabled: asOf !== null,
    staleTime: 0,
  });
}

export function useCreateOffset(kind: DebtKind) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (a: {
      partnerId: string;
      date: ISODate;
      payments: AmountOf[];
      debts: AmountOf[];
    }) => offsetApi.create(kind, a.partnerId, a.date, a.payments, a.debts),
    onSuccess: refresh,
  });
}

export function usePreviewOffset(kind: DebtKind) {
  return useMutation({
    mutationFn: (a: { partnerIds: string[]; date: ISODate }) =>
      offsetApi.preview(kind, a.partnerIds, a.date),
  });
}

export function useCommitOffset(kind: DebtKind) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (a: { date: ISODate; previews: OffsetPreview[] }) =>
      offsetApi.commit(kind, a.date, a.previews),
    onSuccess: refresh,
  });
}

export function useOffsetLines(kind: DebtKind, partnerId: string | null) {
  return useQuery({
    queryKey: ['offset', 'lines', kind, partnerId],
    queryFn: () => offsetApi.lines(kind, partnerId as string),
    enabled: partnerId !== null,
    staleTime: 0,
  });
}

export function useRemoveOffset(kind: DebtKind) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (lineIds: string[]) => offsetApi.remove(kind, lineIds),
    onSuccess: refresh,
  });
}

export function useNettingPartners(asOf: ISODate) {
  return useQuery({
    queryKey: ['offset', 'netting-partners', asOf],
    queryFn: () => offsetApi.nettingPartners(asOf),
    staleTime: 0,
  });
}

export function useNettingDocs(partnerId: string | null, asOf: ISODate) {
  return useQuery({
    queryKey: ['offset', 'netting-docs', partnerId, asOf],
    queryFn: () => offsetApi.nettingDocs(partnerId as string, asOf),
    enabled: partnerId !== null,
    staleTime: 0,
  });
}

export function useNetting() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: offsetApi.netting, onSuccess: refresh });
}

export function useReceivableTotal(asOf: ISODate) {
  return useQuery({
    queryKey: ['debts', 'receivable-total', asOf],
    queryFn: () => offsetApi.totalReceivable(asOf),
    staleTime: 0,
  });
}

export function useCreateDrive() {
  return useMutation({ mutationFn: offsetApi.createDrive });
}
