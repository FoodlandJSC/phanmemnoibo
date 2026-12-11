/**
 * Báo cáo → Thủ kho, theo ảnh MISA ngày 11/12/2026: chỉ số lượng, không có giá trị. Cùng nguồn và cùng cách cộng
 * với báo cáo ở Kho.
 *
 * [GIẢ ĐỊNH] Phần mềm chưa tách bước thủ kho ghi sổ nên mọi phiếu đã lập đều tính, "Ngày ghi sổ kho" là ngày hạch toán.
 */
import type { KeeperReportId, ReportColumn, ReportGroup, ReportParams, ReportParent, ReportResult, ReportRow } from '@foodland/shared';
import { fmtDate } from '@/shared/lib/format';
import { clone, delay } from './delay';
import { col, date, groupBy, qty } from './reportColumns';
import { byWarehouse, inPeriod, load, round3, totalsOfStock, type Ctx } from './stockReportsDb';
import type { Movement } from './stockLedger';

/** MISA hiện số lượng với 2 chữ số thập phân. */
const amount = (key: string, title: string, width: number, extra: Partial<ReportColumn> = {}) => qty(key, title, { width, decimals: 2, parens: true, ...extra });
const table = (columns: ReportColumn[], groups: ReportGroup[], subtitle: string): ReportResult => ({ kind: 'table', columns, groups, subtitle });
const dates = (params: ReportParams) => `Từ ngày ${fmtDate(params.from)} đến ngày ${fmtDate(params.to)}`;

const hasQuantity = (t: ReturnType<typeof totalsOfStock>) => t.moves.length > 0 || t.openQty !== 0 || t.closeQty !== 0;

/** Mỗi số lô một nhóm, lô gần hết hạn đứng trước; hàng chờ về (chưa có lô) để cuối. */
const byLot = (list: Movement[]) =>
  [...groupBy(list, (m) => `${m.lotNo}|${m.expiryDate ?? ''}`).values()].sort(
    (a, b) => (a[0]!.expiryDate ?? '9999').localeCompare(b[0]!.expiryDate ?? '9999') || a[0]!.lotNo.localeCompare(b[0]!.lotNo),
  );

const QUANTITY_COLUMNS = [amount('open', 'Số lượng đầu kỳ', 130), amount('in', 'Số lượng nhập', 130), amount('out', 'Số lượng xuất', 130), amount('close', 'Số lượng tồn', 130)];
const quantityCells = (t: ReturnType<typeof totalsOfStock>) => ({ open: t.openQty, in: t.inQty, out: t.outQty, close: t.closeQty });

function summary(ctx: Ctx): ReportResult {
  const groups = byWarehouse(ctx).flatMap((warehouse): ReportGroup[] => {
    const rows = warehouse.items.flatMap(({ item, list }): ReportRow[] => {
      const t = totalsOfStock(ctx, list);
      return hasQuantity(t) ? [{ id: `${warehouse.code}|${item.id}`, cells: { code: item.code, itemName: item.name, unit: item.unit, ...quantityCells(t) } }] : [];
    });
    return rows.length ? [{ id: warehouse.code, rows, parent: { id: warehouse.code, title: `Tên kho : ${warehouse.name} (${rows.length})` } }] : [];
  });
  return table([col('code', 'Mã hàng', { width: 140 }), col('itemName', 'Tên hàng', { width: 320 }), col('unit', 'ĐVT', { width: 70 }), ...QUANTITY_COLUMNS], groups, dates(ctx.params));
}

function lotSummary(ctx: Ctx): ReportResult {
  const groups = byWarehouse(ctx).flatMap((warehouse): ReportGroup[] => {
    const rows = warehouse.items.flatMap(({ item, list }) =>
      byLot(list).flatMap((lot): ReportRow[] => {
        const t = totalsOfStock(ctx, lot);
        const first = lot[0]!;
        return hasQuantity(t)
          ? [
              {
                id: `${warehouse.code}|${item.id}|${first.lotNo}|${first.expiryDate ?? ''}`,
                cells: { code: item.code, itemName: item.name, lotNo: first.lotNo, expiryDate: first.expiryDate, unit: item.unit, ...quantityCells(t) },
              },
            ]
          : [];
      }),
    );
    return rows.length ? [{ id: warehouse.code, rows, parent: { id: warehouse.code, title: `Mã kho : ${warehouse.code} (${rows.length})` } }] : [];
  });
  return table(
    [
      col('code', 'Mã hàng', { width: 140 }),
      col('itemName', 'Tên hàng', { width: 300 }),
      col('lotNo', 'Số lô', { width: 100 }),
      date('expiryDate', 'Hạn sử dụng'),
      col('unit', 'ĐVT', { width: 70 }),
      ...QUANTITY_COLUMNS,
    ],
    groups,
    dates(ctx.params),
  );
}

