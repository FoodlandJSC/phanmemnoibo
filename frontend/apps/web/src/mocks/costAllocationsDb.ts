import {
  costItemTotal,
  toolQuantityLeft,
  toolRemaining,
  toolRemainingPeriods,
  toolUnabsorbedDecrease,
  uid,
  type CostAllocationItem,
  type CostAllocationVoucher,
  type CostAllocationVoucherInput,
  type CostDistribution,
  type Tool,
} from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { clone, delay } from './delay';
import { nextNumber } from './numbering';
import { toolStore } from './toolStore';

/**
 * Mô phỏng backend của Phân bổ chi phí CCDC. Giá trị đã phân bổ không lưu ở CCDC mà cộng từ các chứng từ này.
 */
function find(id: string): CostAllocationVoucher {
  const found = toolStore.costVouchers.find((v) => v.id === id);
  if (!found) throw new Error('Không tìm thấy chứng từ phân bổ.');
  return found;
}

const others = (exceptId?: string) => toolStore.costVouchers.filter((v) => v.id !== exceptId);
const endOfPeriod = (month: number, year: number) => dayjs(new Date(year, month - 1, 1)).endOf('month').format(ISO_DATE);
const typeNameOf = (tool: Tool) => toolStore.types.find((t) => t.id === tool.typeId)?.name ?? '';

/** Ghi giảm đến hết `until` (đến hết tháng tính chi phí), để phần giảm của tháng này được đưa vào chứng từ. */
const decreasesUntil = (until: string) => toolStore.decreases.filter((v) => v.voucherDate <= until);

/**
 * Mức phân bổ kỳ này: bằng số phân bổ hàng kỳ, theo tỷ lệ số lượng còn dùng; kỳ cuối (hoặc còn ít hơn) lấy hết phần còn lại
 * `[GIẢ ĐỊNH]`. Phần giá trị ghi giảm chưa vào chứng từ nào được tách riêng ở `decreasedOf`.
 */
function dueAmount(tool: Tool, until: string, exceptId?: string): number {
  const decreases = decreasesUntil(until);
  const remaining = toolRemaining(tool, others(exceptId), decreases);
  const left = toolQuantityLeft(tool, decreases);
  if (remaining <= 0 || left <= 0) return 0;
  if (toolRemainingPeriods(tool, others(exceptId)) <= 1) return remaining;
  return Math.min(Math.round((tool.periodAmount * left) / tool.quantity), remaining);
}

/** Giá trị còn lại của phần CCDC đã ghi giảm đến hết `until` mà chưa vào chứng từ phân bổ nào. */
const decreasedOf = (tool: Tool, until: string, exceptId?: string) => toolUnabsorbedDecrease(tool.id, others(exceptId), decreasesUntil(until));

/** Chia theo "Thiết lập phân bổ" của CCDC; chưa thiết lập thì theo đơn vị sử dụng, TK chi phí 6423 `[GIẢ ĐỊNH]`. */
function defaultDistribution(tool: Tool): CostDistribution[] {
  const row = (objectCode: string, objectName: string, rate: number, expenseAccount: string, expenseItem: string): CostDistribution => ({
    id: uid(),
    toolId: tool.id,
    objectCode,
    objectName,
    rate,
    expenseAccount,
    expenseItem,
    statCode: '',
  });
  if (tool.allocations.length > 0) return tool.allocations.map((a) => row(a.objectCode, a.objectName, a.rate, a.expenseAccount, a.expenseItem));
  if (tool.usages.length === 0) return [row('', '', 100, '6423', '')];
  const rates = tool.usages.map((u) => Math.round((u.quantity / tool.quantity) * 10000) / 100);
  rates[rates.length - 1] = Math.round((100 - rates.slice(0, -1).reduce((s, r) => s + r, 0)) * 100) / 100;
  return tool.usages.map((u, i) => row(u.departmentCode, u.departmentName, rates[i]!, '6423', ''));
}

