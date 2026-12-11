/** Mô tả thay đổi của một chứng từ theo kiểu MISA: "Diễn giải: từ <Trống> thành <...>". */

const FIELDS: Record<string, string> = {
  voucherNo: 'Số chứng từ',
  orderNo: 'Số đơn hàng',
  quoteNo: 'Số báo giá',
  receiptNo: 'Số phiếu nhập',
  issueNo: 'Số phiếu xuất',
  cashNo: 'Số phiếu thu/chi',
  debitNo: 'Số chứng từ giảm trừ',
  transferNo: 'Số chứng từ',
  postingDate: 'Ngày hạch toán',
  voucherDate: 'Ngày chứng từ',
  orderDate: 'Ngày đơn hàng',
  quoteDate: 'Ngày báo giá',
  validUntil: 'Hiệu lực đến',
  deliveryDate: 'Ngày giao hàng',
  dueDate: 'Hạn thanh toán',
  customerName: 'Khách hàng',
  supplierName: 'Nhà cung cấp',
  partnerName: 'Đối tượng',
  objectName: 'Đối tượng',
  address: 'Địa chỉ',
  supplierAddress: 'Địa chỉ',
  description: 'Diễn giải',
  note: 'Ghi chú',
  reasonText: 'Lý do',
  reason: 'Lý do',
  person: 'Người nộp/nhận',
  deliverer: 'Người giao',
  receiver: 'Người nhận',
  invoiceNo: 'Số hóa đơn',
  invoiceDate: 'Ngày hóa đơn',
  creditDays: 'Số ngày được nợ',
  deliveryPlace: 'Địa điểm giao hàng',
  otherTerms: 'Điều khoản khác',
  exchangeRate: 'Tỷ giá',
  referenceNote: 'Tham chiếu',
  email: 'Email',
  phone: 'Điện thoại',
  jobTitle: 'Chức danh',
  lastName: 'Họ và đệm',
  firstName: 'Tên',
};

const LINE_FIELDS: Record<string, string> = {
  itemName: 'Tên hàng',
  description: 'Diễn giải',
  warehouseCode: 'Kho',
  unit: 'ĐVT',
  quantity: 'Số lượng',
  unitPrice: 'Đơn giá',
  amount: 'Số tiền',
  discountRate: 'Tỷ lệ CK',
  vatRate: '% thuế GTGT',
  vatAmount: 'Tiền thuế GTGT',
  lotNo: 'Số lô',
  expiryDate: 'Hạn dùng',
  debitAccount: 'TK Nợ',
  creditAccount: 'TK Có',
};

type Values = Record<string, unknown>;
type Line = Values & { id: string };

export function show(value: unknown): string {
  if (value === null || value === undefined || value === '') return '<Trống>';
  if (typeof value === 'number') return `<${value.toLocaleString('vi-VN')}>`;
  const text = String(value);
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  return date ? `<${date[3]}/${date[2]}/${date[1]}>` : `<${text}>`;
}

export const changed = (label: string, before: unknown, after: unknown) => `${label}: từ ${show(before)} thành ${show(after)}`;

const empty = (value: unknown) => value === null || value === undefined || value === '';

function compare(before: Values, after: Values, labels: Record<string, string>) {
  return Object.entries(labels)
    .filter(([key]) => (key in before || key in after) && !(empty(before[key]) && empty(after[key])) && before[key] !== after[key])
    .map(([key, label]) => changed(label, before[key], after[key]));
}

const lineTitle = (line: Line) => String(line.itemName || line.description || 'Dòng');

const lineSummary = (line: Line) =>
  Object.entries(LINE_FIELDS)
    .filter(([key]) => key !== 'itemName' && key !== 'description' && line[key])
    .map(([key, label]) => `${label}: ${show(line[key]).slice(1, -1)}`)
    .join('; ');

const total = (lines: Line[], key: string) => lines.reduce((sum, line) => sum + (Number(line[key]) || 0), 0);

export function describeChanges(before: object, after: object): string {
  const old = before as Values & { lines?: Line[] };
  const next = after as Values & { lines?: Line[] };
  const oldLines = old.lines ?? [];
  const newLines = next.lines ?? [];

  const header = compare(old, next, FIELDS);
  for (const [key, label] of [['amount', 'Tổng tiền hàng'], ['vatAmount', 'Tổng tiền thuế GTGT']] as const) {
    if (total(oldLines, key) !== total(newLines, key)) header.push(changed(label, total(oldLines, key), total(newLines, key)));
  }

  const oldById = new Map(oldLines.map((line) => [line.id, line]));
  const newIds = new Set(newLines.map((line) => line.id));
  const added = newLines.filter((l) => !oldById.has(l.id)).map((l) => `${lineTitle(l)}; ${lineSummary(l)}`);
  const removed = oldLines.filter((l) => !newIds.has(l.id)).map((l) => `${lineTitle(l)}; ${lineSummary(l)}`);
  const edited = newLines.flatMap((line) => {
    const previous = oldById.get(line.id);
    const parts = previous ? compare(previous, line, LINE_FIELDS) : [];
    return parts.length ? [`${lineTitle(line)}: ${parts.join('; ')}`] : [];
  });

  return [
    { title: 'Thông tin chung', items: header },
    { title: 'Thêm dòng chi tiết', items: added },
    { title: 'Sửa dòng chi tiết', items: edited },
    { title: 'Xóa dòng chi tiết', items: removed },
  ]
    .filter((section) => section.items.length > 0)
    .map((section, index) => [`${index + 1}. ${section.title}:`, ...section.items.map((item) => `- ${item}`)].join('\n'))
    .join('\n');
}
