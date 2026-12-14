/**
 * B09-DN: Thuyết minh báo cáo tài chính, theo bản PDF MISA. Chỉ tiêu nào sổ cái tính được thì có số, còn lại để
 * trống để kế toán tự thuyết minh (như MISA).
 */
import type { ISODate, PaperLine, PaperSheet, PaperTable, ReportColumn, ReportParams, ReportRow } from '@foodland/shared';
import { previousPeriod } from './cashReportsDb';
import { CASH_AND_LOAN } from './financialForms';
import { NOTES_TEXT } from './financialNotesText';
import type { Ledger } from './generalLedger';
import { col, money } from './reportColumns';

/** Một dòng bảng: chỉ có nhãn, hoặc nhãn kèm số theo thứ tự cột. Nhãn bắt đầu bằng "**" thì in đậm. */
type Item = string | [label: string, ...values: (number | null)[]];
/** Tiêu đề cột số; mảng [nhóm, ...cột] là tiêu đề hai tầng. */
type Head = string | [group: string, ...titles: string[]];

const heading = (text: string): PaperLine => ({ text, bold: true });
const text = (...lines: PaperLine[]): PaperTable => ({ lines, columns: [], rows: [] });

function table(lines: PaperLine[], heads: Head[], items: Item[], first = 'Chỉ tiêu'): PaperTable {
  const titles = heads.flatMap((h): { title: string; group?: string }[] => (typeof h === 'string' ? [{ title: h }] : h.slice(1).map((title) => ({ title, group: h[0] }))));
  const width = titles.length > 5 ? 100 : 130;
  const columns: ReportColumn[] = [
    col('name', first, { width: Math.max(200, 700 - titles.length * width) }),
    ...titles.map((t, i) => money(`v${i}`, t.title, { width, group: t.group, parens: true, blankZero: true, sum: false })),
  ];
  const rows = items.map((item, i): ReportRow => {
    const [label, ...values] = typeof item === 'string' ? [item] : item;
    const strong = label.startsWith('**');
    return { id: `r${i}`, strong, cells: { name: strong ? label.slice(2) : label, ...Object.fromEntries(values.map((v, k) => [`v${k}`, v])) } };
  });
  return { lines, columns, rows };
}

const sum = (values: number[]) => values.reduce((s, v) => s + v, 0);

