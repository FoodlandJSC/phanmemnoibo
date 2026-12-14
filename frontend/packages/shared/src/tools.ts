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
type Decreases = Pick<ToolDecreaseVoucher, 'voucherDate' | 'lines'>[];

/** Giá trị đã phân bổ = số khai báo đầu kỳ + các chứng từ phân bổ. */
export const toolAllocated = (tool: Pick<Tool, 'id' | 'isOpening' | 'openingAllocated'>, vouchers: Allocations) =>
  (tool.isOpening ? tool.openingAllocated : 0) +
  vouchers.reduce((sum, v) => sum + v.items.filter((i) => i.toolId === tool.id).reduce((s, i) => s + costItemTotal(i), 0), 0);

/** Số lượng đã ghi giảm của CCDC (theo đơn vị sử dụng nếu có `departmentCode`). */
export const toolDecreasedQuantity = (toolId: ID, decreases: Decreases, departmentCode?: string) =>
  decreases.reduce(
    (sum, v) => sum + v.lines.filter((l) => l.toolId === toolId && (departmentCode === undefined || l.departmentCode === departmentCode)).reduce((s, l) => s + l.quantity, 0),
    0,
  );

/** Giá trị còn lại của phần đã ghi giảm. */
export const toolDecreasedValue = (toolId: ID, decreases: Decreases) =>
  decreases.reduce((sum, v) => sum + v.lines.filter((l) => l.toolId === toolId).reduce((s, l) => s + l.remainingValue, 0), 0);

/**
 * Giá trị ghi giảm chưa được đưa vào chứng từ phân bổ nào. Chứng từ phân bổ tính phần này vào `decreasedValue`
 * (cột "Giá trị còn lại của CCDC giảm") nên trừ đi để không đếm hai lần.
 */
export const toolUnabsorbedDecrease = (toolId: ID, vouchers: Allocations, decreases: Decreases) => {
  const absorbed = vouchers.reduce((sum, v) => sum + v.items.filter((i) => i.toolId === toolId).reduce((s, i) => s + (Number(i.decreasedValue) || 0), 0), 0);
  return Math.max(0, toolDecreasedValue(toolId, decreases) - absorbed);
};

/** Số lượng còn dùng = số lượng ghi tăng trừ số đã ghi giảm. */
export const toolQuantityLeft = (tool: Pick<Tool, 'id' | 'quantity'>, decreases: Decreases = []) => tool.quantity - toolDecreasedQuantity(tool.id, decreases);

/** Giá trị còn lại = thành tiền - đã phân bổ - phần ghi giảm chưa đưa vào chứng từ phân bổ. */
export const toolRemaining = (tool: Pick<Tool, 'id' | 'amount' | 'isOpening' | 'openingAllocated'>, vouchers: Allocations, decreases: Decreases = []) =>
  tool.amount - toolAllocated(tool, vouchers) - toolUnabsorbedDecrease(tool.id, vouchers, decreases);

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
  /** Có khi "Cộng gộp các mặt hàng giống nhau": các dòng gốc đã gộp vào dòng này. */
  parts?: ToolSourceLine[];
}
export type ToolSourceKind = 'otherIssue' | 'directPurchase';
export const TOOL_SOURCE_KIND_LABEL: Record<ToolSourceKind, string> = { otherIssue: 'Xuất kho khác', directPurchase: 'Mua hàng không qua kho' };

/** Dòng chứng từ ở hộp "Chọn chứng từ" nguồn gốc hình thành. */
export interface ToolSourceVoucher extends ToolSource {
  typeName: string;
  postingDate: ISODate;
}

/* ---------- Ghi giảm CCDC (chứng từ GGCC) ---------- */

export type ToolDecreaseReason = 'disposal' | 'stocktake' | 'other';
export const TOOL_DECREASE_REASON_LABEL: Record<ToolDecreaseReason, string> = {
  disposal: 'Nhượng bán, thanh lý',
  stocktake: 'Phát hiện thiếu khi kiểm kê',
  other: 'Khác',
};

/** Một dòng: số lượng ghi giảm của một CCDC tại một đơn vị sử dụng. */
export interface ToolDecreaseLine {
  id: ID;
  toolId: ID;
  code: string;
  name: string;
  departmentCode: string;
  departmentName: string;
  /** Số lượng đang dùng tại đơn vị lúc lập chứng từ. */
  quantityInUse: number;
  quantity: number;
  /** Giá trị còn lại của phần ghi giảm `[GIẢ ĐỊNH]`: giá trị còn lại của CCDC chia đều theo số lượng còn dùng. */
  remainingValue: number;
}

