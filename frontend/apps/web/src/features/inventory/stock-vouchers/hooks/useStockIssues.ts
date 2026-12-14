import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { computeSalesLine, type SalesVoucher, type SalesVoucherInput, type StockIssueDocInput } from '@foodland/shared';
import { salesVouchersApi } from '@/features/sales/sales-vouchers';
import { stockIssuesApi } from '../api/stockIssuesApi';

export function useStockIssue(id: string | null) {
  return useQuery({
    queryKey: ['stock-issue', id],
    queryFn: () => stockIssuesApi.get(id as string),
    enabled: id !== null,
    staleTime: 0,
  });
}

/** Phiếu xuất đổi tồn kho nên phải nạp lại các nơi đang xem tồn. */
function useInvalidate() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ['stock-vouchers', 'stock-issue', 'stock', 'items', 'waiting']) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };
}

export function useSaveStockIssue() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: StockIssueDocInput }) =>
      id ? stockIssuesApi.update(id, input) : stockIssuesApi.create(input),
    onSuccess: invalidate,
  });
}

export function useDeleteStockIssue() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => stockIssuesApi.remove(id), onSuccess: invalidate });
}

/** Chứng từ bán chưa có phiếu xuất, cho ô "Nhập CT bán hàng" của phiếu xuất loại Bán hàng. */
export function usePendingSalesIssue(enabled: boolean) {
  return useQuery({
    queryKey: ['sales-pending-issue'],
    queryFn: () => salesVouchersApi.pendingIssue(),
    enabled,
    staleTime: 0,
  });
}

/** Phiếu xuất bán hàng là phần xuất kho của chứng từ bán, nên lưu, xóa đều sửa chứng từ bán đó. */
function useInvalidateSales() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ['sales-pending-issue', 'sales-vouchers', 'sales-voucher', 'stock', 'stock-vouchers', 'items', 'waiting']) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };
}

export function useSaveSalesIssue() {
  const invalidate = useInvalidateSales();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: SalesVoucherInput }) => salesVouchersApi.update(id, input),
    onSuccess: invalidate,
  });
}

/** Chứng từ bán ở dạng chưa xuất: bỏ lô, bỏ chờ hàng, ngày phiếu xuất về ngày chứng từ bán. */
function notIssuedInput(voucher: SalesVoucher): SalesVoucherInput {
  const { id, ...rest } = voucher;
  void id;
  return {
    ...rest,
    isIssueStock: false,
    issueNo: '',
    issueDate: voucher.voucherDate,
    issuePostingDate: voucher.postingDate,
    lines: voucher.lines.map((l) =>
      computeSalesLine({ ...l, lotId: null, receiptNo: '', unitCost: 0, lotNo: '', expiryDate: null, waiting: false }),
    ),
  };
}

/** Xóa phiếu xuất bán hàng: chứng từ bán vẫn giữ, hàng trả lại tồn. */
export function useCancelSalesIssue() {
  const invalidate = useInvalidateSales();
  return useMutation({
    mutationFn: async (voucherId: string) => salesVouchersApi.update(voucherId, notIssuedInput(await salesVouchersApi.get(voucherId))),
    onSuccess: invalidate,
  });
}
