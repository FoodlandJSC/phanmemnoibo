/** Mô phỏng các truy vấn báo cáo nhóm "Bán hàng" của backend. */
import { type ID, type PaperSheet, type ReportColumn, type ReportParams, type ReportResult, type ReportRow, type SalesReportId } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, ISO_DATE } from '@/shared/lib/format';
import { clone, delay } from './delay';
import { debtsDb } from './debtsDb';
import { col, date, money, qty, SPEC_COLUMNS } from './reportColumns';
import { groupBy, linesInPeriod, loadSales, profitOf, signed, sum, UNCOSTED_NOTE, type ReportContext, type SaleLine } from './salesReportData';

const table = (columns: ReportColumn[], rows: ReportRow[], note?: string): ReportResult => ({ kind: 'table', columns, groups: [{ id: 'all', rows }], note });
const docOf = (l: SaleLine) => ({ kind: l.docKind, id: l.docId });
const nameOf = (ctx: ReportContext, id: ID) => ctx.customers.get(id)?.name ?? '';
const period = (p: ReportParams) => `Từ ngày ${fmtDate(p.from)} đến ngày ${fmtDate(p.to)}`;

const CODE = col('code', 'Mã hàng', { width: 120 });
const ITEM = col('itemName', 'Tên hàng', { width: 240 });
const UNIT = col('unit', 'ĐVT', { width: 60 });
const VOUCHER = col('voucherNo', 'Số chứng từ', { width: 100, link: true });
const CUSTOMER = col('customerName', 'Tên khách hàng', { width: 220 });

/** Tổng hợp bán hàng theo mặt hàng: bảng chênh lệch giá bán và giá nhập. */
function summary(ctx: ReportContext): ReportResult {
  const rows = [...groupBy(linesInPeriod(ctx), (l) => `${l.itemId}|${l.unit}`).values()]
    .map((lines): ReportRow => {
      const first = lines[0]!;
      const quantity = sum(lines, (l) => signed(l, l.quantity));
      const totals = profitOf(lines);
      return {
        id: `${first.itemId}|${first.unit}`,
        cells: {
          code: first.itemCode,
          itemName: first.itemName,
          unit: first.unit,
          returned: sum(lines.filter((l) => l.isReturn), (l) => l.amount - l.discount),
          quantity,
          price: quantity ? Math.round(totals.net / quantity) : null,
          net: totals.net,
          // Chỉ còn phần hàng trả lại (không nhập kho) thì không có giá nhập để hiện.
          costPrice: totals.cost !== null && totals.costedQuantity > 0 ? Math.round(totals.cost / totals.costedQuantity) : null,
          cost: totals.costedQuantity > 0 ? totals.cost : null,
          profit: totals.profit,
          rate: totals.rate,
        },
      };
    })
    .sort((a, b) => Number(b.cells.quantity) - Number(a.cells.quantity));
  return table(
    [
      { ...CODE, width: 110 },
      { ...ITEM, width: 210 },
      UNIT,
      money('returned', 'Giá trị trả lại', { width: 100 }),
      qty('quantity', 'Số lượng tiêu thụ'),
      money('price', 'Đơn giá bán', { sum: false, width: 100 }),
      money('net', 'Doanh thu thuần', { width: 120 }),
      money('costPrice', 'Đơn giá nhập', { sum: false, width: 100 }),
      money('cost', 'Tiền nhập', { width: 120 }),
      money('profit', 'Lợi nhuận', { width: 110 }),
      col('rate', 'Tỷ lệ lợi nhuận (%)', { type: 'quantity', width: 90 }),
    ],
    rows,
    UNCOSTED_NOTE,
  );
}

