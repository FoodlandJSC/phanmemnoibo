import {
  decreaseValueOf,
  toolDecreasedQuantity,
  toolQuantityLeft,
  toolRemaining,
  uid,
  type Tool,
  type ToolDecreaseCandidate,
  type ToolDecreaseLine,
  type ToolDecreaseVoucher,
  type ToolDecreaseVoucherInput,
} from '@foodland/shared';
import { clone, delay } from './delay';
import { nextNumber } from './numbering';
import { toolStore } from './toolStore';

/**
 * Mô phỏng backend của Ghi giảm CCDC. Giá trị đã ghi giảm không lưu ở CCDC: cộng từ các chứng từ này, rồi được
 * đưa vào chứng từ Phân bổ chi phí của tháng (cột "Giá trị còn lại của CCDC giảm").
 */
const others = (exceptId?: string) => toolStore.decreases.filter((v) => v.id !== exceptId);

function find(id: string): ToolDecreaseVoucher {
  const found = toolStore.decreases.find((v) => v.id === id);
  if (!found) throw new Error('Không tìm thấy chứng từ ghi giảm.');
  return found;
}

/** Số lượng đang dùng của CCDC ở từng đơn vị (chưa khai đơn vị thì cả số lượng còn lại, đơn vị trống). */
export function usageOf(tool: Tool, decreases: ToolDecreaseVoucher[], until?: string) {
  const usages = tool.usages.length ? tool.usages : [{ id: '', departmentCode: '', departmentName: '', quantity: tool.quantity }];
  const counted = until ? decreases.filter((v) => v.voucherDate <= until) : decreases;
  return usages.map((u) => ({ departmentCode: u.departmentCode, departmentName: u.departmentName, quantity: u.quantity - toolDecreasedQuantity(tool.id, counted, u.departmentCode) }));
}

/** Chứng từ này bị chặn sửa/xóa khi giá trị đã được đưa vào chứng từ phân bổ chi phí. */
function assertNotAbsorbed(voucher: ToolDecreaseVoucher) {
  const toolIds = new Set(voucher.lines.map((l) => l.toolId));
  const used = toolStore.costVouchers.find((c) => c.items.some((i) => toolIds.has(i.toolId) && (Number(i.decreasedValue) || 0) > 0));
  if (used) throw new Error(`Giá trị ghi giảm đã được đưa vào chứng từ phân bổ ${used.voucherNo}, xóa hoặc sửa chứng từ đó trước.`);
}

/** Tính lại giá trị còn lại của từng dòng, theo thứ tự dòng: dòng sau tính trên phần còn lại sau dòng trước. */
function priced(input: ToolDecreaseVoucherInput, exceptId?: string): ToolDecreaseLine[] {
  const before = others(exceptId);
  const left = new Map<string, { remaining: number; quantity: number }>();
  return input.lines.map((line) => {
    const tool = toolStore.tools.find((t) => t.id === line.toolId);
    if (!tool) throw new Error(`Không còn CCDC ${line.code}.`);
    if (input.voucherDate < tool.recordDate) throw new Error(`CCDC ${tool.code}: ngày chứng từ trước ngày ghi tăng.`);
    if (!(line.quantity > 0)) throw new Error(`CCDC ${tool.code}: số lượng ghi giảm phải lớn hơn 0.`);
    const usage = usageOf(tool, before).find((u) => u.departmentCode === line.departmentCode);
    if (!usage) throw new Error(`CCDC ${tool.code} không dùng ở đơn vị ${line.departmentCode || '(chưa khai)'}.`);
    const state = left.get(tool.id) ?? { remaining: toolRemaining(tool, toolStore.costVouchers, before), quantity: toolQuantityLeft(tool, before) };
    const sameUnit = input.lines.filter((l) => l.toolId === tool.id && l.departmentCode === line.departmentCode);
    if (sameUnit.length > 1) throw new Error(`CCDC ${tool.code} bị lặp ở cùng một đơn vị.`);
    if (line.quantity > usage.quantity) throw new Error(`CCDC ${tool.code}: ghi giảm ${line.quantity} nhưng đơn vị chỉ còn dùng ${usage.quantity}.`);
    const value = decreaseValueOf(state.remaining, state.quantity, line.quantity);
    left.set(tool.id, { remaining: state.remaining - value, quantity: state.quantity - line.quantity });
    return { ...line, id: line.id || uid(), code: tool.code, name: tool.name, quantityInUse: usage.quantity, remainingValue: value };
  });
}

