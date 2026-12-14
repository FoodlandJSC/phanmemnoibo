import {
  cashDocLabel,
  PURCHASE_VOUCHER_TYPE_LABEL,
  toolAllocated,
  toolDecreasedQuantity,
  uid,
  type Tool,
  type ToolBulkRow,
  type ToolInput,
  type ToolSourceKind,
  type ToolSourceLine,
  type ToolSourceVoucher,
  type ToolType,
  type ToolTypeInput,
} from '@foodland/shared';
import { cashStore } from './cashStore';
import { clone, delay } from './delay';
import { nextNumber } from './numbering';
import { purchaseStore } from './purchaseStore';
import { toolStore } from './toolStore';

/* ---------- Loại công cụ dụng cụ ---------- */

function findType(id: string): ToolType {
  const found = toolStore.types.find((t) => t.id === id);
  if (!found) throw new Error('Không tìm thấy loại công cụ dụng cụ.');
  return found;
}

function assertType(input: ToolTypeInput, exceptId?: string) {
  if (toolStore.types.some((t) => t.id !== exceptId && t.code.toLowerCase() === input.code.trim().toLowerCase())) {
    throw new Error(`Mã loại "${input.code}" đã tồn tại.`);
  }
  let parentId = input.parentId;
  while (parentId) {
    if (parentId === exceptId) throw new Error('Không thể đặt loại vào chính nó hoặc loại con của nó.');
    parentId = findType(parentId).parentId;
  }
}

export const toolTypesDb = {
  async list(): Promise<ToolType[]> {
    await delay(60);
    return clone(toolStore.types);
  },
  async create(input: ToolTypeInput): Promise<ToolType> {
    await delay();
    assertType(input);
    const created: ToolType = { ...input, id: `tt-${uid()}` };
    toolStore.types = [...toolStore.types, created];
    return clone(created);
  },
  async update(id: string, input: ToolTypeInput): Promise<ToolType> {
    await delay();
    findType(id);
    assertType(input, id);
    const updated: ToolType = { ...input, id };
    toolStore.types = toolStore.types.map((t) => (t.id === id ? updated : t));
    return clone(updated);
  },
  async setActive(id: string, isActive: boolean): Promise<void> {
    await delay();
    findType(id);
    toolStore.types = toolStore.types.map((t) => (t.id === id ? { ...t, isActive } : t));
  },
  /** [GIẢ ĐỊNH] Không xóa loại còn loại con hoặc đang có CCDC. */
  async remove(id: string): Promise<void> {
    await delay();
    findType(id);
    if (toolStore.types.some((t) => t.parentId === id)) throw new Error('Loại đang có loại con, không thể xóa.');
    if (toolStore.tools.some((t) => t.typeId === id)) throw new Error('Loại đang có công cụ dụng cụ, không thể xóa. Hãy tích "Ngừng theo dõi".');
    toolStore.types = toolStore.types.filter((t) => t.id !== id);
  },
};

/* ---------- Công cụ dụng cụ ---------- */

function findTool(id: string): Tool {
  const found = toolStore.tools.find((t) => t.id === id);
  if (!found) throw new Error('Không tìm thấy công cụ dụng cụ.');
  return found;
}