/** Sổ chi tiết bán hàng: mỗi dòng hàng bán, trả lại một dòng. */
function detail(ctx: ReportContext): ReportResult {
  const rows = linesInPeriod(ctx).map((l): ReportRow => ({
    id: l.lineId,
    doc: docOf(l),
    cells: {
      date: l.voucherDate,
      voucherNo: l.number,
      customerName: nameOf(ctx, l.customerId),
      description: l.description,
      code: l.itemCode,
      itemName: l.itemName,
      unit: l.unit,
      quantity: l.isReturn ? 0 : l.quantity,
      price: l.unitPrice,
      amount: l.isReturn ? 0 : l.amount,
      vat: signed(l, l.vat),
      discount: l.isReturn ? 0 : l.discount,
      returnQuantity: l.isReturn ? l.quantity : 0,
      total: signed(l, l.amount - l.discount + l.vat),
    },
  }));
  return table(
    [
      date('date', 'Ngày chứng từ'),
      VOUCHER,
      CUSTOMER,
      col('description', 'Diễn giải chung', { width: 180 }),
      CODE,
      ITEM,
      UNIT,
      qty('quantity', 'Số lượng bán'),
      money('price', 'Đơn giá', { sum: false, width: 90 }),
      money('amount', 'Doanh số bán', { width: 110 }),
      money('vat', 'Thuế GTGT', { width: 90 }),
      money('discount', 'Chiết khấu', { width: 90 }),
      qty('returnQuantity', 'Số lượng trả lại'),
      money('total', 'Tổng thanh toán', { width: 120 }),
    ],
    rows,
  );
}

/** Sổ nhật ký bán hàng: mỗi chứng từ bán một dòng. */
async function journal(ctx: ReportContext): Promise<ReportResult> {
  let lines = linesInPeriod(ctx).filter((l) => !l.isReturn);
  if (ctx.params.unpaidOnly) {
    // Chứng từ còn phải thu tính đến hôm nay, cùng quy tắc với trang Công nợ.
    const debts = await debtsDb.list('receivable', dayjs().format(ISO_DATE));
    const open = new Set(debts.flatMap((r) => r.docs.filter((d) => d.outstanding > 0).map((d) => d.docId)));
    lines = lines.filter((l) => open.has(l.docId));
  }
  const rows = [...groupBy(lines, (l) => l.docId).values()].map((own): ReportRow => {
    const first = own[0]!;
    return {
      id: first.docId,
      doc: docOf(first),
      cells: {
        date: first.voucherDate,
        voucherNo: first.number,
        customerName: nameOf(ctx, first.customerId),
        employee: ctx.employeeName(first.salesPersonId),
        revenue: sum(own, (l) => l.amount),
        description: first.description,
      },
    };
  });
  return table(
    [date('date', 'Ngày chứng từ'), VOUCHER, col('customerName', 'Tên khách hàng', { width: 280 }), col('employee', 'Tên nhân viên bán hàng', { width: 200 }), money('revenue', 'Tổng doanh thu'), col('description', 'Diễn giải', { width: 280 })],
    rows,
  );
}

/** Sổ chi tiết bán hàng theo mã quy cách. */
function bySpec(ctx: ReportContext): ReportResult {
  const rows = linesInPeriod(ctx).map((l): ReportRow => ({
    id: l.lineId,
    doc: docOf(l),
    cells: {
      postingDate: l.postingDate,
      date: l.voucherDate,
      voucherNo: l.number,
      invoiceDate: l.invoiceDate,
      invoiceNo: l.invoiceNo,
      code: l.itemCode,
      itemName: l.itemName,
      specCode: l.specCode,
      unit: l.unit,
      quantity: l.isReturn ? 0 : l.quantity,
      price: l.unitPrice,
      amount: l.isReturn ? 0 : l.amount,
      discount: l.isReturn ? 0 : l.discount,
      returnQuantity: l.isReturn ? l.quantity : 0,
      returned: l.isReturn ? l.amount - l.discount : 0,
    },
  }));
  return table(
    [
      date('postingDate', 'Ngày hạch toán'),
      date('date', 'Ngày chứng từ'),
      VOUCHER,
      date('invoiceDate', 'Ngày hóa đơn'),
      col('invoiceNo', 'Số hóa đơn', { width: 100 }),
      CODE,
      ITEM,
      ...SPEC_COLUMNS,
      UNIT,
      qty('quantity', 'Số lượng bán'),
      money('price', 'Đơn giá', { sum: false, width: 90 }),
      money('amount', 'Doanh số bán', { width: 110 }),
      money('discount', 'Chiết khấu', { width: 90 }),
      qty('returnQuantity', 'Số lượng trả lại'),
      money('returned', 'Giá trị trả lại', { width: 100 }),
    ],
    rows,
  );
}

