import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CashKind, CashListParams, CashMethod, CashVoucherInput, LiabilityKind } from '@foodland/shared';
import { cashApi } from '../api/cashApi';

export function useCashList(params: CashListParams) {
  return useQuery({ queryKey: ['cash-vouchers', params], queryFn: () => cashApi.list(params), staleTime: 0 });
}

export function useCashBalance(method: CashMethod, bankAccountId?: string | null) {
  return useQuery({ queryKey: ['cash-balance', method, bankAccountId ?? null], queryFn: () => cashApi.balance(method, bankAccountId), staleTime: 0 });
}

export function useCashVoucher(id: string | null) {
  return useQuery({
    queryKey: ['cash-voucher', id],
    queryFn: () => cashApi.get(id as string),
    enabled: id !== null,
    staleTime: 0,
  });
}

export function useSettleDocs(kind: CashKind, partnerId: string | null, asOf: string, enabled: boolean) {
  return useQuery({
    queryKey: ['settle-docs', kind, partnerId, asOf],
    queryFn: () => cashApi.settleDocs(kind, partnerId as string, asOf),
    enabled: enabled && partnerId !== null,
    staleTime: 0,
  });
}

/** Hóa đơn còn nợ của mọi đối tượng trong khoảng ngày chứng từ (hộp "hàng loạt"). */
export function useSettleDocsAll(kind: CashKind, range: { from: string; to: string } | null, asOf: string) {
  return useQuery({
    queryKey: ['settle-docs', kind, 'all', range, asOf],
    queryFn: () => cashApi.settleDocs(kind, null, asOf, range as { from: string; to: string }),
    enabled: range !== null,
    staleTime: 0,
  });
}

/** Phiếu thu, phiếu chi đổi sổ quỹ và công nợ. */
function useInvalidate() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ['cash-vouchers', 'cash-voucher', 'cash-balance', 'settle-docs', 'debts', 'reference-docs']) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };
}

export function useSaveCash() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: CashVoucherInput }) =>
      id ? cashApi.update(id, input) : cashApi.create(input),
    onSuccess: invalidate,
  });
}

export function useDeleteCash() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => cashApi.remove(id), onSuccess: invalidate });
}

export function useSettle() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: cashApi.settle, onSuccess: invalidate });
}

export function useLiabilities(kind: LiabilityKind) {
  return useQuery({ queryKey: ['cash-liabilities', kind], queryFn: () => cashApi.liabilities(kind), staleTime: 0 });
}

export function useImportTaxDocs(enabled: boolean) {
  return useQuery({ queryKey: ['cash-import-tax-docs'], queryFn: cashApi.importTaxDocs, enabled, staleTime: 0 });
}

export function usePayLiabilities() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: cashApi.payLiabilities, onSuccess: invalidate });
}

export function useSettleBatch() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: cashApi.settleBatch, onSuccess: invalidate });
}
