/**
 * Công cụ dụng cụ (CCDC): Loại CCDC, Ghi tăng, Sổ theo dõi. Trường theo ảnh MISA 08/12/2026.
 * SQL v9 chưa có bảng nào cho phân hệ này, xem docs/HANDOVER.md.
 */
import type { ID, ISODate } from './common';
import { uid } from './id';

/** Loại công cụ dụng cụ, cây nhiều cấp ("Thuộc"). */
export interface ToolType {
  id: ID;
  code: string;
  name: string;
  parentId: ID | null;
  description: string;
  isActive: boolean;
}
export type ToolTypeInput = Omit<ToolType, 'id'>;

/** Tab "1. Đơn vị sử dụng". */
export interface ToolUsage {
  id: ID;
  departmentCode: string;
  departmentName: string;
  quantity: number;
}

/** Tab "2. Thiết lập phân bổ". */
export interface ToolAllocation {
  id: ID;
  /** Đối tượng phân bổ (đơn vị). */
  objectCode: string;
  objectName: string;
  /** Tỷ lệ phân bổ (%). */
  rate: number;
  expenseAccount: string;
  expenseItem: string;
}

/** Tab "3. Mô tả chi tiết". */
export interface ToolDescription {
  id: ID;
  description: string;
  serialNo: string;
}

/** Tab "4. Nguồn gốc hình thành": một dòng chứng từ. */
export interface ToolSource {
  id: ID;
  voucherDate: ISODate;
  voucherNo: string;
  description: string;
  debitAccount: string;
  creditAccount: string;
  amount: number;
}

/** Một CCDC đã ghi tăng. */
export interface Tool {
  id: ID;
  /** Số CT ghi tăng, ví dụ GTCC00219. */
  voucherNo: string;
  recordDate: ISODate;
  /** Mã CCDC, người dùng tự đặt. */
  code: string;
  name: string;
  typeId: ID | null;
  /** Nhóm CCDC (chưa rõ danh mục nguồn, nhập tự do). */
  groupName: string;
  reason: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  /** Thành tiền (giá trị ghi tăng). */
  amount: number;
  /** Số kỳ phân bổ. */
  periods: number;
  /** Số tiền phân bổ hàng kỳ. */
  periodAmount: number;
  /** TK chờ phân bổ. */
  pendingAccount: string;
  stopAllocation: boolean;
  usages: ToolUsage[];
  allocations: ToolAllocation[];
  descriptions: ToolDescription[];
  sources: ToolSource[];
  /** CCDC khai báo đầu kỳ (chuyển từ phần mềm cũ), không nằm ở danh sách Ghi tăng. */
  isOpening: boolean;
  /** Giá trị đã phân bổ lúc khai báo đầu kỳ. */
  openingAllocated: number;
  /** Số kỳ phân bổ còn lại lúc khai báo đầu kỳ. */
  openingRemainingPeriods: number;
}
export type ToolInput = Omit<Tool, 'id'>;

export const toolPeriodAmount = (amount: number, periods: number) => (periods > 0 ? Math.round(amount / periods) : 0);

/* ---------- Phân bổ chi phí (chứng từ PBCC) ---------- */

/** Một CCDC trên tab "1. Xác định mức chi phí". */
export interface CostAllocationItem {
  toolId: ID;
  code: string;
  name: string;
  typeName: string;
  /** TK chờ phân bổ của CCDC (TK Có của bút toán). */
  pendingAccount: string;
  /** Số tiền phân bổ của CCDC đang dùng. */
  amountInUse: number;
  /** Giá trị còn lại của CCDC ghi giảm (chưa có Ghi giảm nên luôn 0). */
  decreasedValue: number;
}

/** Một dòng tab "2. Phân bổ": phần của một CCDC chia cho một đối tượng. */
export interface CostDistribution {
  id: ID;
  toolId: ID;
  objectCode: string;
  objectName: string;
  /** Tỷ lệ (%). */
  rate: number;
  expenseAccount: string;
  expenseItem: string;
  statCode: string;
}

export interface CostAllocationVoucher {
  id: ID;
  /** Số chứng từ, ví dụ PBCC00059. */
  voucherNo: string;
  month: number;
  year: number;
  description: string;
  postingDate: ISODate;
  voucherDate: ISODate;
  referenceNote: string;
  items: CostAllocationItem[];
  distributions: CostDistribution[];
}
export type CostAllocationVoucherInput = Omit<CostAllocationVoucher, 'id'>;

export const costItemTotal = (item: Pick<CostAllocationItem, 'amountInUse' | 'decreasedValue'>) =>
  (Number(item.amountInUse) || 0) + (Number(item.decreasedValue) || 0);