function assertTool(input: ToolInput, exceptId?: string) {
  const others = toolStore.tools.filter((t) => t.id !== exceptId);
  if (!input.voucherNo.trim()) throw new Error('Nhập số chứng từ ghi tăng.');
  if (!input.isOpening && others.some((t) => t.voucherNo.toLowerCase() === input.voucherNo.trim().toLowerCase())) {
    throw new Error(`Số chứng từ "${input.voucherNo}" đã tồn tại.`);
  }
  if (!input.code.trim()) throw new Error('Nhập mã công cụ dụng cụ.');
  if (others.some((t) => t.code.toLowerCase() === input.code.trim().toLowerCase())) throw new Error(`Mã CCDC "${input.code}" đã tồn tại.`);
  if (!input.name.trim()) throw new Error('Nhập tên công cụ dụng cụ.');
  if (exceptId) {
    const spread = toolAllocated({ id: exceptId, isOpening: false, openingAllocated: 0 }, toolStore.costVouchers);
    const opening = input.isOpening ? input.openingAllocated : 0;
    if (spread > 0 && input.amount < spread + opening) throw new Error('Thành tiền không được nhỏ hơn giá trị đã phân bổ.');
  }
  if (!(input.quantity > 0)) throw new Error('Số lượng phải lớn hơn 0.');
  if (exceptId && input.quantity < toolDecreasedQuantity(exceptId, toolStore.decreases)) throw new Error('Số lượng không được nhỏ hơn số lượng đã ghi giảm.');
  if (!(input.periods >= 1)) throw new Error('Số kỳ phân bổ phải từ 1 trở lên.');
  if (input.isOpening) {
    if (input.openingAllocated < 0 || input.openingAllocated > input.amount) throw new Error('Giá trị đã phân bổ phải từ 0 đến thành tiền.');
    if (input.openingRemainingPeriods < 0 || input.openingRemainingPeriods > input.periods) throw new Error('Số kỳ phân bổ còn lại phải từ 0 đến số kỳ phân bổ.');
  }
  // [GIẢ ĐỊNH] Đã khai đơn vị sử dụng thì tổng số lượng phải bằng số lượng ghi tăng; tỷ lệ phân bổ phải đủ 100%.
  if (input.usages.length > 0 && input.usages.reduce((sum, u) => sum + u.quantity, 0) !== input.quantity) {
    throw new Error('Tổng số lượng ở "Đơn vị sử dụng" phải bằng số lượng ghi tăng.');
  }
  if (input.allocations.length > 0 && Math.round(input.allocations.reduce((sum, a) => sum + a.rate, 0)) !== 100) {
    throw new Error('Tổng tỷ lệ phân bổ phải bằng 100%.');
  }
}