/** Dòng số tồn đầu kỳ rồi từng lần nhập, xuất trong kỳ với số tồn lũy kế. */
function ledgerRows(ctx: Ctx, key: string, list: Movement[], openLabel: string, cells: ReportRow['cells']): ReportRow[] {
  const t = totalsOfStock(ctx, list);
  let balance = t.openQty;
  return [
    { id: `${key}|open`, strong: true, cells: { ...cells, description: openLabel, in: 0, out: 0, balance } },
    ...list.filter(inPeriod(ctx)).map((m): ReportRow => {
      balance = round3(balance + m.inQuantity - m.outQuantity);
      return {
        id: `${key}|${m.id}`,
        doc: m.doc,
        cells: {
          ...cells,
          date: m.date,
          voucherDate: m.voucherDate,
          voucherNo: m.docNo,
          description: m.lotId ? m.description : `${m.description} (chờ hàng về)`,
          in: m.inQuantity,
          out: m.outQuantity,
          balance,
        },
      };
    }),
  ];
}

const MOVE_COLUMNS = [
  { ...date('date', 'Ngày ghi sổ kho'), width: 105 },
  { ...date('voucherDate', 'Ngày chứng từ'), width: 100 },
  col('voucherNo', 'Số chứng từ', { width: 110, link: true }),
  col('description', 'Diễn giải', { width: 250 }),
  col('unit', 'ĐVT', { width: 60 }),
  amount('in', 'Số lượng nhập', 120),
  amount('out', 'Số lượng xuất', 120),
  amount('balance', 'Số lượng tồn', 120, { sum: false }),
];

/** "Kho: …; Từ ngày … đến ngày …" của thẻ kho và sổ chi tiết theo lô. */
function warehouseSubtitle(ctx: Ctx) {
  const code = ctx.params.warehouseCodes[0];
  return `Kho: ${code ? ctx.warehouseName(code) : '<<Tất cả>>'}; ${dates(ctx.params)}`;
}

/** Thẻ kho: gộp mọi kho đang chọn theo mặt hàng. */
function card(ctx: Ctx): ReportResult {
  const byItem = groupBy(ctx.list, (m) => m.itemId);
  const groups = [...byItem.keys()]
    .sort((a, b) => ctx.items.get(a)!.code.localeCompare(ctx.items.get(b)!.code))
    .flatMap((id): ReportGroup[] => {
      const item = ctx.items.get(id)!;
      const list = byItem.get(id)!;
      if (!hasQuantity(totalsOfStock(ctx, list))) return [];
      const rows = ledgerRows(ctx, id, list, 'Số tồn đầu kỳ', { itemName: item.name, unit: item.unit });
      return [{ id, rows, parent: { id, title: `Mã hàng : ${item.code} (${rows.length})` } }];
    });
  return table([col('itemName', 'Tên hàng', { width: 220 }), ...MOVE_COLUMNS], groups, warehouseSubtitle(ctx));
}

/** Sổ chi tiết theo lô: kho → mặt hàng → số lô. Số trong ngoặc là số dòng con trực tiếp, như MISA. */
function lotLedger(ctx: Ctx): ReportResult {
  const groups = byWarehouse(ctx).flatMap((warehouse): ReportGroup[] => {
    const items = warehouse.items
      .map(({ item, list }) => ({ item, lots: byLot(list).filter((lot) => hasQuantity(totalsOfStock(ctx, lot))) }))
      .filter((x) => x.lots.length);
    const warehouseParent: ReportParent = { id: warehouse.code, title: `Mã kho : ${warehouse.code} (${items.length})` };
    return items.flatMap(({ item, lots }) => {
      const itemParent: ReportParent = { id: `${warehouse.code}|${item.id}`, title: `Mã hàng : ${item.code} (${lots.length})`, parent: warehouseParent };
      return lots.map((lot): ReportGroup => {
        const first = lot[0]!;
        const key = `${warehouse.code}|${item.id}|${first.lotNo}|${first.expiryDate ?? ''}`;
        const rows = ledgerRows(ctx, key, lot, 'Số dư đầu kỳ', { warehouseName: warehouse.name, itemName: item.name, expiryDate: first.expiryDate, unit: item.unit });
        return { id: key, rows, parent: { id: `lot|${key}`, title: `Số lô : ${first.lotNo} (${rows.length})`, parent: itemParent } };
      });
    });
  });
  return table(
    [col('warehouseName', 'Tên kho', { width: 190 }), col('itemName', 'Tên hàng', { width: 220 }), date('expiryDate', 'Hạn sử dụng'), ...MOVE_COLUMNS],
    groups,
    warehouseSubtitle(ctx),
  );
}

const REPORTS: Record<KeeperReportId, (ctx: Ctx) => ReportResult> = {
  keeperSummary: summary,
  keeperLotSummary: lotSummary,
  keeperCard: card,
  keeperLotLedger: lotLedger,
};

export const keeperReportsDb = {
  async run(id: KeeperReportId, params: ReportParams): Promise<ReportResult> {
    await delay();
    return clone(REPORTS[id](await load(params)));
  },
};
