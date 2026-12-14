import { toolPeriodAmount, type CostAllocationVoucher, type Tool, type ToolDecreaseVoucher, type ToolStocktake, type ToolType } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';

/** Dữ liệu mẫu giả của Công cụ dụng cụ, trong bộ nhớ. */
const type = (id: string, code: string, name: string): ToolType => ({ id, code, name, parentId: null, description: '', isActive: true });

const day = (back: number) => dayjs().subtract(back, 'day').format(ISO_DATE);

function tool(
  n: number,
  code: string,
  name: string,
  typeId: string,
  unit: string,
  quantity: number,
  unitPrice: number,
  periods: number,
  departmentCode: string,
  departmentName: string,
  recordDate: string,
  opening = false,
): Tool {
  const amount = quantity * unitPrice;
  return {
    id: `tl-${n}`,
    voucherNo: opening ? 'OPN' : `GTCC${String(n).padStart(5, '0')}`,
    recordDate,
    code,
    name,
    typeId,
    groupName: '',
    reason: opening ? '' : 'Mua dùng cho kho (mẫu)',
    unit,
    quantity,
    unitPrice,
    amount,
    periods,
    periodAmount: toolPeriodAmount(amount, periods),
    pendingAccount: '242',
    stopAllocation: false,
    usages: [{ id: `tl-${n}-u`, departmentCode, departmentName, quantity }],
    allocations: [{ id: `tl-${n}-a`, objectCode: departmentCode, objectName: departmentName, rate: 100, expenseAccount: '6423', expenseItem: '' }],
    descriptions: [],
    sources: [],
    isOpening: opening,
    openingAllocated: opening ? amount : 0,
    openingRemainingPeriods: 0,
  };
}

/** Một chứng từ phân bổ mẫu của tháng trước, cho hai CCDC ghi tăng sớm nhất. */
function sampleAllocation(tools: Tool[]): CostAllocationVoucher {
  const last = dayjs().subtract(1, 'month').endOf('month');
  const chosen = tools.filter((t) => !t.isOpening && t.recordDate <= last.format(ISO_DATE));
  return {
    id: 'pb-58',
    voucherNo: 'PBCC00058',
    month: last.month() + 1,
    year: last.year(),
    description: `Phân bổ chi phí CCDC tháng ${last.month() + 1} năm ${last.year()}`,
    postingDate: last.format(ISO_DATE),
    voucherDate: last.format(ISO_DATE),
    referenceNote: '',
    items: chosen.map((t) => ({
      toolId: t.id,
      code: t.code,
      name: t.name,
      typeName: '',
      pendingAccount: t.pendingAccount,
      amountInUse: t.periodAmount,
      decreasedValue: 0,
    })),
    distributions: chosen.flatMap((t) =>
      t.allocations.map((a) => ({
        id: `pb-58-${t.id}-${a.id}`,
        toolId: t.id,
        objectCode: a.objectCode,
        objectName: a.objectName,
        rate: a.rate,
        expenseAccount: a.expenseAccount,
        expenseItem: a.expenseItem,
        statCode: '',
      })),
    ),
  };
}

const seed = {
  types: [
    type('tt-1', 'KHO', 'Dụng cụ kho (mẫu)'),
    type('tt-2', 'VP', 'Thiết bị văn phòng (mẫu)'),
    type('tt-3', 'VC', 'Phương tiện vận chuyển (mẫu)'),
  ] as ToolType[],
  tools: [
    tool(215, 'CCDC00005', 'Cân điện tử 100kg (mẫu)', 'tt-1', 'cái', 2, 1_800_000, 12, 'KD01', 'Kho đông', day(40)),
    tool(216, 'CCDC00006', 'Máy in tem nhãn (mẫu)', 'tt-2', 'cái', 1, 3_600_000, 24, 'KD', 'Kho đông', day(20)),
    tool(217, 'CCDC00007', 'Xe nâng tay (mẫu)', 'tt-3', 'chiếc', 1, 6_000_000, 36, 'KD02', 'Kho mát', day(6)),
    tool(218, 'CCDC00008', 'Máy tính bàn (mẫu)', 'tt-2', 'bộ', 2, 9_000_000, 36, 'FL', 'FoodlandJSC', day(2)),
    tool(1, 'CCDC00001', 'Pallet nhựa 1.2x1.0m (mẫu)', 'tt-1', 'chiếc', 20, 300_000, 1, 'KD01', 'Kho đông', '2025-12-31', true),
    tool(2, 'CCDC00002', 'Kệ inox 3 tầng (mẫu)', 'tt-1', 'chiếc', 6, 1_200_000, 1, 'KD02', 'Kho mát', '2025-12-31', true),
  ] as Tool[],
};

export const toolStore = {
  ...seed,
  costVouchers: [sampleAllocation(seed.tools)] as CostAllocationVoucher[],
  decreases: [] as ToolDecreaseVoucher[],
  stocktakes: [] as ToolStocktake[],
};
