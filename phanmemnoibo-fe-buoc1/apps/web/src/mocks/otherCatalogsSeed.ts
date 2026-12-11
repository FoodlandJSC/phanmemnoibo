import { defaultReading, type CashFlowItem, type CashFlowKind, type Currency, type InvoiceTemplate, type PaymentForm, type StatCode, type TaxRate } from '@foodland/shared';

/** Dữ liệu ban đầu của các danh mục "Khác", lấy các dòng đọc được trên ảnh MISA 08/12/2026. */
export const invoiceTemplatesSeed: InvoiceTemplate[] = (
  [
    ['01GTKT3/001', 'Hóa đơn giá trị gia tăng'],
    ['01GTKT0/001', 'Hóa đơn giá trị gia tăng (HĐ điện tử)'],
    ['02GTTT3/001', 'Hóa đơn bán hàng'],
    ['02GTTT0/001', 'Hóa đơn bán hàng (HĐ điện tử)'],
    ['04HGDL3/001', 'Phiếu xuất kho gửi bán hàng đại lý'],
    ['03XKNB3/001', 'Phiếu xuất kho kiêm vận chuyển hàng hóa nội bộ'],
    ['07KPTQ3/001', 'Hóa đơn bán hàng (dành cho tổ chức, cá nhân trong khu phi thuế quan)'],
  ] as const
).map(([code, name]) => ({ id: `iv-${code}`, code, name, isActive: true }));

export const paymentFormsSeed: PaymentForm[] = [
  { id: 'pf-1', name: 'Tiền mặt', description: 'Tiền mặt' },
  { id: 'pf-2', name: 'Chuyển khoản', description: 'Chuyển khoản' },
  { id: 'pf-3', name: 'TM/CK', description: 'Tiền mặt hoặc chuyển khoản' },
];

export const statCodesSeed: StatCode[] = (
  [
    ['XUAT HUY', 'Xuất hủy'],
    ['XUAT MARKETING', 'Xuất Marketing'],
    ['XUAT SU DUNG', 'Xuất sử dụng'],
  ] as const
).map(([code, name]) => ({ id: `sc-${code}`, code, name, parentId: null, description: '', isActive: true }));

const flow = (kind: CashFlowKind, code: string, name: string, recurring = false): CashFlowItem => ({ id: `cf-${code}`, kind, code, name, parentId: null, description: '', recurring, isActive: true });

export const cashFlowItemsSeed: CashFlowItem[] = [
  flow('receipt', '100', 'Thu từ bán hàng thu tiền ngay'),
  flow('receipt', '101', 'Thu nợ khách hàng'),
  flow('receipt', '102', 'Thu tạm ứng nhân viên'),
  flow('receipt', '103', 'Thu tiền góp vốn'),
  flow('receipt', '104', 'Thu tiền vay'),
  flow('receipt', '105', 'Thu khác'),
  flow('payment', '200', 'Chi mua hàng hóa thanh toán ngay'),
  flow('payment', '201', 'Chi trả nợ nhà cung cấp'),
  flow('payment', '202', 'Chi trả cho người lao động'),
  flow('payment', '203', 'Chi tạm ứng'),
  flow('payment', '204', 'Chi trả lãi vay'),
  flow('payment', '205', 'Chi nộp thuế'),
  flow('payment', '206', 'Tiền điện', true),
  flow('payment', '207', 'Tiền nước', true),
  flow('payment', '208', 'Tiền điện thoại', true),
  flow('payment', '209', 'Tiền thuê văn phòng, cửa hàng, thuê tài sản'),
  flow('payment', '210', 'Tiền thuê bốc dỡ, vận chuyển'),
  flow('payment', '211', 'Chi văn phòng phẩm'),
  flow('payment', '212', 'Chi khác'),
];

type Tax = [code: string, parent: string | null, name: string, unit: string, rate: number, ministryPrice?: number];

const taxRows = (prefix: string, rows: Tax[]): TaxRate[] =>
  rows.map(([code, parent, name, unit, rate, ministryPrice = 0]) => ({
    id: `${prefix}-${code}`,
    code,
    name,
    parentId: parent ? `${prefix}-${parent}` : null,
    unit,
    rate,
    provincePrice: 0,
    ministryPrice,
    isActive: true,
  }));

