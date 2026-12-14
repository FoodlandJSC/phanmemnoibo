/**
 * Chỉ tiêu của các mẫu báo cáo tài chính theo Thông tư 200/2014/TT-BTC.
 * [GIẢ ĐỊNH] Ảnh MISA mới có trang 1 của B01; chỉ tiêu các trang sau và cách lấy tài khoản của từng chỉ tiêu theo TT200.
 */
import type { ISODate } from '@foodland/shared';
import type { Ledger } from './generalLedger';

export type Value = (book: Ledger, asOf: ISODate) => number;

export interface FormLine {
  name: string;
  code?: string;
  /** Cột "Thuyết minh". */
  ref?: string;
  bold?: boolean;
  /** Cộng từ các mã số khác. */
  sum?: string[];
  value?: Value;
}

/** Dư Nợ trừ dư Có; TK hao mòn, dự phòng (dư Có) tự ra số âm. */
const debit = (...accounts: string[]): Value => (book, asOf) => book.net(accounts, asOf);
const credit = (...accounts: string[]): Value => (book, asOf) => -book.net(accounts, asOf);
/** TK công nợ: tách riêng đối tượng đang dư Nợ và đang dư Có. */
const owing = (account: string): Value => (book, asOf) => book.sides([account], asOf, 'partner').debit;
const owed = (account: string): Value => (book, asOf) => book.sides([account], asOf, 'partner').credit;
const debitParts = (...accounts: string[]): Value => (book, asOf) => book.sides(accounts, asOf, 'account').debit;
const creditParts = (...accounts: string[]): Value => (book, asOf) => book.sides(accounts, asOf, 'account').credit;

const yearStart = (date: ISODate) => `${date.slice(0, 4)}-01-01`;
/** Lợi nhuận chưa kết chuyển của các năm trước và của năm đang xem. */
const profitBefore: Value = (book, asOf) => -book.net(['421'], asOf) + book.profit('0000-01-01', `${Number(asOf.slice(0, 4)) - 1}-12-31`);
const profitThisYear: Value = (book, asOf) => book.profit(yearStart(asOf), asOf);

const line = (code: string, name: string, extra: Omit<FormLine, 'code' | 'name'> = {}): FormLine => ({ code, name, ...extra });
const head = (code: string, name: string, sum: string[], ref?: string): FormLine => ({ code, name, sum, ref, bold: true });