const cell = (key: string, title: string, width: number, extra: Partial<ReportColumn> = {}): ReportColumn => ({ key, title, width, ...extra });
const num = (key: string, title: string, width: number, extra: Partial<ReportColumn> = {}): ReportColumn => ({ key, title, width, type: 'number', ...extra });

/** Mẫu S35-DN: mỗi mặt hàng một trang. */
function ledger(ctx: ReportContext): ReportResult {
  const columns: ReportColumn[] = [
    cell('postingDate', 'Ngày hạch toán', 84, { type: 'date' }),
    cell('date', 'Ngày', 84, { type: 'date', group: 'Chứng từ' }),
    cell('voucherNo', 'Số hiệu', 76, { group: 'Chứng từ', link: true }),
    cell('invoiceDate', 'Ngày', 70, { type: 'date', group: 'Hóa đơn' }),
    cell('invoiceNo', 'Số', 56, { group: 'Hóa đơn' }),
    cell('description', 'Diễn giải', 190),
    cell('account', 'TK đối ứng', 56),
    cell('unit', 'ĐVT', 60),
    num('quantity', 'Số lượng', 66, { group: 'Doanh thu', type: 'quantity' }),
    num('price', 'Đơn giá', 76, { group: 'Doanh thu' }),
    num('amount', 'Thành tiền', 90, { group: 'Doanh thu' }),
    num('tax', 'Thuế', 66, { group: 'Các khoản tính trừ', blankZero: true }),
    num('other', 'Khác (521)', 80, { group: 'Các khoản tính trừ', blankZero: true }),
  ];
  const sheets = [...groupBy(linesInPeriod(ctx), (l) => l.itemId).values()]
    .sort((a, b) => a[0]!.itemName.localeCompare(b[0]!.itemName, 'vi'))
    .map((lines): PaperSheet => {
      const first = lines[0]!;
      const sold = lines.filter((l) => !l.isReturn);
      const quantity = sum(sold, (l) => l.quantity);
      const amount = sum(sold, (l) => l.amount);
      const tax = sum(sold, (l) => l.exportTax);
      // "Khác (521)": chiết khấu và hàng bán trả lại.
      const other = sum(lines, (l) => (l.isReturn ? l.amount - l.discount : l.discount));
      const totals = profitOf(lines);
      const line = (id: string, description: string, cells: ReportRow['cells'] = {}): ReportRow => ({ id, strong: true, cells: { description, ...cells } });
      return {
        id: first.itemId,
        formCode: { code: 'S35-DN', basis: ['(Ban hành theo Thông tư số 200/2014/TT-BTC', 'Ngày 22/12/2014 của Bộ Tài chính)'] },
        title: 'Sổ chi tiết bán hàng',
        subtitle: period(ctx.params),
        heading: `Tên sản phẩm: ${first.itemName}`,
        tables: [
          {
            columns,
            rows: [
              ...lines.map((l): ReportRow => ({
                id: l.lineId,
                doc: docOf(l),
                cells: {
                  postingDate: l.postingDate,
                  date: l.voucherDate,
                  voucherNo: l.number,
                  invoiceDate: l.invoiceDate,
                  invoiceNo: l.invoiceNo,
                  description: l.isReturn ? 'Hàng bán trả lại' : '',
                  account: l.account,
                  unit: l.unit,
                  quantity: l.isReturn ? null : l.quantity,
                  price: l.isReturn ? null : l.unitPrice,
                  amount: l.isReturn ? null : l.amount,
                  tax: l.exportTax,
                  other: l.isReturn ? l.amount - l.discount : l.discount,
                },
              })),
              line('total', 'Cộng số phát sinh', { quantity, amount, tax, other }),
              line('net', '- Doanh thu thuần', { amount: amount - tax - other }),
              line('cost', '- Giá nhập hàng bán', { amount: totals.costedQuantity > 0 ? totals.cost : null }),
              line('profit', '- Lợi nhuận', { amount: totals.profit }),
            ],
          },
        ],
        notes: [
          ...(sold.some((l) => l.cost === null) ? [`- ${UNCOSTED_NOTE}`] : []),
          '- Ngày mở sổ: ....................',
        ],
        signs: ['Người ghi sổ', 'Kế toán trưởng'],
      };
    });
  return { kind: 'paper', sheets };
}