export interface ToolDecreaseVoucher {
  id: ID;
  /** Ví dụ GGCC00052. */
  voucherNo: string;
  voucherDate: ISODate;
  reason: ToolDecreaseReason;
  referenceNote: string;
  /** Kiểm kê sinh ra chứng từ này (nếu có). */
  stocktakeId: ID | null;
  lines: ToolDecreaseLine[];
}
export type ToolDecreaseVoucherInput = Omit<ToolDecreaseVoucher, 'id'>;

/** Tổng giá trị còn lại của một chứng từ ghi giảm. */
export const decreaseVoucherValue = (voucher: Pick<ToolDecreaseVoucher, 'lines'>) => voucher.lines.reduce((sum, l) => sum + l.remainingValue, 0);

/** Giá trị còn lại của `quantity` trong tổng `quantityLeft` đang dùng, từ giá trị còn lại `remaining` của cả CCDC. */
export const decreaseValueOf = (remaining: number, quantityLeft: number, quantity: number) =>
  quantityLeft > 0 && quantity > 0 ? Math.round((remaining * Math.min(quantity, quantityLeft)) / quantityLeft) : 0;

/** CCDC còn dùng ở một đơn vị: dòng có thể chọn khi lập Ghi giảm. */
export interface ToolDecreaseCandidate {
  toolId: ID;
  code: string;
  name: string;
  unit: string;
  departmentCode: string;
  departmentName: string;
  quantityInUse: number;
  /** Giá trị còn lại của cả CCDC và số lượng còn dùng, để tính giá trị phần ghi giảm. */
  toolRemaining: number;
  toolQuantityLeft: number;
}

/* ---------- Kiểm kê CCDC (chứng từ KKCC) ---------- */

export type ToolStocktakeAction = 'none' | 'decrease' | 'repair';
/** `[GIẢ ĐỊNH]` Ảnh MISA chỉ có giá trị "Không xử lý"; hai giá trị còn lại tự đặt. */
export const TOOL_STOCKTAKE_ACTION_LABEL: Record<ToolStocktakeAction, string> = { none: 'Không xử lý', decrease: 'Ghi giảm', repair: 'Sửa chữa' };

export interface ToolStocktakeMember {
  id: ID;
  name: string;
  title: string;
  representative: string;
}

export interface ToolStocktakeLine {
  id: ID;
  toolId: ID;
  code: string;
  name: string;
  departmentCode: string;
  departmentName: string;
  unit: string;
  /** Trên sổ kế toán. */
  bookQuantity: number;
  counted: number;
  /** Số lượng hỏng; số lượng tốt = kiểm kê - hỏng. */
  bad: number;
  action: ToolStocktakeAction;
  handledQuantity: number;
  note: string;
}

export interface ToolStocktake {
  id: ID;
  /** Ví dụ KKCC00001. */
  voucherNo: string;
  voucherDate: ISODate;
  /** HH:mm:ss. */
  voucherTime: string;
  /** Kiểm kê đến ngày. */
  countDate: ISODate;
  purpose: string;
  referenceNote: string;
  members: ToolStocktakeMember[];
  conclusion: string;
  handled: boolean;
  lines: ToolStocktakeLine[];
}
export type ToolStocktakeInput = Omit<ToolStocktake, 'id'>;

export const stocktakeDifference = (line: Pick<ToolStocktakeLine, 'bookQuantity' | 'counted'>) => (Number(line.counted) || 0) - (Number(line.bookQuantity) || 0);
export const stocktakeGood = (line: Pick<ToolStocktakeLine, 'counted' | 'bad'>) => (Number(line.counted) || 0) - (Number(line.bad) || 0);

export const createEmptyStocktakeMember = (): ToolStocktakeMember => ({ id: uid(), name: '', title: '', representative: '' });

/* ---------- Ghi tăng hàng loạt ---------- */

/** Một dòng của hộp "Ghi tăng CCDC hàng loạt": như một CCDC ghi tăng, chưa có id. */
export interface ToolBulkRow {
  id: ID;
  voucherNo: string;
  recordDate: ISODate;
  code: string;
  name: string;
  typeId: ID | null;
  groupName: string;
  reason: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  amount: number;
  periods: number;
  periodAmount: number;
  pendingAccount: string;
  usages: ToolUsage[];
  allocations: ToolAllocation[];
  sources: ToolSource[];
}