function assertValid(input: CostAllocationVoucherInput, exceptId?: string) {
  const no = input.voucherNo.trim();
  if (!no) throw new Error('Nhập số chứng từ.');
  if (others(exceptId).some((v) => v.voucherNo.toLowerCase() === no.toLowerCase())) throw new Error(`Số chứng từ "${no}" đã tồn tại.`);
  const existing = others(exceptId).find((v) => v.month === input.month && v.year === input.year);
  if (existing) throw new Error(`Tháng ${input.month}/${input.year} đã phân bổ ở chứng từ ${existing.voucherNo}.`);
  if (input.postingDate < input.voucherDate) throw new Error('Ngày hạch toán không được trước ngày chứng từ.');
  if (!input.items.some((i) => costItemTotal(i) > 0)) throw new Error('Không có CCDC nào có số tiền phân bổ.');
  for (const item of input.items) {
    const tool = toolStore.tools.find((t) => t.id === item.toolId);
    if (!tool) throw new Error(`Không còn CCDC ${item.code}.`);
    const total = costItemTotal(item);
    if (total < 0 || total > toolRemaining(tool, others(exceptId))) throw new Error(`CCDC ${item.code}: số phân bổ vượt giá trị còn lại.`);
    if (total === 0) continue;
    const rows = input.distributions.filter((d) => d.toolId === item.toolId);
    if (rows.length === 0) throw new Error(`CCDC ${item.code} chưa được phân bổ cho đối tượng nào.`);
    if (rows.some((d) => !d.objectCode || !d.expenseAccount)) throw new Error(`CCDC ${item.code}: chọn đối tượng phân bổ và TK chi phí.`);
    if (Math.abs(rows.reduce((s, d) => s + d.rate, 0) - 100) > 0.01) throw new Error(`CCDC ${item.code}: tổng tỷ lệ phân bổ phải bằng 100%.`);
  }
}

export const costAllocationsDb = {
  async list(): Promise<CostAllocationVoucher[]> {
    await delay(80);
    return clone([...toolStore.costVouchers].sort((a, b) => b.postingDate.localeCompare(a.postingDate) || b.voucherNo.localeCompare(a.voucherNo)));
  },
  async get(id: string): Promise<CostAllocationVoucher> {
    await delay(60);
    return clone(find(id));
  },
  /** Chứng từ đã có của một tháng, để mở thay vì lập trùng. */
  async findByPeriod(month: number, year: number): Promise<CostAllocationVoucher | null> {
    await delay(40);
    return clone(toolStore.costVouchers.find((v) => v.month === month && v.year === year) ?? null);
  },
  /** Đề xuất cho tháng: mọi CCDC đã ghi tăng đến cuối tháng, còn giá trị và không "Ngừng phân bổ". */
  async propose(month: number, year: number): Promise<{ items: CostAllocationItem[]; distributions: CostDistribution[] }> {
    await delay();
    const until = endOfPeriod(month, year);
    const chosen = toolStore.tools
      .filter((t) => t.recordDate <= until)
      .map((tool) => ({ tool, amount: tool.stopAllocation ? 0 : dueAmount(tool, until), decreased: decreasedOf(tool, until) }))
      .filter((x) => x.amount + x.decreased > 0)
      .sort((a, b) => a.tool.code.localeCompare(b.tool.code));
    return clone({
      items: chosen.map(({ tool, amount, decreased }) => ({
        toolId: tool.id,
        code: tool.code,
        name: tool.name,
        typeName: typeNameOf(tool),
        pendingAccount: tool.pendingAccount,
        amountInUse: amount,
        decreasedValue: decreased,
      })),
      distributions: chosen.flatMap(({ tool }) => defaultDistribution(tool)),
    });
  },
  async create(input: CostAllocationVoucherInput): Promise<CostAllocationVoucher> {
    await delay();
    assertValid(input);
    const created: CostAllocationVoucher = { ...input, voucherNo: input.voucherNo.trim(), id: `pb-${uid()}` };
    toolStore.costVouchers = [created, ...toolStore.costVouchers];
    return clone(created);
  },
  async update(id: string, input: CostAllocationVoucherInput): Promise<CostAllocationVoucher> {
    await delay();
    find(id);
    assertValid(input, id);
    const updated: CostAllocationVoucher = { ...input, voucherNo: input.voucherNo.trim(), id };
    toolStore.costVouchers = toolStore.costVouchers.map((v) => (v.id === id ? updated : v));
    return clone(updated);
  },
  async remove(id: string): Promise<void> {
    await delay();
    find(id);
    toolStore.costVouchers = others(id);
  },
  /** [GIẢ ĐỊNH] Số tự sinh PBCC + 5 chữ số (ảnh: PBCC00059); sửa tay được. */
  async nextNo(): Promise<string> {
    await delay(60);
    return nextNumber('PBCC', 5, 58, toolStore.costVouchers.map((v) => v.voucherNo));
  },
};