function assertValid(input: ToolDecreaseVoucherInput, exceptId?: string) {
  const no = input.voucherNo.trim();
  if (!no) throw new Error('Nhập số chứng từ.');
  if (others(exceptId).some((v) => v.voucherNo.toLowerCase() === no.toLowerCase())) throw new Error(`Số chứng từ "${no}" đã tồn tại.`);
  if (!input.voucherDate) throw new Error('Chọn ngày chứng từ.');
  if (input.lines.length === 0) throw new Error('Chưa có CCDC nào để ghi giảm.');
}

export const toolDecreasesDb = {
  async list(): Promise<ToolDecreaseVoucher[]> {
    await delay(80);
    return clone([...toolStore.decreases].sort((a, b) => b.voucherDate.localeCompare(a.voucherDate) || b.voucherNo.localeCompare(a.voucherNo)));
  },
  async get(id: string): Promise<ToolDecreaseVoucher> {
    await delay(60);
    return clone(find(id));
  },
  /** CCDC còn dùng ở từng đơn vị, để chọn khi lập chứng từ. Sửa chứng từ thì không tính phần của chính nó. */
  async candidates(exceptId?: string): Promise<ToolDecreaseCandidate[]> {
    await delay(60);
    const before = others(exceptId);
    return clone(
      toolStore.tools
        .filter((t) => toolQuantityLeft(t, before) > 0)
        .sort((a, b) => a.code.localeCompare(b.code))
        .flatMap((tool) =>
          usageOf(tool, before)
            .filter((u) => u.quantity > 0)
            .map((u) => ({
              toolId: tool.id,
              code: tool.code,
              name: tool.name,
              unit: tool.unit,
              departmentCode: u.departmentCode,
              departmentName: u.departmentName,
              quantityInUse: u.quantity,
              toolRemaining: toolRemaining(tool, toolStore.costVouchers, before),
              toolQuantityLeft: toolQuantityLeft(tool, before),
            })),
        ),
    );
  },
  async create(input: ToolDecreaseVoucherInput): Promise<ToolDecreaseVoucher> {
    await delay();
    assertValid(input);
    const created: ToolDecreaseVoucher = { ...input, voucherNo: input.voucherNo.trim(), id: `gg-${uid()}`, lines: priced(input) };
    toolStore.decreases = [created, ...toolStore.decreases];
    return clone(created);
  },
  async update(id: string, input: ToolDecreaseVoucherInput): Promise<ToolDecreaseVoucher> {
    await delay();
    assertNotAbsorbed(find(id));
    assertValid(input, id);
    const updated: ToolDecreaseVoucher = { ...input, voucherNo: input.voucherNo.trim(), id, lines: priced(input, id) };
    toolStore.decreases = toolStore.decreases.map((v) => (v.id === id ? updated : v));
    return clone(updated);
  },
  async remove(id: string): Promise<void> {
    await delay();
    assertNotAbsorbed(find(id));
    toolStore.decreases = others(id);
  },
  /** [GIẢ ĐỊNH] Số tự sinh GGCC + 5 chữ số (ảnh: GGCC00052); sửa tay được. */
  async nextNo(): Promise<string> {
    await delay(60);
    return nextNumber('GGCC', 5, 51, toolStore.decreases.map((v) => v.voucherNo));
  },
};