/** Chia `total` theo tỷ lệ; đủ 100% thì dòng cuối nhận phần lẻ để cộng lại đúng bằng `total`. */
export function splitByRate(total: number, rates: number[]): number[] {
  const parts = rates.map((rate) => Math.round((total * (Number(rate) || 0)) / 100));
  const full = Math.round(rates.reduce((sum, r) => sum + (Number(r) || 0), 0)) === 100;
  if (full && parts.length > 0) parts[parts.length - 1] = total - parts.slice(0, -1).reduce((sum, p) => sum + p, 0);
  return parts;
}

/** Số tiền của từng dòng phân bổ, theo id dòng. */
export function distributionAmounts(voucher: Pick<CostAllocationVoucher, 'items' | 'distributions'>): Map<ID, number> {
  const result = new Map<ID, number>();
  for (const item of voucher.items) {
    const rows = voucher.distributions.filter((d) => d.toolId === item.toolId);
    splitByRate(costItemTotal(item), rows.map((d) => d.rate)).forEach((amount, i) => result.set(rows[i]!.id, amount));
  }
  return result;
}

/** Một dòng tab "3. Hạch toán". */
export interface CostJournalLine {
  id: ID;
  description: string;
  debitAccount: string;
  creditAccount: string;
  amount: number;
  departmentCode: string;
  expenseItem: string;
  statCode: string;
}

/** Bút toán: gộp theo đơn vị, TK chi phí (Nợ), TK chờ phân bổ (Có), khoản mục và mã thống kê. */
export function costJournal(voucher: Pick<CostAllocationVoucher, 'items' | 'distributions' | 'description'>): CostJournalLine[] {
  const amounts = distributionAmounts(voucher);
  const lines = new Map<string, CostJournalLine>();
  for (const row of voucher.distributions) {
    const item = voucher.items.find((i) => i.toolId === row.toolId);
    const amount = amounts.get(row.id) ?? 0;
    if (!item || amount === 0) continue;
    const key = [row.objectCode, row.expenseAccount, item.pendingAccount, row.expenseItem, row.statCode].join('|');
    const line = lines.get(key);
    if (line) line.amount += amount;
    else {
      lines.set(key, {
        id: key,
        description: voucher.description,
        debitAccount: row.expenseAccount,
        creditAccount: item.pendingAccount,
        amount,
        departmentCode: row.objectCode,
        expenseItem: row.expenseItem,
        statCode: row.statCode,
      });
    }
  }
  return [...lines.values()];
}

/* ---------- Giá trị còn lại ---------- */

type Allocations = Pick<CostAllocationVoucher, 'items'>[];

/** Giá trị đã phân bổ = số khai báo đầu kỳ + các chứng từ phân bổ. */
export const toolAllocated = (tool: Pick<Tool, 'id' | 'isOpening' | 'openingAllocated'>, vouchers: Allocations) =>
  (tool.isOpening ? tool.openingAllocated : 0) +
  vouchers.reduce((sum, v) => sum + v.items.filter((i) => i.toolId === tool.id).reduce((s, i) => s + costItemTotal(i), 0), 0);

export const toolRemaining = (tool: Pick<Tool, 'id' | 'amount' | 'isOpening' | 'openingAllocated'>, vouchers: Allocations) =>
  tool.amount - toolAllocated(tool, vouchers);

/** Số kỳ còn lại: mỗi chứng từ có phân bổ cho CCDC là một kỳ. */
export const toolRemainingPeriods = (tool: Pick<Tool, 'id' | 'periods' | 'isOpening' | 'openingRemainingPeriods'>, vouchers: Allocations) =>
  Math.max(
    0,
    (tool.isOpening ? tool.openingRemainingPeriods : tool.periods) -
      vouchers.filter((v) => v.items.some((i) => i.toolId === tool.id && costItemTotal(i) > 0)).length,
  );

export const createEmptyToolUsage = (): ToolUsage => ({ id: uid(), departmentCode: '', departmentName: '', quantity: 1 });
export const createEmptyToolAllocation = (): ToolAllocation => ({ id: uid(), objectCode: '', objectName: '', rate: 100, expenseAccount: '', expenseItem: '' });
export const createEmptyToolDescription = (): ToolDescription => ({ id: uid(), description: '', serialNo: '' });

/** Dòng hàng ở hộp "Chọn từ chứng từ xuất kho/ mua hàng". */
export interface ToolSourceLine {
  id: ID;
  itemCode: string;
  itemName: string;
  postingDate: ISODate;
  voucherDate: ISODate;
  voucherNo: string;
  debitAccount: string;
  creditAccount: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}
export type ToolSourceKind = 'otherIssue' | 'directPurchase';
export const TOOL_SOURCE_KIND_LABEL: Record<ToolSourceKind, string> = { otherIssue: 'Xuất kho khác', directPurchase: 'Mua hàng không qua kho' };

/** Dòng chứng từ ở hộp "Chọn chứng từ" nguồn gốc hình thành. */
export interface ToolSourceVoucher extends ToolSource {
  typeName: string;
  postingDate: ISODate;
}
