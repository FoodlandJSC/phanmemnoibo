import type { StockIssue, StockLot } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { CUSTOMERS_SEED, EMPLOYEES_SEED, ITEMS_SEED } from './catalogSeed';
import { OPENING_DATE } from './openingStore';
import { mulberry32, pick } from './random';

/**
 * Dữ liệu giả của kho: lô nhập, dòng xuất bán. Khi làm Mua, Bán, Kho thì dữ liệu này
 * sinh ra từ chứng từ thật; ở đây dựng sẵn để xem trang Tồn kho.
 */
const today = dayjs();
const date = (daysFromToday: number) => today.add(daysFromToday, 'day').format(ISO_DATE);
const WAREHOUSES = ['KHO01', 'KHO02', 'KHO03'];

/** Chứng từ bán mẫu đang chờ hàng (thịt ba chỉ, KHO01). */
export const WAITING_SAMPLES = [
  { voucherId: 'sv-w1', voucherNo: 'B062951', issueNo: 'XK065490', daysAgo: 2, customerId: 'cu-02', quantity: 15 },
  { voucherId: 'sv-w2', voucherNo: 'B062952', issueNo: 'XK065491', daysAgo: 1, customerId: 'cu-03', quantity: 8 },
];

function seed() {
  const rnd = mulberry32(20261203);
  const lots: StockLot[] = [];
  const issues: StockIssue[] = [];
  let issueNo = 65000;

  ITEMS_SEED.forEach((item, i) => {
    // Rau cải: hết hàng, chỉ còn đơn đang về.
    if (item.code === 'RAU-CAI') return;
    const cost = Math.round((item.purchasePrice * (1 + (item.vatRate ?? 0) / 100)) / 100) * 100;
    const lotCount = 1 + Math.floor(rnd() * 3);

    for (let k = 0; k < lotCount; k++) {
      const age = 8 + Math.floor(rnd() * 110);
      const warehouseCode = pick(rnd, WAREHOUSES);
      // Hạn sử dụng được phép bỏ trống.
      let expiryDate: string | null = rnd() < 0.3 ? null : date(120 + Math.floor(rnd() * 420));
      if (item.code === 'SUA-TUOI-1L' && k === 0) expiryDate = date(45);
      if (item.code === 'TRUNG-GA-10' && k === 0) expiryDate = date(20);
      if (item.code === 'XUC-XICH-500' && k === 0) expiryDate = date(-5);
      const lot: StockLot = {
        id: `lot-${i}-${k}`,
        itemId: item.id,
        receiptNo: `NK0${19000 + i * 3 + k}`,
        receiptDate: date(-age),
        warehouseCode,
        expiryDate,
        quantity: 30 + Math.floor(rnd() * 90),
        unitCost: cost + (k - 1) * 500,
      };
      // Lô mẫu không có chứng từ mua: tự tách đơn giá nhập, một nửa mặt hàng có phí vận chuyển.
      lot.costShipping = i % 2 === 0 ? 500 : 0;
      lot.costBeforeTax = Math.round((lot.unitCost - lot.costShipping) / (1 + (item.vatRate ?? 0) / 100));
      lot.costTax = lot.unitCost - lot.costShipping - lot.costBeforeTax;
      lots.push(lot);

      let left = lot.quantity;
      const issueCount = Math.floor(rnd() * 4);
      for (let n = 0; n < issueCount; n++) {
        const quantity = Math.max(1, Math.floor(left * 0.3 * rnd()));
        left -= quantity;
        issues.push({
          id: `iss-${i}-${k}-${n}`,
          itemId: item.id,
          docNo: `XK0${issueNo++}`,
          date: date(-Math.floor(rnd() * Math.min(age, 45))),
          warehouseCode,
          lotId: lot.id,
          customerId: pick(rnd, CUSTOMERS_SEED).id,
          quantity,
          salePrice: item.salePrice1,
          salesOrderLineId: null,
        });
      }
    }
  });

  // Thịt ba chỉ: bán hết lô và còn một dòng "Chờ hàng về" nên tồn âm.
  const meat = ITEMS_SEED.find((i) => i.code === 'THIT-BA-CHI')!;
  for (const lot of lots.filter((l) => l.itemId === meat.id)) {
    const used = issues.filter((x) => x.lotId === lot.id).reduce((sum, x) => sum + x.quantity, 0);
    issues.push({
      id: `iss-all-${lot.id}`,
      itemId: meat.id,
      docNo: `XK0${issueNo++}`,
      date: date(-3),
      warehouseCode: lot.warehouseCode,
      lotId: lot.id,
      customerId: 'cu-01',
      quantity: lot.quantity - used,
      salePrice: meat.salePrice1,
      salesOrderLineId: null,
    });
  }
  // Dòng xuất "Chờ hàng về" của hai chứng từ bán mẫu `sv-w1`, `sv-w2` trong salesStore.
  WAITING_SAMPLES.forEach((sample) => {
    issues.push({
      id: `iss-sv-${sample.voucherId}-0`,
      itemId: meat.id,
      docNo: sample.issueNo,
      date: date(-sample.daysAgo),
      warehouseCode: 'KHO01',
      lotId: null,
      customerId: sample.customerId,
      quantity: sample.quantity,
      salePrice: meat.salePrice1,
      salesOrderLineId: null,
    });
  });

  // Hai lô tồn đầu kỳ mẫu.
  ITEMS_SEED.filter((i) => i.type === 'goods').slice(0, 2).forEach((item, i) => {
    const quantity = 20 + i * 5;
    const unitCost = Math.round(item.purchasePrice / 100) * 100;
    lots.push({
      id: `lot-opening-${i}`,
      itemId: item.id,
      receiptNo: 'OPN',
      description: 'Tồn đầu kỳ',
      receiptDate: OPENING_DATE,
      warehouseCode: 'KHO01',
      expiryDate: null,
      quantity,
      unitCost,
      opening: { unit: item.unit, quantity, rate: 1, operator: '*', value: quantity * unitCost, performerId: EMPLOYEES_SEED[1]!.id },
    });
  });

  return { lots, issues };
}