/** Tổng hợp xuất kho bán hàng: mỗi kho một trang, cộng theo mặt hàng. */
function stockOut(ctx: ReportContext): ReportResult {
  const picked = new Set(ctx.params.docIds);
  const lines = linesInPeriod(ctx).filter((l) => !l.isReturn && ctx.items.get(l.itemId)?.type !== 'service' && (!picked.size || picked.has(l.docId)));
  const columns: ReportColumn[] = [
    cell('stt', 'STT', 40),
    cell('code', 'Mã hàng', 100),
    cell('itemName', 'Tên hàng hóa, dịch vụ', 220),
    cell('unit', 'Đơn vị tính', 70),
    num('quantity', 'Số lượng', 70, { type: 'quantity' }),
    num('price', 'Đơn giá', 90),
    num('amount', 'Thành tiền', 100),
  ];
  const sheets = [...groupBy(lines, (l) => l.warehouseCode).entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([warehouse, own]): PaperSheet => {
      // Cộng gộp thì khác đơn giá vẫn vào một dòng, đơn giá là bình quân.
      const merged = [...groupBy(own, (l) => `${l.itemId}|${l.unit}${ctx.params.mergeItems ? '' : `|${l.unitPrice}`}`).values()].sort((a, b) => a[0]!.itemCode.localeCompare(b[0]!.itemCode));
      const rows = merged.map((same, i): ReportRow => {
        const first = same[0]!;
        const quantity = sum(same, (l) => l.quantity);
        const amount = sum(same, (l) => l.amount);
        return {
          id: `${first.lineId}-sum`,
          cells: { stt: String(i + 1), code: first.itemCode, itemName: first.itemName, unit: first.unit, quantity, price: quantity ? Math.round(amount / quantity) : 0, amount },
        };
      });
      rows.push({ id: 'total', strong: true, cells: { itemName: 'Cộng', quantity: sum(own, (l) => l.quantity), amount: sum(own, (l) => l.amount) } });
      return {
        id: warehouse || 'none',
        title: 'Tổng hợp xuất kho bán hàng',
        subtitle: `Ngày ${fmtDate(ctx.params.noticeDate)}`,
        heading: `Mã kho: ${warehouse || '(chưa chọn kho)'}`,
        tables: [{ columns, letters: ['A', 'B', 'C', 'D', '1', '2', '3'], rows }],
        signs: [],
      };
    });
  return { kind: 'paper', sheets };
}

export const salesReportsDb = {
  async run(id: SalesReportId, params: ReportParams): Promise<ReportResult> {
    await delay();
    const ctx = await loadSales(params);
    switch (id) {
      case 'salesSummary':
        return clone(summary(ctx));
      case 'salesDetail':
        return clone(detail(ctx));
      case 'salesJournal':
        return clone(await journal(ctx));
      case 'salesSpec':
        return clone(bySpec(ctx));
      case 'salesLedger':
        return clone(ledger(ctx));
      case 'stockOut':
        return clone(stockOut(ctx));
    }
  },
};