export function financialNotes(book: Ledger, params: ReportParams, signs: Pick<PaperSheet, 'signs' | 'signDate' | 'signerNames' | 'footer' | 'signDateText'>): PaperSheet {
  const { from, to } = params;
  const before = new Date(`${from}T00:00:00Z`);
  before.setUTCDate(before.getUTCDate() - 1);
  const start: ISODate = before.toISOString().slice(0, 10);
  const previous = previousPeriod(from, to);
  const year = `${to.slice(0, 4)}-01-01`;
  const yearOpen = `${Number(to.slice(0, 4)) - 1}-12-31`;
  const lastYearOpen = `${Number(to.slice(0, 4)) - 2}-12-31`;

  /** [cuối kỳ, đầu kỳ] */
  const both = (of: (date: ISODate) => number): [number, number] => [of(to), of(start)];
  const debit = (...accounts: string[]) => both((d) => book.net(accounts, d));
  const credit = (...accounts: string[]) => both((d) => -book.net(accounts, d));
  /** [kỳ này, kỳ trước] */
  const periods = (of: (a: ISODate, b: ISODate) => number): [number, number] => [of(from, to), of(previous.from, previous.to)];
  const incurred = (...accounts: string[]) => periods((a, b) => book.turnover(accounts, 'credit', a, b));
  const spent = (...accounts: string[]) => periods((a, b) => -book.profit(a, b, accounts));
  const add = (...rows: [number, number][]): [number, number] => [sum(rows.map((r) => r[0])), sum(rows.map((r) => r[1]))];
  const END_START = ['Cuối kỳ', 'Đầu kỳ'];
  const NOW_BEFORE = ['Kỳ này', 'Kỳ trước'];

  /* ----- VI.01 đến VI.08 ----- */
  const cash = [debit('111'), debit('112'), debit('113')] as const;
  const held = [debit('1281'), debit('1282'), debit('128')] as const;
  const otherHeld = ([0, 1] as const).map((i) => held[2][i] - held[0][i] - held[1][i]) as [number, number];
  const receivable = both((d) => book.sides(['131'], d, 'partner').debit);
  const otherReceivable = both((d) => book.sides(['1385', '1388', '141', '334', '338'], d, 'account').debit);
  const stockNames: [string, string][] = [
    ['- Hàng đang đi trên đường', '151'],
    ['- Nguyên liệu, vật liệu', '152'],
    ['- Công cụ, dụng cụ', '153'],
    ['- Chi phí sản xuất kinh doanh dở dang', '154'],
    ['- Thành phẩm', '155'],
    ['- Hàng hóa', '156'],
    ['- Hàng gửi đi bán', '157'],
  ];
  const stocks = stockNames.map(([name, account]) => [name, debit(account)] as const);
  const stockTotal = add(...stocks.map(([, v]) => v));

  /* ----- VI.09 TSCĐ hữu hình ----- */
  const assetAccounts = ['2111', '2112', '2113', '2114', '2115', null, '2118'];
  const assetRow = (label: string, of: (account: string) => number, totalAccount = '211'): Item => [
    label,
    ...assetAccounts.map((a) => (a ? of(a) : 0)),
    of(totalAccount),
  ];
  const onlyTotal = (label: string, value: number): Item => [label, ...assetAccounts.map(() => 0), value];
  const depreciation = (d: ISODate) => -book.net(['2141'], d);

  /* ----- VI.17 thuế ----- */
  const CASH = ['111', '112', '113'];
  const tax = (account: string) => {
    const open = -book.net([account], start);
    const paid = book.turnover([account], 'debit', from, to, CASH);
    const due = book.turnover([account], 'credit', from, to) - (book.turnover([account], 'debit', from, to) - paid);
    return [open, due, paid, open + due - paid];
  };
  const taxNames: [string, string][] = [
    ['- Thuế giá trị gia tăng', '3331'],
    ['- Thuế tiêu thụ đặc biệt', '3332'],
    ['- Thuế xuất nhập khẩu', '3333'],
    ['- Thuế thu nhập doanh nghiệp', '3334'],
    ['- Thuế thu nhập cá nhân', '3335'],
    ['- Thuế tài nguyên', '3336'],
    ['- Thuế nhà đất và tiền thuê đất', '3337'],
    ['- Các loại thuế khác', '3338'],
    ['- Các khoản phí, lệ phí và các khoản phải nộp khác', '3339'],
  ];
  const taxes = taxNames.map(([name, account]) => [name, tax(account)] as const);

  /* ----- VI.19, VI.25 ----- */
  const otherPayables: [string, [number, number]][] = [
    ['- Tài sản thừa chờ giải quyết', credit('3381')],
    ['- Kinh phí công đoàn', credit('3382')],
    ['- Bảo hiểm xã hội', credit('3383')],
    ['- Bảo hiểm y tế', credit('3384')],
    ['- Bảo hiểm thất nghiệp', credit('3386')],
    ['- Phải trả về cổ phần hóa', credit('3385')],
    ['- Nhận ký quỹ, ký cược ngắn hạn', credit('344')],
    ['- Cổ tức, lợi nhuận phải trả', [0, 0]],
    ['- Các khoản phải trả, phải nộp khác', credit('3388', '3387')],
  ];
  const otherPayableTotal = add(...otherPayables.map(([, v]) => v));

  const equityAccounts = [['4111'], ['4112'], ['4113'], ['4118'], ['412'], ['413'], ['421', '414', '417', '418'], ['441', '419']];
  const equityRow = (label: string, of: (accounts: string[], i: number) => number): Item => {
    const values = equityAccounts.map(of);
    return [label, ...values, sum(values)];
  };
  /** Cột lợi nhuận gồm cả lãi, lỗ chưa kết chuyển đến ngày đó. */
  const equityAt = (date: ISODate) => (accounts: string[], i: number) => -book.net(accounts, date) + (i === 6 ? book.profit('0000-01-01', date) : 0);
  const equityMove = (side: 'debit' | 'credit') => (accounts: string[]) => book.turnover(accounts, side, year, to);
  const profitThisYear = book.profit(year, to);

  /* ----- VII ----- */
  const goodsRevenue = incurred('5111', '5112');
  const serviceRevenue = incurred('5113');
  const reductions = [spent('5211'), spent('5213'), spent('5212')] as const;
  const costOfGoods = spent('632');
  const finance = incurred('515');
  const interest = periods((a, b) => book.turnover(['635'], 'debit', a, b, CASH_AND_LOAN));
  const financeCost = spent('635');
  const otherFinanceCost = ([0, 1] as const).map((i) => financeCost[i] - interest[i]) as [number, number];
  const otherIncome = incurred('711');
  const otherCost = spent('811');
  const admin = spent('642');
  const selling = spent('641');
  const currentTax = spent('8211');
  const deferredTax = spent('8212');

  const pairs = (names: string[]): Item[] => names.map((n) => n);

  const sections: PaperTable[] = [
    text(...NOTES_TEXT.split('\n').map((line): PaperLine => (line.startsWith('# ') ? heading(line.slice(2)) : line))),

    table([heading('01. Tiền')], END_START, [
      ['- Tiền mặt', ...cash[0]],
      ['- Tiền gửi ngân hàng', ...cash[1]],
      ['- Tiền đang chuyển', ...cash[2]],
      ['**Cộng', ...add(...cash)],
    ]),
    table(
      [heading('02. Các khoản đầu tư tài chính'), heading('a) Chứng khoán kinh doanh')],
      [['Cuối kỳ', 'Giá gốc', 'Giá trị hợp lý', 'Dự phòng'], ['Đầu kỳ', 'Giá gốc', 'Giá trị hợp lý', 'Dự phòng']],
      pairs([
        '- Tổng giá trị cổ phiếu (chi tiết từng loại cổ phiếu chiếm từ 10% trên tổng giá trị cổ phiếu trở lên)',
        '- Tổng giá trị trái phiếu (chi tiết từng loại trái phiếu chiếm từ 10% trên tổng giá trị trái phiếu trở lên)',
        '- Các khoản đầu tư khác',
      ]),
    ),
    text('- Lý do thay đổi đối với từng khoản đầu tư/loại cổ phiếu, trái phiếu', 'Về số lượng:', 'Về giá trị:'),
    table([heading('b) Đầu tư nắm giữ đến ngày đáo hạn')], [['Cuối kỳ', 'Giá gốc', 'Giá trị ghi sổ'], ['Đầu kỳ', 'Giá gốc', 'Giá trị ghi sổ']], [
      'b1) Ngắn hạn',
      ['- Tiền gửi có kỳ hạn', held[0][0], 0, held[0][1], 0],
      ['- Trái phiếu', held[1][0], 0, held[1][1], 0],
      ['- Các khoản đầu tư khác', otherHeld[0], 0, otherHeld[1], 0],
      'b2) Dài hạn',
      '- Tiền gửi có kỳ hạn',
      '- Trái phiếu',
      '- Các khoản đầu tư khác',
    ]),
    table(
      [heading('c) Đầu tư góp vốn vào đơn vị khác (chi tiết theo từng khoản đầu tư theo tỷ lệ vốn nắm giữ và tỷ lệ quyền biểu quyết)')],
      [['Cuối kỳ', 'Giá gốc', 'Dự phòng', 'Giá trị hợp lý'], ['Đầu kỳ', 'Giá gốc', 'Dự phòng', 'Giá trị hợp lý']],
      pairs(['- Đầu tư vào công ty con', '- Đầu tư vào công ty liên doanh, liên kết;', '- Đầu tư vào đơn vị khác;']),
    ),
    text(
      '- Tóm tắt tình hình hoạt động của các công ty con, công ty liên doanh, liên kết trong kỳ;',
      '- Các giao dịch trọng yếu giữa doanh nghiệp và công ty con, liên doanh, liên kết trong kỳ',
      '- Trường hợp không xác định được giá trị hợp lý thì giải trình lý do.',
    ),
    table([heading('03. Phải thu của khách hàng')], END_START, [
      ['a) Phải thu của khách hàng ngắn hạn', ...receivable],
      '- Chi tiết các khoản phải thu của khách hàng chiếm từ 10% trở lên trên tổng phải thu khách hàng',
      '- Các khoản phải thu khách hàng khác',
      'b) Phải thu của khách hàng dài hạn (tương tự ngắn hạn)',
      'c) Phải thu của khách hàng là các bên liên quan (chi tiết từng đối tượng)',
    ]),
    table([heading('04. Phải thu khác')], [['Cuối kỳ', 'Giá trị', 'Dự phòng'], ['Đầu kỳ', 'Giá trị', 'Dự phòng']], [
      'a) Ngắn hạn',
      '- Phải thu về cổ phần hoá;',
      '- Phải thu về cổ tức và lợi nhuận được chia;',
      '- Phải thu người lao động;',
      '- Ký cược, ký quỹ',
      '- Cho mượn;',
      '- Các khoản chi hộ;',
      ['- Phải thu khác.', otherReceivable[0], 0, otherReceivable[1], 0],
      'b) Dài hạn',
      ['- Ký cược, ký quỹ', book.net(['244'], to), 0, book.net(['244'], start), 0],
      '- Phải thu khác.',
      ['**Cộng', otherReceivable[0] + book.net(['244'], to), 0, otherReceivable[1] + book.net(['244'], start), 0],
    ]),
    table([heading('05. Tài sản thiếu chờ xử lý (Chi tiết từng loại tài sản thiếu)')], [['Cuối kỳ', 'Số lượng', 'Giá trị'], ['Đầu kỳ', 'Số lượng', 'Giá trị']], pairs(['a) Tiền;', 'b) Hàng tồn kho;', 'c) TSCĐ;', 'd) Tài sản khác.'])),
    table([heading('06. Nợ xấu')], [['Cuối kỳ', 'Giá gốc', 'Giá trị có thể thu hồi', 'Đối tượng nợ'], ['Đầu kỳ', 'Giá gốc', 'Giá trị có thể thu hồi', 'Đối tượng nợ']], [
      '- Tổng giá trị các khoản phải thu, cho vay quá hạn thanh toán hoặc chưa quá hạn nhưng khó có khả năng thu hồi (trong đó chi tiết thời gian quá hạn và giá trị các khoản nợ phải thu, cho vay quá hạn theo từng đối tượng nếu khoản nợ phải thu theo từng đối tượng đó chiếm từ 10% trở lên trên tổng số nợ quá hạn)',
      '- Thông tin về các khoản tiền phạt, phải thu về lãi trả chậm… phát sinh từ các khoản nợ quá hạn nhưng không được ghi nhận doanh thu;',
      '- Khả năng thu hồi nợ phải thu quá hạn.',
      '**Cộng',
    ]),
    table([heading('07. Hàng tồn kho')], [['Cuối kỳ', 'Giá gốc', 'Dự phòng'], ['Đầu kỳ', 'Giá gốc', 'Dự phòng']], [
      ...stocks.map(([name, v]): Item => [name, v[0], 0, v[1], 0]),
      '- Hàng hóa kho bảo thuế',
      '- Hàng hóa bất động sản',
      ['**Cộng', stockTotal[0], -book.net(['2294'], to), stockTotal[1], -book.net(['2294'], start)],
    ]),
    text(
      '- Giá trị hàng tồn kho ứ đọng, kém, mất phẩm chất không có khả năng tiêu thụ tại thời điểm cuối kỳ; Nguyên nhân và hướng xử lý đối với hàng tồn kho ứ đọng, kém, mất phẩm chất',
      '- Giá trị hàng tồn kho dùng để thế chấp, cầm cố bảo đảm các khoản nợ phải trả tại thời điểm cuối kỳ;',
      '- Lý do dẫn đến việc trích lập thêm hoặc hoàn nhập dự phòng giảm giá hàng tồn kho.',
    ),
    table([heading('08. Tài sản dở dang dài hạn')], [['Cuối kỳ', 'Giá gốc', 'Giá trị có thể thu hồi'], ['Đầu kỳ', 'Giá gốc', 'Giá trị có thể thu hồi']], [
      'a) Chi phí sản xuất, kinh doanh dở dang dài hạn (Chi tiết cho từng loại, nêu lí do vì sao không hoàn thành trong một chu kỳ sản xuất, kinh doanh thông thường)',
      '.........',
      '**Cộng',
    ]),
    table([], END_START, [
      ['b) Xây dựng cơ bản dở dang (Chi tiết cho các công trình chiếm từ 10% trên tổng giá trị XDCB)', ...debit('241')],
      '- Mua sắm;',
      '- XDCB;',
      '- Sửa chữa.',
      ['**Cộng', ...debit('241')],
    ]),
    table(
      [heading('09. Tăng, giảm tài sản cố định hữu hình')],
      ['Nhà cửa, vật kiến trúc', 'Máy móc, thiết bị', 'Phương tiện vận tải, truyền dẫn', 'Thiết bị, dụng cụ quản lý', 'Cây lâu năm, súc vật', 'Kết cấu hạ tầng do NN ĐTXD', 'TSCĐ hữu hình khác', 'Tổng cộng'],
      [
        '**Nguyên giá',
        assetRow('Số dư đầu năm', (a) => book.net([a], yearOpen)),
        assetRow('- Mua trong năm', (a) => book.turnover([a], 'debit', year, to)),
        '- Đầu tư XDCB hoàn thành',
        '- Tăng khác',
        '- Chuyển sang bất động sản đầu tư',
        '- Thanh lý, nhượng bán',
        assetRow('- Giảm khác', (a) => book.turnover([a], 'credit', year, to)),
        assetRow('Số dư cuối năm', (a) => book.net([a], to)),
        '**Giá trị hao mòn lũy kế',
        onlyTotal('Số dư đầu năm', depreciation(yearOpen)),
        onlyTotal('- Khấu hao trong năm', book.turnover(['2141'], 'credit', year, to)),
        '- Tăng khác',
        '- Chuyển sang bất động sản đầu tư',
        '- Thanh lý, nhượng bán',
        onlyTotal('- Giảm khác', book.turnover(['2141'], 'debit', year, to)),
        onlyTotal('Số dư cuối năm', depreciation(to)),
        '**Giá trị còn lại',
        onlyTotal('- Tại ngày đầu năm', book.net(['211'], yearOpen) - depreciation(yearOpen)),
        onlyTotal('- Tại ngày cuối năm', book.net(['211'], to) - depreciation(to)),
      ],
      'Khoản mục',
    ),
    text(
      '- Giá trị còn lại cuối năm của TSCĐ hữu hình đã dùng để thế chấp, cầm cố đảm bảo các khoản cho vay:',
      '- Nguyên giá TSCĐ cuối năm đã khấu hao hết nhưng vẫn còn sử dụng:',
      '- Nguyên giá TSCĐ cuối năm chờ thanh lý:',
      '- Các cam kết về việc mua, bán TSCĐ hữu hình có giá trị lớn trong tương lai:',
      '- Các thay đổi khác về TSCĐ hữu hình:',
    ),
    table(
      [heading('10. Tăng, giảm tài sản cố định vô hình')],
      ['Quyền sử dụng đất', 'Quyền phát hành', 'Bản quyền, bằng sáng chế', 'Nhãn hiệu hàng hóa', 'Phần mềm máy tính', 'Giấy phép và giấy phép nhượng quyền', 'TSCĐ vô hình khác', 'Tổng cộng'],
      pairs([
        '**Nguyên giá',
        'Số dư đầu năm',
        '- Mua trong năm',
        '- Tạo ra từ nội bộ doanh nghiệp',
        '- Tăng do hợp nhất kinh doanh',
        '- Tăng khác',
        '- Thanh lý, nhượng bán',
        '- Giảm khác',
        'Số dư cuối năm',
        '**Giá trị hao mòn lũy kế',
        'Số dư đầu năm',
        '- Khấu hao trong năm',
        '- Tăng khác',
        '- Thanh lý nhượng bán',
        '- Giảm khác',
        'Số dư cuối năm',
        '**Giá trị còn lại',
        '- Tại ngày đầu năm',
        '- Tại ngày cuối năm',
      ]),
      'Khoản mục',
    ),
    text(
      '- Giá trị còn lại cuối kỳ của TSCĐ vô hình dùng để thế chấp, cầm cố đảm bảo khoản vay:',
      '- Nguyên giá TSCĐ vô hình đã khấu hao hết nhưng vẫn sử dụng:',
      '- Thuyết minh số liệu và giải trình khác:',
    ),
    table(
      [heading('11. Tăng, giảm tài sản cố định thuê tài chính')],
      ['Nhà cửa, vật kiến trúc', 'Máy móc, thiết bị', 'Phương tiện vận tải, truyền dẫn', 'Thiết bị, dụng cụ quản lý', 'Tài sản cố định hữu hình khác', 'Tài sản cố định vô hình', 'Tổng cộng'],
      pairs([
        '**Nguyên giá',
        'Số dư đầu năm',
        '- Thuê tài chính trong năm',
        '- Mua lại TSCĐ thuê tài chính',
        '- Tăng khác',
        '- Trả lại TSCĐ thuê tài chính',
        '- Giảm khác',
        'Số dư cuối năm',
        '**Giá trị hao mòn lũy kế',
        'Số dư đầu năm',
        '- Khấu hao trong năm',
        '- Mua lại TSCĐ thuê tài chính',
        '- Tăng khác',
        '- Trả lại TSCĐ thuê tài chính',
        '- Giảm khác',
        'Số dư cuối năm',
        '**Giá trị còn lại',
        '- Tại ngày đầu năm',
        '- Tại ngày cuối năm',
      ]),
      'Khoản mục',
    ),
    text('* Tiền thuê phát sinh thêm được ghi nhận là chi phí trong năm:', '* Căn cứ để xác định tiền thuê phát sinh thêm:', '* Điều khoản gia hạn thuê hoặc quyền được mua tài sản:'),
    table(
      [heading('12. Tăng, giảm bất động sản đầu tư')],
      ['Số đầu kỳ', 'Giảm trong kỳ', 'Tăng trong kỳ', 'Số cuối kỳ'],
      pairs(
        ['a) Bất động sản đầu tư cho thuê', 'b) Bất động sản đầu tư nắm giữ chờ tăng giá'].flatMap((part, i) => [
          `**${part}`,
          ...['Nguyên giá', i === 0 ? 'Giá trị hao mòn lũy kế' : 'Tổn thất do suy giảm giá', 'Giá trị còn lại'].flatMap((g) => [
            `**${g}`,
            '- Quyền sử dụng đất',
            '- Nhà',
            '- Nhà và quyền sử dụng đất',
            '- Cơ sở hạ tầng',
          ]),
        ]),
      ),
      'Khoản mục',
    ),
    text(
      '- Giá trị còn lại cuối kỳ của BĐSĐT dùng để thế chấp, cầm cố đảm bảo khoản vay;',
      '- Nguyên giá BĐSĐT đã khấu hao hết nhưng vẫn cho thuê hoặc nắm giữ chờ tăng giá;',
      '- Thuyết minh số liệu và giải trình khác.',
    ),
    table([heading('13. Chi phí trả trước')], END_START, [
      'a) Ngắn hạn (chi tiết theo từng khoản mục)',
      '- Chi phí trả trước về thuê hoạt động TSCĐ;',
      '- Công cụ, dụng cụ xuất dùng;',
      '- Chi phí đi vay;',
      '- Các khoản khác (nêu chi tiết nếu có giá trị lớn).',
      'b) Dài hạn',
      '- Chi phí thành lập doanh nghiệp',
      '- Chi phí mua bảo hiểm;',
      '- Các khoản khác (nêu chi tiết nếu có giá trị lớn).',
      '**Cộng',
    ]),
    table([heading('14. Tài sản khác')], END_START, ['a) Ngắn hạn (chi tiết theo từng khoản mục)', 'b) Dài hạn (chi tiết theo từng khoản mục)', '**Cộng']),
    table(
      [heading('15. Vay và nợ thuê tài chính')],
      [['Cuối kỳ', 'Giá trị', 'Số không có khả năng trả nợ'], ['Trong kỳ', 'Tăng', 'Giảm'], ['Đầu kỳ', 'Giá trị', 'Số không có khả năng trả nợ']],
      ['a) Vay ngắn hạn', 'b) Vay dài hạn', '**Cộng'].map((label): Item =>
        label === 'b) Vay dài hạn'
          ? label
          : [label, -book.net(['341'], to), 0, book.turnover(['341'], 'credit', from, to), book.turnover(['341'], 'debit', from, to), -book.net(['341'], start), 0],
      ),
    ),
    table(
      [heading('c) Các khoản nợ thuê tài chính')],
      [['Kỳ này', 'Tổng khoản thanh toán tiền thuê tài chính', 'Trả tiền lãi thuê', 'Trả nợ gốc'], ['Kỳ trước', 'Tổng khoản thanh toán tiền thuê tài chính', 'Trả tiền lãi thuê', 'Trả nợ gốc']],
      pairs(['- Từ 1 năm trở xuống', '- Trên 1 năm đến 5 năm', '- Trên 5 năm']),
      'Thời hạn',
    ),
    table([heading('d) Số vay và nợ thuê tài chính quá hạn chưa thanh toán')], [['Cuối kỳ', 'Gốc', 'Lãi'], ['Đầu kỳ', 'Gốc', 'Lãi']], pairs(['- Vay:', '- Nợ thuê tài chính:', '- Lý do chưa thanh toán', '**Cộng'])),
    text('đ) Thuyết minh chi tiết về các khoản vay và nợ thuê tài chính đối với các bên liên quan', '.....'),
    table([heading('16. Phải trả người bán')], [['Cuối kỳ', 'Giá trị', 'Số có khả năng trả nợ'], ['Đầu kỳ', 'Giá trị', 'Số có khả năng trả nợ']], (() => {
      const payable = both((d) => book.sides(['331'], d, 'partner').credit);
      const line = (label: string): Item => [label, payable[0], 0, payable[1], 0];
      return [
        line('a) Các khoản phải trả người bán ngắn hạn'),
        '- Chi tiết cho từng đối tượng chiếm từ 10% trở lên trên tổng số phải trả',
        '- Phải trả cho các đối tượng khác',
        'b) Các khoản phải trả người bán dài hạn (chi tiết tương tự ngắn hạn)',
        line('**Cộng'),
        'c) Số nợ quá hạn chưa thanh toán',
        '- Chi tiết từng đối tượng chiếm 10% trở lên trên tổng số quá hạn;',
        '- Các đối tượng khác',
        '**Cộng',
        'd) Phải trả người bán là các bên liên quan (chi tiết cho từng đối tượng)',
      ];
    })()),
    table([heading('17. Thuế và các khoản phải nộp nhà nước')], ['Đầu kỳ', 'Số phải nộp trong kỳ', 'Số đã thực nộp trong kỳ', 'Cuối kỳ'], [
      'a) Phải nộp (chi tiết theo từng loại thuế)',
      ...taxes.map(([name, v]): Item => [name, ...v]),
      ['**Cộng', ...[0, 1, 2, 3].map((i) => sum(taxes.map(([, v]) => v[i]!)))],
      'b) Phải thu (chi tiết theo từng loại thuế)',
      ...taxNames.map(([name]) => name),
      '**Cộng',
    ]),
    table([heading('18. Chi phí phải trả')], END_START, [
      ['a) Ngắn hạn', ...credit('335')],
      '- Trích trước chi phí tiền lương trong thời gian nghỉ phép',
      '- Chi phí trong thời gian ngừng kinh doanh',
      '- Chi phí trích trước tạm tính giá vốn hàng hóa, thành phẩm BĐS đã bán',
      '- Các khoản trích trước khác',
      'b) Dài hạn',
      '- Lãi vay',
      '- Các khoản khác (chi tiết từng khoản)',
      ['**Cộng', ...credit('335')],
    ]),
    table([heading('19. Phải trả khác')], END_START, [
      'a) Ngắn hạn',
      ...otherPayables.map(([name, v]): Item => [name, ...v]),
      ['**Cộng', ...otherPayableTotal],
      'b) Dài hạn (chi tiết theo từng khoản mục)',
      '- Nhận ký quỹ, ký cược dài hạn',
      '- Các khoản phải trả, phải nộp khác',
      '**Cộng',
    ]),
    text('c) Số nợ quá hạn chưa thanh toán (chi tiết từng khoản mục, lý do chưa thanh toán nợ quá hạn)'),
    table([heading('20. Doanh thu chưa thực hiện')], END_START, [
      'a) Ngắn hạn',
      '- Doanh thu nhận trước;',
      '- Doanh thu từ chương trình khách hàng truyền thống;',
      '- Các khoản doanh thu chưa thực hiện khác.',
      '**Cộng',
      'b) Dài hạn',
      '- Doanh thu nhận trước;',
      '- Doanh thu từ chương trình khách hàng truyền thống;',
      '- Các khoản doanh thu chưa thực hiện khác.',
      '**Cộng',
      'c) Khả năng không thực hiện được hợp đồng với khách hàng (chi tiết từng khoản mục, lý do không có khả năng thực hiện).',
    ]),
    table(
      [heading('21. Trái phiếu phát hành'), heading('21.1. Trái phiếu thường')],
      [['Cuối kỳ', 'Giá trị', 'Lãi suất', 'Kỳ hạn'], ['Đầu kỳ', 'Giá trị', 'Lãi suất', 'Kỳ hạn']],
      pairs([
        'a) Trái phiếu phát hành',
        '- Loại phát hành theo mệnh giá;',
        '- Loại phát hành có chiết khấu;',
        '- Loại phát hành có phụ trội.',
        '**Cộng',
        'b) Thuyết minh chi tiết về trái phiếu các bên liên quan nắm giữ (theo từng loại trái phiếu)',
        '.....',
        '**Cộng',
      ]),
    ),
    text(
      heading('21.2. Trái phiếu chuyển đổi'),
      'a. Trái phiếu chuyển đổi tại thời điểm đầu kỳ:',
      '- Thời điểm phát hành, kỳ hạn gốc và kỳ hạn còn lại từng loại trái phiếu chuyển đổi;',
      '- Số lượng từng loại trái phiếu chuyển đổi;',
      '- Mệnh giá, lãi suất từng loại trái phiếu chuyển đổi;',
      '- Tỷ lệ chuyển đổi thành cổ phiếu từng loại trái phiếu chuyển đổi;',
      '- Lãi suất chiết khấu dùng để xác định giá trị phần nợ gốc của từng loại trái phiếu chuyển đổi;',
      '- Giá trị phần nợ gốc và phần quyền chọn cổ phiếu của từng loại trái phiếu chuyển đổi.',
      'b. Trái phiếu chuyển đổi phát hành thêm trong kỳ:',
      '- Thời điểm phát hành, kỳ hạn gốc từng loại trái phiếu chuyển đổi;',
      '- Số lượng từng loại trái phiếu chuyển đổi;',
      '- Mệnh giá, lãi suất từng loại trái phiếu chuyển đổi;',
      '- Tỷ lệ chuyển đổi thành cổ phiếu từng loại trái phiếu chuyển đổi;',
      '- Lãi suất chiết khấu dùng để xác định giá trị phần nợ gốc của từng loại trái phiếu chuyển đổi;',
      '- Giá trị phần nợ gốc và phần quyền chọn cổ phiếu của từng loại trái phiếu chuyển đổi.',
      'c. Trái phiếu chuyển đổi được chuyển thành cổ phiếu trong kỳ:',
      '- Số lượng từng loại trái phiếu đã chuyển đổi thành cổ phiếu trong kỳ; Số lượng cổ phiếu phát hành thêm trong kỳ để chuyển đổi trái phiếu;',
      '- Giá trị phần nợ gốc của trái phiếu chuyển đổi được ghi tăng vốn chủ sở hữu.',
      'd. Trái phiếu chuyển đổi đã đáo hạn không được chuyển thành cổ phiếu trong kỳ:',
      '- Số lượng từng loại trái phiếu đã đáo hạn không chuyển đổi thành cổ phiếu trong kỳ;',
      '- Giá trị phần nợ gốc của trái phiếu chuyển đổi được hoàn trả cho nhà đầu tư',
      'e. Trái phiếu chuyển đổi tại thời điểm cuối kỳ:',
      '- Kỳ hạn gốc và kỳ hạn còn lại từng loại trái phiếu chuyển đổi;',
      '- Số lượng từng loại trái phiếu chuyển đổi;',
      '- Mệnh giá, lãi suất từng loại trái phiếu chuyển đổi;',
      '- Tỷ lệ chuyển đổi thành cổ phiếu từng loại trái phiếu chuyển đổi;',
      '- Lãi suất chiết khấu dùng để xác định giá trị phần nợ gốc của từng loại trái phiếu chuyển đổi;',
      '- Giá trị phần nợ gốc và phần quyền chọn cổ phiếu của từng loại trái phiếu chuyển đổi.',
      'g) Thuyết minh chi tiết về trái phiếu các bên liên quan nắm giữ (theo từng loại trái phiếu)',
      heading('22. Cổ phiếu ưu đãi phân loại là nợ phải trả'),
      '- Mệnh giá;',
      '- Đối tượng được phát hành (ban lãnh đạo, cán bộ, nhân viên, đối tượng khác);',
      '- Điều khoản mua lại (Thời gian, giá mua lại, các điều khoản cơ bản khác trong hợp đồng phát hành);',
      '- Giá trị đã mua lại trong kỳ;',
      '- Các thuyết minh khác.',
    ),
    table([heading('23. Dự phòng phải trả')], END_START, [
      'a) Ngắn hạn',
      ['- Dự phòng bảo hành sản phẩm hàng hóa;', ...credit('352')],
      '- Dự phòng bảo hành công trình xây dựng;',
      '- Dự phòng tái cơ cấu;',
      '- Dự phòng phải trả khác (Chi phí sửa chữa TSCĐ định kỳ, chi phí hoàn nguyên môi trường...)',
      ['**Cộng', ...credit('352')],
      'b) Dài hạn',
      '- Dự phòng bảo hành sản phẩm hàng hóa;',
      '- Dự phòng bảo hành công trình xây dựng;',
      '- Dự phòng tái cơ cấu;',
      '- Dự phòng phải trả khác (Chi phí sửa chữa TSCĐ định kỳ, chi phí hoàn nguyên môi trường...)',
      '**Cộng',
    ]),
    table([heading('24. Tài sản thuế thu nhập hoãn lại và thuế thu nhập hoãn lại phải trả')], END_START, [
      ['**a - Tài sản thuế thu nhập hoãn lại', ...debit('243')],
      '- Thuế suất thuế TNDN sử dụng để xác định giá trị tài sản thuế thu nhập hoãn lại',
      '- Tài sản thuế thu nhập hoãn lại liên quan đến khoản lỗ tính thuế chưa sử dụng',
      '- Tài sản thuế thu nhập hoãn lại liên quan đến khoản ưu đãi tính thuế chưa sử dụng',
      '- Tài sản thuế thu nhập hoãn lại liên quan đến khoản chênh lệch tạm thời được khấu trừ',
      '- Số bù trừ với thuế thu nhập hoãn lại phải trả',
      ['**b - Thuế thu nhập hoãn lại phải trả', ...credit('347')],
      '- Thuế suất thuế TNDN sử dụng để xác định giá trị thuế thu nhập hoãn lại phải trả',
      '- Thuế thu nhập hoãn lại phải trả phát sinh từ các khoản chênh lệch tạm thời chịu thuế',
      '- Số bù trừ với tài sản thuế thu nhập hoãn lại',
    ]),
    table(
      [heading('25. Vốn chủ sở hữu'), heading('a- Bảng đối chiếu biến động của vốn chủ sở hữu')],
      ['Vốn góp của chủ sở hữu', 'Thặng dư vốn cổ phần', 'Quyền chọn chuyển đổi trái phiếu', 'Vốn khác của chủ sở hữu', 'Chênh lệch đánh giá lại tài sản', 'Chênh lệch tỷ giá', 'LNST chưa phân phối và các quỹ', 'Các khoản mục khác', 'Tổng cộng'],
      [
        equityRow('**Số dư đầu năm trước', equityAt(lastYearOpen)),
        '- Tăng vốn trong năm trước',
        '- Lãi trong năm trước',
        '- Tăng khác',
        '- Giảm vốn trong năm trước',
        '- Lỗ trong năm trước',
        '- Giảm khác',
        equityRow('**Số dư đầu năm nay', equityAt(yearOpen)),
        equityRow('- Tăng vốn trong năm nay', equityMove('credit')),
        equityRow('- Lãi trong năm nay', (_, i) => (i === 6 ? Math.max(profitThisYear, 0) : 0)),
        '- Tăng khác',
        equityRow('- Giảm vốn trong năm nay', equityMove('debit')),
        equityRow('- Lỗ trong năm nay', (_, i) => (i === 6 ? Math.max(-profitThisYear, 0) : 0)),
        '- Giảm khác',
        equityRow('**Số dư cuối năm nay', equityAt(to)),
      ],
    ),
    table([heading('b- Chi tiết vốn đầu tư của chủ sở hữu')], END_START, pairs(['- Vốn góp của công ty mẹ (nếu là công ty con)', '- Vốn góp của các đối tượng khác', '**Cộng'])),
    table([heading('c- Các giao dịch về vốn với các chủ sở hữu và phân phối cổ tức, chia lợi nhuận')], NOW_BEFORE, pairs(['- Vốn đầu tư của chủ sở hữu', '+ Vốn góp đầu năm', '+ Vốn góp tăng trong năm', '+ Vốn góp giảm trong năm', '+ Vốn góp cuối năm', '- Cổ tức, lợi nhuận đã chia'])),
    table([heading('d. Cổ phiếu')], END_START, pairs([
      '- Số lượng cổ phiếu đăng ký phát hành',
      '- Số lượng cổ phiếu đã bán ra công chúng',
      '+ Cổ phiếu phổ thông',
      '+ Cổ phiếu ưu đãi (loại được phân loại là VCSH)',
      '- Số lượng cổ phiếu được mua lại (cổ phiếu quỹ)',
      '+ Cổ phiếu phổ thông',
      '+ Cổ phiếu ưu đãi (loại được phân loại là VCSH)',
      '- Số lượng cổ phiếu đang lưu hành',
      '+ Cổ phiếu phổ thông',
      '+ Cổ phiếu ưu đãi (loại được phân loại là VCSH)',
    ])),
    text(
      '* Mệnh giá cổ phiếu đang lưu hành:',
      heading('đ- Cổ tức'),
      '- Cổ tức đã công bố sau ngày kết thúc kỳ kế toán năm',
      '+ Cổ tức đã công bố trên cổ phiếu phổ thông:',
      '+ Cổ tức đã công bố trên cổ phiếu ưu đãi:',
      '- Cổ tức của cổ phiếu ưu đãi lũy kế chưa được ghi nhận',
      heading('e- Các quỹ của doanh nghiệp'),
      '- Quỹ đầu tư phát triển:',
      '- Quỹ hỗ trợ sắp xếp doanh nghiệp',
      '- Quỹ khác thuộc vốn chủ sở hữu:',
      heading('g- Thu nhập và chi phí, lãi hoặc lỗ được ghi nhận trực tiếp vào vốn chủ sở hữu theo quy định của các chuẩn mực kế toán cụ thể:'),
      '-....',
      '-....',
    ),
    table([heading('26. Chênh lệch đánh giá lại tài sản')], NOW_BEFORE, ['Lí do thay đổi giữa số đầu năm và cuối năm (đánh giá lại trong trường hợp nào, tài sản nào được đánh giá lại, theo quyết định nào?...).']),
    table([heading('27. Chênh lệch tỷ giá')], NOW_BEFORE, pairs(['- Chênh lệch tỷ giá do chuyển đổi BCTC lập bằng ngoại tệ sang VND', '- Chênh lệch tỷ giá phát sinh vì các nguyên nhân khác (nói rõ nguyên nhân)'])),
    table([heading('28. Nguồn kinh phí')], NOW_BEFORE, pairs(['- Nguồn kinh phí được cấp trong năm', '- Chi sự nghiệp', '- Nguồn kinh phí còn lại cuối năm'])),
    table(
      [heading('29. Các khoản mục ngoài Bảng cân đối kế toán'), 'a) Tài sản thuê ngoài: Tổng số tiền thuê tối thiểu trong tương lai của hợp đồng thuê hoạt động tài sản không hủy ngang theo các thời hạn'],
      END_START,
      pairs(['- Từ 1 năm trở xuống;', '- Trên 1 năm đến 5 năm;', '- Trên 5 năm;']),
    ),
    table(
      ['b) Tài sản nhận giữ hộ: Doanh nghiệp phải thuyết minh chi tiết về số lượng, chủng loại, quy cách, phẩm chất tại thời điểm cuối kỳ:'],
      ['Tên hàng', 'Chủng loại, quy cách, phẩm chất', 'ĐVT', 'Số lượng'],
      pairs(['- Vật tư hàng hoá nhận giữ hộ, gia công, nhận ủy thác:', '- Hàng hoá nhận bán hộ, nhận ký gửi, nhận cầm cố, thế chấp:']),
      'Mã hàng',
    ),
    text(
      'c) Ngoại tệ các loại: Doanh nghiệp phải thuyết minh chi tiết số lượng từng loại ngoại tệ tính theo nguyên tệ. Vàng tiền tệ phải trình bày khối lượng theo đơn vị tính trong nước và quốc tế Ounce, thuyết minh giá trị tính theo USD',
      'd) Vàng tiền tệ: Doanh nghiệp phải thuyết minh chi tiết giá gốc, số lượng (theo đơn vị tính quốc tế) và chủng loại các loại vàng tiền tệ',
      'đ) Nợ khó đòi đã xử lý: Doanh nghiệp phải thuyết minh chi tiết giá trị (theo nguyên tệ và VND) các khoản nợ khó đòi đã xử lý trong vòng 10 năm kể từ ngày xử lý theo từng đối tượng, nguyên nhân đã xoá sổ kế toán nợ khó đòi',
      'e) Các thông tin khác về các khoản mục ngoài Bảng cân đối kế toán',
      heading('30. Các thông tin khác do doanh nghiệp tự thuyết minh, giải trình.'),
      heading('VII - Thông tin bổ sung cho các khoản mục trình bày trong Báo cáo kết quả hoạt động kinh doanh'),
    ),
    table([heading('1. Tổng doanh thu bán hàng và cung cấp dịch vụ (Mã số 01)')], NOW_BEFORE, [
      'a. Doanh thu',
      ['- Doanh thu bán hàng', ...goodsRevenue],
      ['- Doanh thu cung cấp dịch vụ', ...serviceRevenue],
      '- Doanh thu hợp đồng xây dựng',
      '+ Doanh thu của hợp đồng xây dựng được ghi nhận trong kỳ;',
      '+ Tổng doanh thu lũy kế của hợp đồng xây dựng được ghi nhận đến thời điểm lập báo cáo tài chính;',
      ['**Cộng', ...incurred('511')],
      'b) Doanh thu đối với các bên liên quan (chi tiết từng đối tượng).',
      'c) Trường hợp ghi nhận doanh thu cho thuê tài sản là tổng số tiền nhận trước, doanh nghiệp phải thuyết minh thêm để so sánh sự khác biệt giữa việc ghi nhận doanh thu theo phương pháp phân bổ dần theo thời gian cho thuê; Khả năng suy giảm lợi nhuận và luồng tiền trong tương lai do đã ghi nhận doanh thu đối với toàn bộ số tiền nhận trước.',
    ]),
    table([heading('2. Các khoản giảm trừ doanh thu (Mã số 02)')], NOW_BEFORE, [
      ['- Chiết khấu thương mại', ...reductions[0]],
      ['- Giảm giá hàng bán', ...reductions[1]],
      ['- Hàng bán bị trả lại', ...reductions[2]],
      ['**Cộng', ...spent('521')],
    ]),
    table([heading('3. Giá vốn hàng bán (Mã số 11)')], NOW_BEFORE, [
      ['- Giá vốn của hàng hóa đã bán', ...costOfGoods],
      '- Giá vốn của thành phẩm đã bán',
      'Trong đó: Giá vốn trích trước của hàng hóa, thành phẩm bất động sản đã bán bao gồm:',
      '+ Hạng mục chi phí trích trước',
      '+ Giá trị trích trước vào chi phí của từng hạng mục',
      '+ Thời gian chi phí dự kiến phát sinh.',
      '- Giá vốn của dịch vụ đã cung cấp',
      '- Giá trị còn lại, chi phí nhượng bán, thanh lý của BĐS đầu tư',
      '- Chi phí kinh doanh bất động sản đầu tư',
      '- Giá trị hàng tồn kho mất mát trong kỳ',
      '- Giá trị từng loại hàng tồn kho hao hụt ngoài định mức trong kỳ',
      '- Dự phòng giảm giá hàng tồn kho',
      '- Các khoản ghi giảm giá vốn hàng bán',
      ['**Cộng', ...costOfGoods],
    ]),
    table([heading('4. Doanh thu hoạt động tài chính (Mã số 21)')], NOW_BEFORE, [
      '- Lãi tiền gửi, tiền cho vay',
      '- Lãi bán các khoản đầu tư',
      '- Cổ tức, lợi nhuận được chia',
      '- Lãi chênh lệch tỷ giá',
      '- Lãi bán hàng trả chậm, chiết khấu thanh toán',
      ['- Doanh thu hoạt động tài chính khác', ...finance],
      ['**Cộng', ...finance],
    ]),
    table([heading('5. Chi phí tài chính (Mã số 22)')], NOW_BEFORE, [
      ['- Lãi tiền vay', ...interest],
      '- Chiết khấu thanh toán, lãi bán hàng trả chậm',
      '- Lỗ do thanh lý các khoản đầu tư tài chính',
      '- Lỗ chênh lệch tỷ giá',
      '- Dự phòng giảm giá chứng khoán kinh doanh và tổn thất đầu tư',
      ['- Chi phí tài chính khác', ...otherFinanceCost],
      '- Các khoản ghi giảm chi phí tài chính.',
      ['**Cộng', ...financeCost],
    ]),
    table([heading('6. Thu nhập khác')], NOW_BEFORE, ['- Thanh lý, nhượng bán TSCĐ;', '- Lãi do đánh giá lại tài sản;', '- Tiền phạt thu được;', '- Thuế được giảm;', ['- Các khoản khác.', ...otherIncome], ['**Cộng', ...otherIncome]]),
    table([heading('7. Chi phí khác')], NOW_BEFORE, ['- Giá trị còn lại TSCĐ và chi phí thanh lý, nhượng bán TSCĐ;', '- Lỗ do đánh giá lại tài sản;', '- Các khoản bị phạt;', ['- Các khoản khác.', ...otherCost], ['**Cộng', ...otherCost]]),
    table([heading('8. Chi phí bán hàng và chi phí quản lý doanh nghiệp')], NOW_BEFORE, [
      ['a) Các khoản chi phí quản lý doanh nghiệp phát sinh trong kỳ', ...admin],
      '- Chi tiết các khoản chiếm từ 10% trở lên trên tổng chi phí QLDN;',
      ['- Các khoản chi phí QLDN khác.', ...admin],
      ['b) Các khoản chi phí bán hàng phát sinh trong kỳ', ...selling],
      '- Chi tiết các khoản chiếm từ 10% trở lên trên tổng chi phí bán hàng;',
      ['- Các khoản chi phí bán hàng khác.', ...selling],
      'c) Các khoản ghi giảm chi phí bán hàng và chi phí quản lý doanh nghiệp',
      '- Hoàn nhập dự phòng bảo hành sản phẩm, hàng hóa;',
      '- Hoàn nhập dự phòng tái cơ cấu, dự phòng khác;',
      '- Các khoản ghi giảm khác.',
    ]),
    table([heading('9. Chi phí sản xuất kinh doanh theo yếu tố')], NOW_BEFORE, pairs(['- Chi phí nguyên liệu, vật liệu', '- Chi phí nhân công', '- Chi phí khấu hao tài sản cố định', '- Chi phí dịch vụ mua ngoài', '- Chi phí khác bằng tiền', '**Cộng'])),
    table([heading('10. Chi phí thuế thu nhập doanh nghiệp hiện hành (Mã số 51)')], NOW_BEFORE, [
      ['- Chi phí thuế thu nhập doanh nghiệp tính trên thu nhập chịu thuế năm hiện hành', ...currentTax],
      '- Điều chỉnh chi phí thuế thu nhập doanh nghiệp của các năm trước vào chi phí thuế thu nhập hiện hành năm nay',
      ['- Tổng chi phí thuế thu nhập doanh nghiệp hiện hành', ...currentTax],
    ]),
    table([heading('11. Chi phí thuế thu nhập doanh nghiệp hoãn lại (Mã số 52)')], NOW_BEFORE, [
      '- Chi phí thuế thu nhập doanh nghiệp hoãn lại phát sinh từ các khoản chênh lệch tạm thời phải chịu thuế',
      '- Chi phí thuế thu nhập doanh nghiệp hoãn lại phát sinh từ việc hoàn nhập tài sản thuế thu nhập hoãn lại',
      '- Thu nhập thuế thu nhập doanh nghiệp hoãn lại phát sinh từ các khoản chênh lệch tạm thời được khấu trừ',
      '- Thu nhập thuế thu nhập doanh nghiệp hoãn lại phát sinh từ các khoản lỗ tính thuế và ưu đãi thuế chưa sử dụng',
      '- Thu nhập thuế thu nhập doanh nghiệp hoãn lại phát sinh từ việc hoàn nhập thuế thu nhập hoãn lại phải trả',
      ['- Tổng chi phí thuế thu nhập doanh nghiệp hoãn lại', ...deferredTax],
    ]),
    table(
      [
        heading('VIII. Thông tin bổ sung cho các khoản mục trình bày trong báo cáo lưu chuyển tiền tệ'),
        heading('1. Các giao dịch không bằng tiền ảnh hưởng đến báo cáo lưu chuyển tiền tệ và các khoản tiền do doanh nghiệp nắm giữ nhưng không được sử dụng'),
      ],
      NOW_BEFORE,
      pairs([
        '- Mua tài sản bằng cách nhận các khoản nợ liên quan trực tiếp hoặc thông qua nghiệp vụ cho thuê tài chính',
        '- Mua doanh nghiệp thông qua phát hành cổ phiếu',
        '- Chuyển nợ thành vốn chủ sở hữu',
        '- Các giao dịch phi tiền tệ khác',
      ]),
    ),
    text(
      '2. Các khoản tiền do doanh nghiệp nắm giữ nhưng không được sử dụng: Trình bày giá trị và lý do của các khoản tiền và tương đương tiền lớn do doanh nghiệp nắm giữ nhưng không được sử dụng do có sự hạn chế của pháp luật hoặc các ràng buộc khác mà doanh nghiệp phải thực hiện.',
      '3. Số tiền đi vay thực thu trong kỳ:',
      '- Tiền thu từ đi vay theo khế ước thông thường;',
      '- Tiền thu từ phát hành trái phiếu thường;',
      '- Tiền thu từ phát hành trái phiếu chuyển đổi;',
      '- Tiền thu từ phát hành cổ phiếu ưu đãi phân loại là nợ phải trả;',
      '- Tiền thu từ giao dịch mua bán lại trái phiếu Chính phủ và REPO chứng khoán;',
      '- Tiền thu từ đi vay dưới hình thức khác.',
      '4. Số tiền đã thực trả gốc vay trong kỳ:',
      '- Tiền trả nợ gốc vay theo khế ước thông thường;',
      '- Tiền trả nợ gốc trái phiếu thường;',
      '- Tiền trả nợ gốc trái phiếu chuyển đổi;',
      '- Tiền trả nợ gốc cổ phiếu ưu đãi phân loại là nợ phải trả;',
      '- Tiền chi trả cho giao dịch mua bán lại trái phiếu Chính phủ và REPO chứng khoán;',
      '- Tiền trả nợ vay dưới hình thức khác',
      heading('IX- Những thông tin khác'),
      '1- Những khoản nợ tiềm tàng, khoản cam kết và những thông tin tài chính khác:',
      '2 - Những sự kiện phát sinh sau ngày kết thúc kỳ kế toán năm:',
      '3 - Thông tin về các bên liên quan:',
      '4 - Trình bày tài sản, doanh thu, kết quả kinh doanh theo bộ phận (theo lĩnh vực kinh doanh hoặc khu vực địa lý) theo quy định của chuẩn mực kế toán số 28 "Báo cáo bộ phận":',
      '5 - Thông tin so sánh (những thay đổi về thông tin trong báo cáo tài chính của các niên độ kế toán trước):',
      '6 - Thông tin về hoạt động liên tục:',
      '7 - Những thông tin khác:',
    ),
  ];

  return {
    id: 'notes',
    formCode: { code: 'B09-DN', basis: ['(Ban hành theo Thông tư số 200/2014/TT-BTC', 'Ngày 22/12/2014 của Bộ Tài chính)'] },
    title: 'Bản thuyết minh báo cáo tài chính',
    subtitle: `Từ ngày ${from.split('-').reverse().join('/')} đến ngày ${to.split('-').reverse().join('/')}`,
    unit: 'Đơn vị tính: VND',
    portrait: true,
    tables: sections,
    ...signs,
    // B09 trong PDF ghi "Lập, Ngày ..." thay vì chỉ "Ngày ...".
    signDateText: 'Lập, Ngày ..... tháng ..... năm .........',
  };
}