/** Một phần biểu thuế tiêu thụ đặc biệt đọc được trên ảnh (MISA có 136 dòng); thuế suất cần đối chiếu luật hiện hành. */
export const specialTaxSeed: TaxRate[] = taxRows('st', [
  ['1', null, 'Hàng hóa', '', 0],
  ['101', '1', 'Thuốc lá điếu, xì gà và các chế phẩm khác từ cây thuốc lá', '', 0],
  ['10100', '101', 'Thuốc lá điếu, xì gà và các chế phẩm khác từ cây thuốc lá', 'Bao', 70],
  ['10104', '101', 'Thuốc lá điếu, xì gà và các chế phẩm khác từ cây thuốc lá nhập khẩu', 'Bao', 70],
  ['102', '1', 'Rượu', '', 0],
  ['10200', '102', 'Rượu từ 20 độ trở lên', 'Lít', 65],
  ['10204', '102', 'Rượu dưới 20 độ', 'Lít', 35],
  ['10205', '102', 'Rượu từ 20 độ trở lên nhập khẩu bán ra trong nước', 'Lít', 65],
  ['10206', '102', 'Rượu dưới 20 độ nhập khẩu bán ra trong nước', 'Lít', 35],
  ['10300', '102', 'Bia', 'Lít', 65],
  ['10304', '102', 'Bia nhập khẩu bán ra trong nước', 'Lít', 65],
]);

/** Một phần biểu thuế tài nguyên đọc được trên ảnh (MISA có 933 dòng). */
export const resourceTaxSeed: TaxRate[] = taxRows('rt', [
  ['I', null, 'Khoáng sản kim loại', '', 0],
  ['I1', 'I', 'Sắt', '', 0],
  ['I2', 'I', 'Mangan (Măng-gan)', '', 0],
  ['I3', 'I', 'Titan', '', 0],
  ['I4', 'I', 'Vàng', '', 0],
  ['II', null, 'Khoáng sản không kim loại', '', 0],
  ['II1', 'II', 'Đất khai thác để san lấp, xây dựng công trình', 'M3', 7, 27_000],
  ['II101', 'II1', 'Đất Bazan nguyên khai', 'M3', 7, 49_000],
  ['II102', 'II1', 'Đất san lấp', 'M3', 7, 49_000],
  ['II2', 'II', 'Đá, sỏi', '', 0],
  ['II6', 'II', 'Cát làm thủy tinh (cát trắng)', 'M3', 15, 245_000],
  ['II7', 'II', 'Đất làm gạch, ngói', 'M3', 15, 50_000],
  ['II15', 'II', 'Secpentin (Quặng secpentin)', 'Tấn', 6, 125_000],
]);

/** [mã, tên, tỷ giá, đang theo dõi]. Tỷ giá là số mặc định cũ trên ảnh, chỉ để mẫu. */
const CURRENCIES: [string, string, number, boolean][] = [
  ['VND', 'Việt Nam đồng', 1, true],
  ['USD', 'Đô la Mỹ', 20960, true],
  ['EUR', 'Đồng tiền chung châu Âu', 27272, false],
  ['JPY', 'Yên Nhật', 222, false],
  ['AUD', 'Đô la Úc', 21876, false],
  ['CNY', 'Nhân dân tệ Trung Quốc', 3388, false],
  ['GBP', 'Bảng Anh', 31814, false],
  ['HKD', 'Đô la Hồng Kông', 2722, false],
  ['KHR', 'Riel Campuchia', 5, false],
  ['LAK', 'Kíp Lào', 3, false],
  ['SGD', 'Đô la Singapore', 16911, false],
  ['THB', 'Bath Thái', 735, false],
  ['RUB', 'Rúp Nga', 436, false],
  ['KRW', 'Won Hàn Quốc', 20, false],
  ['NZD', 'Đô la New Zealand', 16309, false],
  ['NOK', 'Krone Na Uy', 2968, false],
];

export const currenciesSeed = (): Currency[] =>
  CURRENCIES.map(([code, name, rate, isActive]) => ({
    id: `cu-${code}`,
    code,
    name,
    operator: '*',
    cashAccount: code === 'VND' ? '1111' : '1112',
    bankAccount: code === 'VND' ? '1121' : '1122',
    readingVi: defaultReading(code, name, 'vi'),
    readingEn: defaultReading(code, name, 'en'),
    denominations: [],
    rates: [{ id: `cu-${code}-r`, buy: rate, sell: rate, effectiveDate: '2026-01-01', updatedAt: '', note: '' }],
    isActive,
  }));