export const toolsDb = {
  async list(): Promise<Tool[]> {
    await delay(80);
    return clone([...toolStore.tools].sort((a, b) => b.recordDate.localeCompare(a.recordDate) || b.voucherNo.localeCompare(a.voucherNo)));
  },
  async get(id: string): Promise<Tool> {
    await delay(60);
    return clone(findTool(id));
  },
  async create(input: ToolInput): Promise<Tool> {
    await delay();
    assertTool(input);
    const created: Tool = { ...input, id: `tl-${uid()}` };
    toolStore.tools = [created, ...toolStore.tools];
    return clone(created);
  },
  async update(id: string, input: ToolInput): Promise<Tool> {
    await delay();
    findTool(id);
    assertTool(input, id);
    const updated: Tool = { ...input, id };
    toolStore.tools = toolStore.tools.map((t) => (t.id === id ? updated : t));
    return clone(updated);
  },
  async remove(id: string): Promise<void> {
    await delay();
    findTool(id);
    const used = toolStore.costVouchers.find((v) => v.items.some((i) => i.toolId === id));
    if (used) throw new Error(`CCDC đã có trong chứng từ phân bổ ${used.voucherNo}, xóa chứng từ đó trước.`);
    const decreased = toolStore.decreases.find((v) => v.lines.some((l) => l.toolId === id));
    if (decreased) throw new Error(`CCDC đã có trong chứng từ ghi giảm ${decreased.voucherNo}, xóa chứng từ đó trước.`);
    toolStore.tools = toolStore.tools.filter((t) => t.id !== id);
  },
  /** [GIẢ ĐỊNH] Số tự sinh GTCC + 5 chữ số (ảnh: GTCC00219); sửa tay được. */
  async nextNo(): Promise<string> {
    await delay(60);
    return nextNumber('GTCC', 5, 218, toolStore.tools.map((t) => t.voucherNo));
  },

  /**
   * Ghi tăng hàng loạt: lưu cả lô hoặc không lưu gì (một dòng sai thì cả lô không vào). Thông báo lỗi ghi rõ dòng thứ mấy.
   */
  async createMany(rows: ToolBulkRow[]): Promise<Tool[]> {
    await delay();
    if (rows.length === 0) throw new Error('Chưa có CCDC nào để ghi tăng.');
    const snapshot = toolStore.tools;
    const created: Tool[] = [];
    try {
      rows.forEach((row, i) => {
        const input: ToolInput = {
          ...row,
          typeId: row.typeId ?? null,
          descriptions: [],
          stopAllocation: false,
          isOpening: false,
          openingAllocated: 0,
          openingRemainingPeriods: 0,
        };
        try {
          assertTool(input);
        } catch (error) {
          throw new Error(`Dòng ${i + 1}: ${error instanceof Error ? error.message : 'không hợp lệ.'}`);
        }
        const tool: Tool = { ...input, id: `tl-${uid()}` };
        created.push(tool);
        toolStore.tools = [tool, ...toolStore.tools];
      });
    } catch (error) {
      toolStore.tools = snapshot;
      throw error;
    }
    return clone(created);
  },
  /** Mã CCDC và số chứng từ ghi tăng kế tiếp cho `count` dòng; `taken` là các mã, số đang có trong hộp nhập. */
  async nextCodes(count: number, taken: { codes: string[]; voucherNos: string[] }): Promise<{ codes: string[]; voucherNos: string[] }> {
    await delay(60);
    const codes = [...toolStore.tools.map((t) => t.code), ...taken.codes];
    const nos = [...toolStore.tools.map((t) => t.voucherNo), ...taken.voucherNos];
    const out = { codes: [] as string[], voucherNos: [] as string[] };
    for (let i = 0; i < count; i += 1) {
      const code = nextNumber('CCDC', 5, 0, codes);
      const no = nextNumber('GTCC', 5, 218, nos);
      codes.push(code);
      nos.push(no);
      out.codes.push(code);
      out.voucherNos.push(no);
    }
    return out;
  },

  /** Dòng hàng chọn làm CCDC. "Xuất kho khác" để trống: chưa có form phiếu xuất kho khác. */
  async sourceLines(kind: ToolSourceKind, from: string, to: string): Promise<ToolSourceLine[]> {
    await delay();
    if (kind === 'otherIssue') return [];
    return clone(
      purchaseStore.vouchers
        .filter((v) => v.type === 'direct' && v.postingDate >= from && v.postingDate <= to)
        .flatMap((v) =>
          v.lines.map((l) => ({
            id: `${v.id}-${l.id}`,
            itemCode: l.itemCode,
            itemName: l.itemName,
            postingDate: v.postingDate,
            voucherDate: v.voucherDate,
            voucherNo: v.voucherNo,
            debitAccount: l.debitAccount,
            creditAccount: l.creditAccount,
            unit: l.unit,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            amount: l.amount,
          })),
        ),
    );
  },

  /** Dòng chứng từ chi phí để chọn làm "Nguồn gốc hình thành": chứng từ mua hàng và phiếu chi. */
  async sourceVouchers(from: string, to: string): Promise<ToolSourceVoucher[]> {
    await delay();
    const purchases = purchaseStore.vouchers.flatMap((v) =>
      v.lines.map((l) => ({
        id: `${v.id}-${l.id}`,
        typeName: PURCHASE_VOUCHER_TYPE_LABEL[v.type].replace(/^\d+\.\s*/, ''),
        postingDate: v.postingDate,
        voucherDate: v.voucherDate,
        voucherNo: v.voucherNo,
        description: v.description || l.itemName,
        debitAccount: l.debitAccount,
        creditAccount: l.creditAccount,
        amount: l.amount,
      })),
    );
    const payments = cashStore.vouchers
      .filter((v) => v.kind === 'payment')
      .flatMap((v) =>
        v.lines.map((l) => ({
          id: `${v.id}-${l.id}`,
          typeName: cashDocLabel(v.kind, v.method, v.bankPayMethod),
          postingDate: v.postingDate,
          voucherDate: v.voucherDate,
          voucherNo: v.voucherNo,
          description: l.description,
          debitAccount: l.debitAccount,
          creditAccount: l.creditAccount,
          amount: l.amount,
        })),
      );
    return clone(
      [...purchases, ...payments]
        .filter((r) => r.postingDate >= from && r.postingDate <= to)
        .sort((a, b) => b.postingDate.localeCompare(a.postingDate)),
    );
  },
};