/** B01-DN: Bảng cân đối kế toán. */
export const BALANCE_SHEET: FormLine[] = [
  { name: 'TÀI SẢN', bold: true },
  head('100', 'A. TÀI SẢN NGẮN HẠN', ['110', '120', '130', '140', '150']),
  head('110', 'I. Tiền và các khoản tương đương tiền', ['111', '112']),
  line('111', '1. Tiền', { ref: 'VI.01', value: debit('111', '112', '113') }),
  line('112', '2. Các khoản tương đương tiền'),
  head('120', 'II. Đầu tư tài chính ngắn hạn', ['121', '122', '123']),
  line('121', '1. Chứng khoán kinh doanh', { value: debit('121') }),
  line('122', '2. Dự phòng giảm giá chứng khoán kinh doanh (*)', { value: debit('2291') }),
  line('123', '3. Đầu tư nắm giữ đến ngày đáo hạn', { value: (book, asOf) => book.net(['128'], asOf) - book.net(['1283'], asOf) }),
  head('130', 'III. Các khoản phải thu ngắn hạn', ['131', '132', '133', '134', '135', '136', '137', '139']),
  line('131', '1. Phải thu ngắn hạn của khách hàng', { ref: 'VI.03.a', value: owing('131') }),
  line('132', '2. Trả trước cho người bán ngắn hạn', { value: owing('331') }),
  line('133', '3. Phải thu nội bộ ngắn hạn', { value: debit('136') }),
  line('134', '4. Phải thu theo tiến độ kế hoạch hợp đồng xây dựng', { value: debitParts('337') }),
  line('135', '5. Phải thu về cho vay ngắn hạn', { value: debit('1283') }),
  line('136', '6. Phải thu ngắn hạn khác', { ref: 'VI.04.a', value: (book, asOf) => debitParts('138', '141', '334', '338', '344')(book, asOf) - debitParts('1381')(book, asOf) }),
  line('137', '7. Dự phòng phải thu ngắn hạn khó đòi (*)', { value: debit('2293') }),
  line('139', '8. Tài sản thiếu chờ xử lý', { ref: 'VI.05', value: debitParts('1381') }),
  head('140', 'IV. Hàng tồn kho', ['141', '149'], 'VI.07'),
  line('141', '1. Hàng tồn kho', { value: debit('151', '152', '153', '154', '155', '156', '157', '158') }),
  line('149', '2. Dự phòng giảm giá hàng tồn kho (*)', { value: debit('2294') }),
  head('150', 'V. Tài sản ngắn hạn khác', ['151', '152', '153', '154', '155']),
  line('151', '1. Chi phí trả trước ngắn hạn', { ref: 'VI.13.a', value: debit('242') }),
  line('152', '2. Thuế GTGT được khấu trừ', { value: debit('133') }),
  line('153', '3. Thuế và các khoản khác phải thu Nhà nước', { ref: 'VI.17.b', value: debitParts('333') }),
  line('154', '4. Giao dịch mua bán lại trái phiếu Chính phủ', { value: debitParts('171') }),
  line('155', '5. Tài sản ngắn hạn khác', { ref: 'VI.14.a' }),
  head('200', 'B. TÀI SẢN DÀI HẠN', ['210', '220', '230', '240', '250', '260']),
  head('210', 'I. Các khoản phải thu dài hạn', ['211', '212', '213', '214', '215', '216', '219']),
  line('211', '1. Phải thu dài hạn của khách hàng', { ref: 'VI.03.b' }),
  line('212', '2. Trả trước cho người bán dài hạn'),
  line('213', '3. Vốn kinh doanh ở đơn vị trực thuộc'),
  line('214', '4. Phải thu nội bộ dài hạn'),
  line('215', '5. Phải thu về cho vay dài hạn'),
  line('216', '6. Phải thu dài hạn khác', { ref: 'VI.04.b', value: debit('244') }),
  line('219', '7. Dự phòng phải thu dài hạn khó đòi (*)'),
  head('220', 'II. Tài sản cố định', ['221', '224', '227']),
  line('221', '1. Tài sản cố định hữu hình', { ref: 'VI.09', sum: ['222', '223'] }),
  line('222', '- Nguyên giá', { value: debit('211') }),
  // Bút toán ghi thẳng vào TK 214 (không chi tiết) tính vào TSCĐ hữu hình.
  line('223', '- Giá trị hao mòn lũy kế (*)', { value: (book, asOf) => book.net(['214'], asOf) - book.net(['2142', '2143', '2147'], asOf) }),
  line('224', '2. Tài sản cố định thuê tài chính', { ref: 'VI.11', sum: ['225', '226'] }),
  line('225', '- Nguyên giá', { value: debit('212') }),
  line('226', '- Giá trị hao mòn lũy kế (*)', { value: debit('2142') }),
  line('227', '3. Tài sản cố định vô hình', { ref: 'VI.10', sum: ['228', '229'] }),
  line('228', '- Nguyên giá', { value: debit('213') }),
  line('229', '- Giá trị hao mòn lũy kế (*)', { value: debit('2143') }),
  head('230', 'III. Bất động sản đầu tư', ['231', '232'], 'VI.12'),
  line('231', '- Nguyên giá', { value: debit('217') }),
  line('232', '- Giá trị hao mòn lũy kế (*)', { value: debit('2147') }),
  head('240', 'IV. Tài sản dở dang dài hạn', ['241', '242'], 'VI.08'),
  line('241', '1. Chi phí sản xuất, kinh doanh dở dang dài hạn'),
  line('242', '2. Chi phí xây dựng cơ bản dở dang', { value: debit('241') }),
  head('250', 'V. Đầu tư tài chính dài hạn', ['251', '252', '253', '254', '255'], 'VI.02'),
  line('251', '1. Đầu tư vào công ty con', { value: debit('221') }),
  line('252', '2. Đầu tư vào công ty liên doanh, liên kết', { value: debit('222') }),
  line('253', '3. Đầu tư góp vốn vào đơn vị khác', { value: debit('2281') }),
  line('254', '4. Dự phòng đầu tư tài chính dài hạn (*)', { value: debit('2292') }),
  line('255', '5. Đầu tư nắm giữ đến ngày đáo hạn'),
  head('260', 'VI. Tài sản dài hạn khác', ['261', '262', '263', '268']),
  line('261', '1. Chi phí trả trước dài hạn', { ref: 'VI.13.b' }),
  line('262', '2. Tài sản thuế thu nhập hoãn lại', { ref: 'VI.24.a', value: debit('243') }),
  line('263', '3. Thiết bị, vật tư, phụ tùng thay thế dài hạn'),
  line('268', '4. Tài sản dài hạn khác', { ref: 'VI.14.b' }),
  head('270', 'TỔNG CỘNG TÀI SẢN (270 = 100 + 200)', ['100', '200']),
  { name: 'NGUỒN VỐN', bold: true },
  head('300', 'C. NỢ PHẢI TRẢ', ['310', '330']),
  head('310', 'I. Nợ ngắn hạn', ['311', '312', '313', '314', '315', '316', '317', '318', '319', '320', '321', '322', '323', '324']),
  line('311', '1. Phải trả người bán ngắn hạn', { ref: 'VI.16.a', value: owed('331') }),
  line('312', '2. Người mua trả tiền trước ngắn hạn', { value: owed('131') }),
  line('313', '3. Thuế và các khoản phải nộp Nhà nước', { ref: 'VI.17.a', value: creditParts('333') }),
  line('314', '4. Phải trả người lao động', { value: creditParts('334') }),
  line('315', '5. Chi phí phải trả ngắn hạn', { ref: 'VI.18.a', value: credit('335') }),
  line('316', '6. Phải trả nội bộ ngắn hạn', { value: credit('336') }),
  line('317', '7. Phải trả theo tiến độ kế hoạch hợp đồng xây dựng', { value: creditParts('337') }),
  line('318', '8. Doanh thu chưa thực hiện ngắn hạn', { ref: 'VI.20.a', value: creditParts('3387') }),
  line('319', '9. Phải trả ngắn hạn khác', {
    ref: 'VI.19.a',
    // TK 141 dư Có (nhân viên hoàn ứng nhiều hơn số đã tạm ứng) cũng là khoản còn phải trả.
    value: (book, asOf) => creditParts('138', '141', '338', '344')(book, asOf) - creditParts('3387')(book, asOf),
  }),
  line('320', '10. Vay và nợ thuê tài chính ngắn hạn', { ref: 'VI.15.a', value: credit('341') }),
  line('321', '11. Dự phòng phải trả ngắn hạn', { ref: 'VI.23.a', value: credit('352') }),
  line('322', '12. Quỹ khen thưởng, phúc lợi', { value: credit('353') }),
  line('323', '13. Quỹ bình ổn giá', { value: credit('357') }),
  line('324', '14. Giao dịch mua bán lại trái phiếu Chính phủ', { value: creditParts('171') }),
  head('330', 'II. Nợ dài hạn', ['331', '332', '333', '334', '335', '336', '337', '338', '339', '340', '341', '342', '343']),
  line('331', '1. Phải trả người bán dài hạn', { ref: 'VI.16.b' }),
  line('332', '2. Người mua trả tiền trước dài hạn'),
  line('333', '3. Chi phí phải trả dài hạn', { ref: 'VI.18.b' }),
  line('334', '4. Phải trả nội bộ về vốn kinh doanh'),
  line('335', '5. Phải trả nội bộ dài hạn'),
  line('336', '6. Doanh thu chưa thực hiện dài hạn', { ref: 'VI.20.b' }),
  line('337', '7. Phải trả dài hạn khác', { ref: 'VI.19.b' }),
  line('338', '8. Vay và nợ thuê tài chính dài hạn', { ref: 'VI.15.b' }),
  line('339', '9. Trái phiếu chuyển đổi', { ref: 'VI.21' }),
  line('340', '10. Cổ phiếu ưu đãi', { ref: 'VI.22' }),
  line('341', '11. Thuế thu nhập hoãn lại phải trả', { ref: 'VI.24.b', value: credit('347') }),
  line('342', '12. Dự phòng phải trả dài hạn', { ref: 'VI.23.b' }),
  line('343', '13. Quỹ phát triển khoa học và công nghệ', { value: credit('356') }),
  head('400', 'D. VỐN CHỦ SỞ HỮU', ['410', '430']),
  head('410', 'I. Vốn chủ sở hữu', ['411', '412', '413', '414', '415', '416', '417', '418', '419', '420', '421', '422'], 'VI.25'),
  line('411', '1. Vốn góp của chủ sở hữu', { value: (book, asOf) => -book.net(['411'], asOf) + book.net(['4112', '4113', '4118'], asOf) }),
  line('412', '2. Thặng dư vốn cổ phần', { value: credit('4112') }),
  line('413', '3. Quyền chọn chuyển đổi trái phiếu', { value: credit('4113') }),
  line('414', '4. Vốn khác của chủ sở hữu', { value: credit('4118') }),
  line('415', '5. Cổ phiếu quỹ (*)', { value: debit('419') }),
  line('416', '6. Chênh lệch đánh giá lại tài sản', { value: credit('412') }),
  line('417', '7. Chênh lệch tỷ giá hối đoái', { value: credit('413') }),
  line('418', '8. Quỹ đầu tư phát triển', { value: credit('414') }),
  line('419', '9. Quỹ hỗ trợ sắp xếp doanh nghiệp', { value: credit('417') }),
  line('420', '10. Quỹ khác thuộc vốn chủ sở hữu', { value: credit('418') }),
  line('421', '11. Lợi nhuận sau thuế chưa phân phối', { sum: ['421a', '421b'] }),
  line('421a', '- LNST chưa phân phối lũy kế đến cuối kỳ trước', { value: profitBefore }),
  line('421b', '- LNST chưa phân phối kỳ này', { value: profitThisYear }),
  line('422', '12. Nguồn vốn đầu tư XDCB', { value: credit('441') }),
  head('430', 'II. Nguồn kinh phí và quỹ khác', ['431', '432']),
  line('431', '1. Nguồn kinh phí', { value: (book, asOf) => -book.net(['461'], asOf) - book.net(['161'], asOf) }),
  line('432', '2. Nguồn kinh phí đã hình thành TSCĐ', { value: credit('466') }),
  head('440', 'TỔNG CỘNG NGUỒN VỐN (440 = 300 + 400)', ['300', '400']),
];