const data = seed();

const issuePrefix = (voucherId: string) => `iss-sv-${voucherId}-`;

export const inventoryDb = {
  lots: (): StockLot[] => data.lots,
  openingLots: (): StockLot[] => data.lots.filter((l) => l.opening),
  /** Đã xuất bao nhiêu từ lô. */
  issuedOf: (lotId: string): number => data.issues.filter((x) => x.lotId === lotId).reduce((sum, x) => sum + x.quantity, 0),
  /** Thay toàn bộ lô tồn đầu kỳ; giữ nguyên mã lô để dòng xuất vẫn trỏ đúng. */
  setOpeningLots(lots: StockLot[]): void {
    data.lots = [...data.lots.filter((l) => !l.opening), ...lots];
  },
  issues: (): StockIssue[] => data.issues,

  /** Gắn một lô mẫu cho chứng từ mua mẫu: đổi mã lô theo quy ước `lot-{chứng từ}-{dòng}`. */
  adoptLot(lotId: string, voucherId: string): void {
    const id = `lot-${voucherId}-0`;
    // Đã có chứng từ thì phần tách đơn giá lấy theo dòng chứng từ.
    data.lots = data.lots.map((l) => (l.id === lotId ? { ...l, id, costBeforeTax: undefined, costTax: undefined, costShipping: undefined } : l));
    data.issues = data.issues.map((x) => (x.lotId === lotId ? { ...x, lotId: id } : x));
  },

  /** Đã có dòng xuất lấy từ lô của chứng từ này chưa. */
  isReceiptUsed(voucherId: string): boolean {
    return data.issues.some((x) => x.lotId?.startsWith(`lot-${voucherId}-`));
  },

  /** Thay toàn bộ lô nhập do một chứng từ mua sinh ra (danh sách rỗng = bỏ). */
  setReceipt(voucherId: string, lots: Omit<StockLot, 'id'>[]): void {
    const prefix = `lot-${voucherId}-`;
    data.lots = [
      ...data.lots.filter((l) => !l.id.startsWith(prefix)),
      ...lots.map((lot, i) => ({ ...lot, id: `${prefix}${i}` })),
    ];
  },

  /** Số còn lại của lô; `exceptVoucherId` bỏ qua dòng xuất của chính chứng từ đang sửa. */
  remainingOf(lot: StockLot, exceptVoucherId?: string): number {
    const own = exceptVoucherId ? issuePrefix(exceptVoucherId) : null;
    return (
      lot.quantity -
      data.issues
        .filter((x) => x.lotId === lot.id && !(own && x.id.startsWith(own)))
        .reduce((sum, x) => sum + x.quantity, 0)
    );
  },

  /** Thay toàn bộ dòng xuất do một chứng từ bán sinh ra (danh sách rỗng = bỏ). */
  setIssues(voucherId: string, issues: Omit<StockIssue, 'id'>[]): void {
    const prefix = issuePrefix(voucherId);
    data.issues = [
      ...data.issues.filter((x) => !x.id.startsWith(prefix)),
      ...issues.map((issue, i) => ({ ...issue, id: `${prefix}${i}` })),
    ];
  },

  /** Giá trị còn của lô. Lô tồn đầu kỳ giữ đúng giá trị đã nhập, kể cả khi số lượng bằng 0 hoặc âm. */
  valueOf(lot: StockLot, remaining: number): number {
    if (!lot.opening) return remaining * lot.unitCost;
    return Math.round((lot.opening.value - (lot.quantity - remaining) * lot.unitCost) * 100) / 100;
  },

  /** Tồn của một vật tư tại một kho tính đến hết ngày `toDate`. */
  quantityAt(itemId: string, warehouseCode: string, toDate: string): number {
    const received = data.lots
      .filter((l) => l.itemId === itemId && l.warehouseCode === warehouseCode && l.receiptDate <= toDate)
      .reduce((total, l) => total + l.quantity, 0);
    const issued = data.issues
      .filter((x) => x.itemId === itemId && x.warehouseCode === warehouseCode && x.date <= toDate)
      .reduce((total, x) => total + x.quantity, 0);
    return received - issued;
  },

  /** Tồn và giá trị tồn của một vật tư; hàng "Chờ hàng về" trừ âm, giá vốn bằng 0. */
  balanceOf(itemId: string): { quantity: number; value: number } {
    let quantity = 0;
    let value = 0;
    for (const lot of data.lots) {
      if (lot.itemId !== itemId) continue;
      const remaining = this.remainingOf(lot);
      quantity += remaining;
      value += this.valueOf(lot, remaining);
    }
    for (const issue of data.issues) {
      if (issue.itemId === itemId && !issue.lotId) quantity -= issue.quantity;
    }
    return { quantity, value };
  },
};
