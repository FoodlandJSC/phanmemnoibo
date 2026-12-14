import {
  cashCountDenominationAmount,
  type CashCountDetail,
  type CashCount,
  type CashCountInput,
  type CashReconcileRow,
  uid,
} from '@foodland/shared';
import { cashCountStore } from './cashCountStore';
import { cashDb } from './cashDb';
import { clone, delay } from './delay';
import { nextNumber } from './numbering';

/**
 * Mô phỏng backend của Quỹ → Kiểm kê. Số dư theo sổ chốt lúc kiểm = tồn quỹ tiền mặt đến ngày kiểm kê đến.
 * Kết quả đối chiếu: chưa có "Ghi sổ quỹ" của thủ quỹ nên mọi phiếu đều chưa có số quỹ (cột số quỹ để trống, 0).
 */
const find = (id: string): CashCount => {
  const found = cashCountStore.counts.find((c) => c.id === id);
  if (!found) throw new Error('Không tìm thấy biên bản kiểm kê quỹ.');
  return found;
};

const detail = (count: CashCount): CashCountDetail => ({ ...count, adjustVoucherNo: count.adjustVoucherId ? cashDb.numberOf(count.adjustVoucherId) : '' });

function assertValid(input: CashCountInput, exceptId?: string) {
  const no = input.countNo.trim();
  if (!no) throw new Error('Nhập số biên bản.');
  if (cashCountStore.counts.some((c) => c.id !== exceptId && c.countNo.toLowerCase() === no.toLowerCase())) throw new Error(`Số "${no}" đã tồn tại.`);
  if (input.countDate < input.toDate) throw new Error('Ngày kiểm kê không được nhỏ hơn ngày "Kiểm kê đến ngày".');
  if (input.adjustVoucherId && !input.isResolved) throw new Error('Đã có phiếu xử lý chênh lệch thì phải để "Đã xử lý chênh lệch".');
  if (input.denominations.some((d) => !(Number(d.denomination) > 0))) throw new Error('Mệnh giá phải lớn hơn 0.');
  if (input.denominations.some((d) => Number(d.quantity) < 0)) throw new Error('Số lượng không được âm.');
}

const normalize = (input: CashCountInput): CashCountInput => ({
  ...input,
  countNo: input.countNo.trim(),
  denominations: input.denominations.map((d) => ({ ...d, amount: cashCountDenominationAmount(d) })),
});

export const cashCountsDb = {
  async list(): Promise<CashCount[]> {
    await delay(80);
    return clone([...cashCountStore.counts].sort((a, b) => b.countDate.localeCompare(a.countDate) || b.countNo.localeCompare(a.countNo)));
  },

  async get(id: string): Promise<CashCountDetail> {
    await delay(60);
    return clone(detail(find(id)));
  },

  async create(input: CashCountInput): Promise<CashCount> {
    await delay();
    assertValid(input);
    const created: CashCount = { ...normalize(input), id: `cc-${uid()}` };
    cashCountStore.counts = [created, ...cashCountStore.counts];
    return clone(created);
  },

  async update(id: string, input: CashCountInput): Promise<CashCount> {
    await delay();
    find(id);
    assertValid(input, id);
    const updated: CashCount = { ...normalize(input), id };
    cashCountStore.counts = cashCountStore.counts.map((c) => (c.id === id ? updated : c));
    return clone(updated);
  },

  async remove(id: string): Promise<void> {
    await delay();
    find(id);
    cashCountStore.counts = cashCountStore.counts.filter((c) => c.id !== id);
  },

  /** [GIẢ ĐỊNH] Số tự sinh KKQ + 5 chữ số; sửa tay được. */
  async nextNo(): Promise<string> {
    await delay(60);
    return nextNumber('KKQ', 5, 0, cashCountStore.counts.map((c) => c.countNo));
  },

  /** I. Số dư theo sổ kế toán tiền mặt đến hết ngày kiểm kê đến. */
  async bookBalance(toDate: string): Promise<number> {
    return cashDb.balance('cash', toDate);
  },

  /** Gắn phiếu thu, chi vừa lập vào biên bản và đánh dấu đã xử lý chênh lệch. */
  async linkAdjustment(id: string, voucherId: string): Promise<CashCount> {
    await delay(60);
    const count = find(id);
    const linked: CashCount = { ...count, adjustVoucherId: voucherId, isResolved: true };
    cashCountStore.counts = cashCountStore.counts.map((c) => (c.id === id ? linked : c));
    return clone(linked);
  },

  /** Bảng "Đối chiếu chênh lệch ghi chép giữa kế toán và thủ quỹ". */
  async reconcile(toDate: string): Promise<CashReconcileRow[]> {
    await delay();
    return clone(
      cashDb.ledger(toDate).map((r) => ({
        id: r.id,
        source: r.source,
        kind: r.kind,
        postingDate: r.postingDate,
        voucherNo: r.voucherNo,
        description: r.description,
        amount: r.amount,
      })),
    );
  },
};