export type PeriodValue = (book: Ledger, from: ISODate, to: ISODate) => number;

export interface ProfitLine {
  code: string;
  name: string;
  ref?: string;
  value?: PeriodValue;
  /** Cộng (+) và trừ (−) các mã số khác. */
  plus?: string[];
  minus?: string[];
}

const turnover = (side: 'debit' | 'credit', ...accounts: string[]): PeriodValue => (book, from, to) => book.turnover(accounts, side, from, to);
/** Chi phí: bên Nợ trừ phần ghi giảm bên Có. */
const expense = (account: string): PeriodValue => (book, from, to) => -book.profit(from, to, [account]);
export const CASH_AND_LOAN = ['111', '112', '113', '335', '341'];

/** B02-DN: Báo cáo kết quả hoạt động kinh doanh. */
export const INCOME_STATEMENT: ProfitLine[] = [
  { code: '01', name: '1. Doanh thu bán hàng và cung cấp dịch vụ', ref: 'VII.1', value: turnover('credit', '511') },
  { code: '02', name: '2. Các khoản giảm trừ doanh thu', ref: 'VII.2', value: expense('521') },
  { code: '10', name: '3. Doanh thu thuần về bán hàng và cung cấp dịch vụ (10 = 01 − 02)', plus: ['01'], minus: ['02'] },
  { code: '11', name: '4. Giá vốn hàng bán', ref: 'VII.3', value: expense('632') },
  { code: '20', name: '5. Lợi nhuận gộp về bán hàng và cung cấp dịch vụ (20 = 10 − 11)', plus: ['10'], minus: ['11'] },
  { code: '21', name: '6. Doanh thu hoạt động tài chính', ref: 'VII.4', value: turnover('credit', '515') },
  { code: '22', name: '7. Chi phí tài chính', ref: 'VII.5', value: expense('635') },
  { code: '23', name: '- Trong đó: Chi phí lãi vay', value: (book, from, to) => book.turnover(['635'], 'debit', from, to, CASH_AND_LOAN) },
  { code: '25', name: '8. Chi phí bán hàng', ref: 'VII.8', value: expense('641') },
  { code: '26', name: '9. Chi phí quản lý doanh nghiệp', ref: 'VII.8', value: expense('642') },
  { code: '30', name: '10. Lợi nhuận thuần từ hoạt động kinh doanh (30 = 20 + (21 − 22) − 25 − 26)', plus: ['20', '21'], minus: ['22', '25', '26'] },
  { code: '31', name: '11. Thu nhập khác', ref: 'VII.6', value: turnover('credit', '711') },
  { code: '32', name: '12. Chi phí khác', ref: 'VII.7', value: expense('811') },
  { code: '40', name: '13. Lợi nhuận khác (40 = 31 − 32)', plus: ['31'], minus: ['32'] },
  { code: '50', name: '14. Tổng lợi nhuận kế toán trước thuế (50 = 30 + 40)', plus: ['30', '40'] },
  { code: '51', name: '15. Chi phí thuế TNDN hiện hành', ref: 'VII.10', value: expense('8211') },
  { code: '52', name: '16. Chi phí thuế TNDN hoãn lại', ref: 'VII.11', value: expense('8212') },
  { code: '60', name: '17. Lợi nhuận sau thuế thu nhập doanh nghiệp (60 = 50 − 51 − 52)', plus: ['50'], minus: ['51', '52'] },
  { code: '70', name: '18. Lãi cơ bản trên cổ phiếu (*)' },
  { code: '71', name: '19. Lãi suy giảm trên cổ phiếu (*)' },
];

