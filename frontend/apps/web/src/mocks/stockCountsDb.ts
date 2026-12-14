import { uid, type StockCount, type StockCountInput, type StockCountLine } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { ITEMS_SEED } from './catalogSeed';
import { clone, delay } from './delay';
import { inventoryDb } from './inventoryDb';

const date = (daysAgo: number) => dayjs().subtract(daysAgo, 'day').format(ISO_DATE);

function seedLine(code: string, warehouseCode: string, toDate: string, difference: number): StockCountLine {
  const item = ITEMS_SEED.find((i) => i.code === code)!;
  const bookQuantity = inventoryDb.quantityAt(item.id, warehouseCode, toDate);
  const countedQuantity = bookQuantity + difference;
  return {
    id: uid(),
    itemCode: item.code,
    itemName: item.name,
    warehouseCode,
    unit: item.unit,
    bookQuantity,
    countedQuantity,
    goodQuantity: countedQuantity,
    poorQuantity: 0,
    lostQuantity: 0,
  };
}

function seed(n: number, daysAgo: number, purpose: string, isProcessed: boolean, code: string, difference: number): StockCount {
  const toDate = date(daysAgo);
  return {
    id: `sc-${n}`,
    countNo: `BBKK${String(n).padStart(5, '0')}`,
    countDate: toDate,
    countTime: `1${n}:30:00`,
    toDate,
    warehouseCode: '',
    purpose,
    conclusion: '',
    isProcessed,
    members: [],
    lines: [seedLine(code, 'KHO01', toDate, difference)],
  };
}

let counts: StockCount[] = [
  seed(3, 0, 'Kiểm kê hàng khô (mẫu)', false, 'GAO-ST25', -2),
  seed(2, 3, 'Đổi mã hàng (mẫu)', true, 'MUOI-500', 5),
  seed(1, 10, 'Kiểm kê định kỳ (mẫu)', true, 'DAU-AN-1L', 1),
];

function assertUniqueNo(countNo: string, exceptId?: string) {
  if (counts.some((c) => c.id !== exceptId && c.countNo.toLowerCase() === countNo.toLowerCase())) {
    throw new Error(`Số "${countNo}" đã tồn tại.`);
  }
}

export const stockCountsDb = {
  async list(): Promise<StockCount[]> {
    await delay(80);
    return clone([...counts].sort((a, b) => b.countDate.localeCompare(a.countDate) || b.countNo.localeCompare(a.countNo)));
  },

  async create(input: StockCountInput): Promise<StockCount> {
    await delay();
    assertUniqueNo(input.countNo);
    const created: StockCount = { ...input, id: `sc-${uid()}` };
    counts = [created, ...counts];
    return clone(created);
  },

  async update(id: string, input: StockCountInput): Promise<StockCount> {
    await delay();
    if (!counts.some((c) => c.id === id)) throw new Error('Không tìm thấy bảng kiểm kê.');
    assertUniqueNo(input.countNo, id);
    const updated: StockCount = { ...input, id };
    counts = counts.map((c) => (c.id === id ? updated : c));
    return clone(updated);
  },

  async remove(id: string): Promise<void> {
    await delay();
    counts = counts.filter((c) => c.id !== id);
  },

  async nextNo(): Promise<string> {
    await delay(60);
    let max = 0;
    for (const c of counts) {
      const match = /^BBKK(\d+)$/.exec(c.countNo);
      if (match) max = Math.max(max, Number(match[1]));
    }
    return `BBKK${String(max + 1).padStart(5, '0')}`;
  },

  /** Số tồn theo sổ đến ngày, khóa là "mã hàng|mã kho". */
  async balances(toDate: string, warehouseCodes: string[]): Promise<Record<string, number>> {
    await delay(60);
    const result: Record<string, number> = {};
    for (const item of ITEMS_SEED) {
      for (const warehouse of warehouseCodes) {
        result[`${item.code}|${warehouse}`] = inventoryDb.quantityAt(item.id, warehouse, toDate);
      }
    }
    return result;
  },
};