/** Ba phần của báo cáo lưu chuyển tiền tệ; phần đầu khác nhau giữa trực tiếp và gián tiếp. */
export const CASH_DIRECT_OPERATING: [code: string, name: string][] = [
  ['01', '1. Tiền thu từ bán hàng, cung cấp dịch vụ và doanh thu khác'],
  ['02', '2. Tiền chi trả cho người cung cấp hàng hóa và dịch vụ'],
  ['03', '3. Tiền chi trả cho người lao động'],
  ['04', '4. Tiền lãi vay đã trả'],
  ['05', '5. Thuế thu nhập doanh nghiệp đã nộp'],
  ['06', '6. Tiền thu khác từ hoạt động kinh doanh'],
  ['07', '7. Tiền chi khác cho hoạt động kinh doanh'],
];

export const CASH_INVESTING: [code: string, name: string][] = [
  ['21', '1. Tiền chi để mua sắm, xây dựng TSCĐ và các tài sản dài hạn khác'],
  ['22', '2. Tiền thu từ thanh lý, nhượng bán TSCĐ và các tài sản dài hạn khác'],
  ['23', '3. Tiền chi cho vay, mua các công cụ nợ của đơn vị khác'],
  ['24', '4. Tiền thu hồi cho vay, bán lại các công cụ nợ của đơn vị khác'],
  ['25', '5. Tiền chi đầu tư góp vốn vào đơn vị khác'],
  ['26', '6. Tiền thu hồi đầu tư góp vốn vào đơn vị khác'],
  ['27', '7. Tiền thu lãi cho vay, cổ tức và lợi nhuận được chia'],
];

export const CASH_FINANCING: [code: string, name: string][] = [
  ['31', '1. Tiền thu từ phát hành cổ phiếu, nhận vốn góp của chủ sở hữu'],
  ['32', '2. Tiền trả lại vốn góp cho các chủ sở hữu, mua lại cổ phiếu của doanh nghiệp đã phát hành'],
  ['33', '3. Tiền thu từ đi vay'],
  ['34', '4. Tiền trả nợ gốc vay'],
  ['35', '5. Tiền trả nợ gốc thuê tài chính'],
  ['36', '6. Cổ tức, lợi nhuận đã trả cho chủ sở hữu'],
];

/** Chỉ tiêu của một khoản tiền vào, ra, theo tài khoản đối ứng. */
export function cashLineOf(counter: string, received: boolean): string {
  const is = (...accounts: string[]) => accounts.some((a) => counter.startsWith(a));
  // Hoàn tiền bán hàng, nhận lại tiền mua hàng được trừ ngay vào chỉ tiêu tương ứng.
  if (is('511', '521', '131', '3331')) return '01';
  if (is('331', '151', '152', '153', '155', '156', '157', '133', '641', '642', '627', '242')) return '02';
  if (is('121')) return received ? '01' : '02';
  if (received) {
    if (is('128', '171')) return '24';
    if (is('221', '222', '228')) return '26';
    if (is('515')) return '27';
    if (is('411')) return '31';
    if (is('341')) return '33';
    return '06';
  }
  if (is('334')) return '03';
  if (is('635', '335')) return '04';
  if (is('3334')) return '05';
  if (is('211', '212', '213', '217', '241')) return '21';
  if (is('128')) return '23';
  if (is('221', '222', '228')) return '25';
  if (is('411', '419')) return '32';
  if (is('3412')) return '35';
  if (is('341')) return '34';
  if (is('421')) return '36';
  return '07';
}

/** Tình hình thực hiện nghĩa vụ với nhà nước: mã số → tài khoản 333. */
export const TAX_LINES: [code: string, name: string, accounts: string[]][] = [
  ['11', '1. Thuế GTGT hàng bán nội địa', ['33311']],
  ['12', '2. Thuế GTGT hàng nhập khẩu', ['33312']],
  ['13', '3. Thuế tiêu thụ đặc biệt', ['3332']],
  ['14', '4. Thuế xuất, nhập khẩu', ['3333']],
  ['15', '5. Thuế thu nhập doanh nghiệp', ['3334']],
  ['16', '6. Thuế thu nhập cá nhân', ['3335']],
  ['17', '7. Thuế tài nguyên', ['3336']],
  ['18', '8. Thuế nhà đất, tiền thuê đất', ['3337']],
  ['19', '9. Thuế bảo vệ môi trường', ['33381']],
  ['20', '10. Các loại thuế khác', ['33382']],
];
export const FEE_LINES: [code: string, name: string, accounts: string[]][] = [
  ['31', '1. Các khoản phụ thu', []],
  ['32', '2. Các khoản phí, lệ phí', ['3339']],
  ['33', '3. Các khoản khác', []],
];
