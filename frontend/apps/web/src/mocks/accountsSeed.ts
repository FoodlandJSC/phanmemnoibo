import {
  emptyAccountTracking,
  type Account,
  type AccountNature,
  type AccountObjectKind,
  type AutoPosting,
  type AutoPostingDocType,
  type ClosingAccount,
  type DefaultAccount,
} from '@foodland/shared';

/**
 * Hệ thống tài khoản mẫu theo TT200 (tên chuẩn, không phải dữ liệu thật của công ty). Mỗi dòng: "số|tên|tên tiếng Anh".
 * Tài khoản cha là tài khoản có số ngắn hơn một chữ số (hoặc hai) đứng trước nó trong danh sách.
 */
const CHART: string[] = [
  '111|Tiền mặt|Cash in hand', '1111|Tiền Việt Nam|Vietnam dong', '1112|Ngoại tệ|Foreign currency', '1113|Vàng tiền tệ|Monetary gold',
  '112|Tiền gửi Ngân hàng|Cash in bank', '1121|Tiền Việt Nam|Vietnam dong', '1122|Ngoại tệ|Foreign currency', '1123|Vàng tiền tệ|Monetary gold',
  '113|Tiền đang chuyển|Cash in transit',
  '121|Chứng khoán kinh doanh|Trading securities',
  '128|Đầu tư nắm giữ đến ngày đáo hạn|Held-to-maturity investments',
  '131|Phải thu của khách hàng|Trade receivables',
  '133|Thuế GTGT được khấu trừ|VAT deducted', '1331|Thuế GTGT được khấu trừ của hàng hóa, dịch vụ|VAT deducted of goods and services', '1332|Thuế GTGT được khấu trừ của TSCĐ|VAT deducted of fixed assets',
  '136|Phải thu nội bộ|Internal receivables',
  '138|Phải thu khác|Other receivables', '1381|Tài sản thiếu chờ xử lý|Shortage of assets awaiting resolution', '1385|Phải thu về cổ phần hóa|Receivables from equitization', '1388|Phải thu khác|Other receivables',
  '141|Tạm ứng|Advances',
  '151|Hàng mua đang đi đường|Goods in transit',
  '152|Nguyên liệu, vật liệu|Raw materials',
  '153|Công cụ, dụng cụ|Tools and supplies',
  '154|Chi phí sản xuất, kinh doanh dở dang|Work in progress',
  '155|Thành phẩm|Finished goods',
  '156|Hàng hóa|Merchandise', '1561|Giá mua hàng hóa|Purchase cost of goods', '1562|Chi phí thu mua hàng hóa|Procurement cost of goods', '1567|Hàng hóa bất động sản|Real estate goods',
  '157|Hàng gửi đi bán|Goods on consignment',
  '161|Chi sự nghiệp|Administrative expenses',
  '211|Tài sản cố định hữu hình|Tangible fixed assets', '2111|Nhà cửa, vật kiến trúc|Buildings and structures', '2112|Máy móc, thiết bị|Machinery and equipment', '2113|Phương tiện vận tải, truyền dẫn|Means of transport',
  '2114|Thiết bị, dụng cụ quản lý|Management equipment', '2115|Cây lâu năm, súc vật làm việc và cho sản phẩm|Perennial trees and working animals', '2118|TSCĐ khác|Other tangible assets',
  '212|Tài sản cố định thuê tài chính|Finance lease assets', '2121|TSCĐ hữu hình thuê tài chính|Leased tangible assets', '2122|TSCĐ vô hình thuê tài chính|Leased intangible assets',
  '213|Tài sản cố định vô hình|Intangible fixed assets', '2131|Quyền sử dụng đất|Land use rights', '2132|Quyền phát hành|Distribution rights', '2133|Bản quyền, bằng sáng chế|Copyrights and patents',
  '2134|Nhãn hiệu, tên thương mại|Trademarks and trade names', '2135|Chương trình phần mềm|Software', '2136|Giấy phép và giấy phép nhượng quyền|Licences and franchises', '2138|TSCĐ vô hình khác|Other intangible assets',
  '214|Hao mòn tài sản cố định|Accumulated depreciation', '2141|Hao mòn TSCĐ hữu hình|Depreciation of tangible assets', '2142|Hao mòn TSCĐ thuê tài chính|Depreciation of leased assets',
  '2143|Hao mòn TSCĐ vô hình|Amortisation of intangible assets', '2147|Hao mòn bất động sản đầu tư|Depreciation of investment property',
  '217|Bất động sản đầu tư|Investment property',
  '241|Xây dựng cơ bản dở dang|Construction in progress', '2412|Xây dựng cơ bản|Capital construction',
  '242|Chi phí trả trước|Prepaid expenses',
  '244|Cầm cố, thế chấp, ký quỹ, ký cược|Mortgages, collaterals and deposits',
  '331|Phải trả cho người bán|Trade payables',
  '333|Thuế và các khoản phải nộp Nhà nước|Taxes and payables to the State',
  '3331|Thuế giá trị gia tăng phải nộp|VAT payable', '33311|Thuế GTGT đầu ra|Output VAT', '33312|Thuế GTGT hàng nhập khẩu|VAT on imports',
  '3332|Thuế tiêu thụ đặc biệt|Special consumption tax', '3333|Thuế xuất, nhập khẩu|Import and export tax', '3334|Thuế thu nhập doanh nghiệp|Corporate income tax',
  '3335|Thuế thu nhập cá nhân|Personal income tax', '3336|Thuế tài nguyên|Natural resource tax', '3337|Thuế nhà đất, tiền thuê đất|Land and housing tax, land rental',
  '3338|Thuế bảo vệ môi trường và các loại thuế khác|Environmental protection tax and other taxes', '33381|Thuế bảo vệ môi trường|Environmental protection tax', '33382|Các loại thuế khác|Other taxes',
  '3339|Phí, lệ phí và các khoản phải nộp khác|Fees, charges and other payables',
  '334|Phải trả người lao động|Payables to employees', '3341|Phải trả công nhân viên|Payables to staff', '3348|Phải trả người lao động khác|Payables to other employees',
  '335|Chi phí phải trả|Accrued expenses',
  '338|Phải trả, phải nộp khác|Other payables', '3381|Tài sản thừa chờ giải quyết|Surplus of assets awaiting resolution', '3382|Kinh phí công đoàn|Trade union fees', '3383|Bảo hiểm xã hội|Social insurance',
  '3384|Bảo hiểm y tế|Health insurance', '3385|Phải trả về cổ phần hóa|Payables on equitization', '3386|Bảo hiểm thất nghiệp|Unemployment insurance', '3387|Doanh thu chưa thực hiện|Unearned revenue', '3388|Phải trả, phải nộp khác|Other payables',
  '341|Vay và nợ thuê tài chính|Loans and finance lease liabilities', '3411|Các khoản đi vay|Loans', '3412|Nợ thuê tài chính|Finance lease liabilities',
  '344|Nhận ký quỹ, ký cược|Received deposits',
  '411|Vốn đầu tư của chủ sở hữu|Owner’s equity', '4111|Vốn góp của chủ sở hữu|Contributed capital',
  '413|Chênh lệch tỷ giá hối đoái|Exchange rate differences', '4131|Chênh lệch tỷ giá hối đoái đánh giá lại cuối năm tài chính|Revaluation at year end', '4132|Chênh lệch tỷ giá hối đoái trong giai đoạn trước hoạt động|Pre-operating period',
  '421|Lợi nhuận sau thuế chưa phân phối|Undistributed earnings', '4211|Lợi nhuận sau thuế chưa phân phối năm trước|Previous year', '4212|Lợi nhuận sau thuế chưa phân phối năm nay|Current year',
  '511|Doanh thu bán hàng và cung cấp dịch vụ|Revenue', '5111|Doanh thu bán hàng hóa|Sales of merchandise', '5112|Doanh thu bán các thành phẩm|Sales of finished goods', '5113|Doanh thu cung cấp dịch vụ|Sales of services',
  '5114|Doanh thu trợ cấp, trợ giá|Subsidy revenue', '5117|Doanh thu kinh doanh bất động sản đầu tư|Investment property revenue', '5118|Doanh thu khác|Other revenue',
  '515|Doanh thu hoạt động tài chính|Financial income',
  '521|Các khoản giảm trừ doanh thu|Revenue deductions', '5211|Chiết khấu thương mại|Trade discounts', '5212|Hàng bán bị trả lại|Sales returns', '5213|Giảm giá hàng bán|Sales allowances',
  '621|Chi phí nguyên liệu, vật liệu trực tiếp|Direct material costs', '622|Chi phí nhân công trực tiếp|Direct labour costs', '623|Chi phí sử dụng máy thi công|Machine usage costs', '627|Chi phí sản xuất chung|Manufacturing overheads',
  '631|Giá thành sản xuất|Production cost', '632|Giá vốn hàng bán|Cost of goods sold', '635|Chi phí tài chính|Financial expenses',
  '641|Chi phí bán hàng|Selling expenses', '6411|Chi phí nhân viên|Staff costs', '6412|Chi phí vật liệu, bao bì|Materials and packaging', '6413|Chi phí dụng cụ, đồ dùng|Tools and supplies', '6414|Chi phí khấu hao TSCĐ|Depreciation',
  '6415|Chi phí bảo hành|Warranty costs', '6417|Chi phí dịch vụ mua ngoài|Outsourced services', '6418|Chi phí bằng tiền khác|Other cash expenses',
  '642|Chi phí quản lý doanh nghiệp|General and administrative expenses', '6421|Chi phí nhân viên quản lý|Management staff costs', '6422|Chi phí vật liệu quản lý|Management materials', '6423|Chi phí đồ dùng văn phòng|Office supplies',
  '6424|Chi phí khấu hao TSCĐ|Depreciation', '6425|Thuế, phí và lệ phí|Taxes, fees and charges', '6426|Chi phí dự phòng|Provision expenses', '6427|Chi phí dịch vụ mua ngoài|Outsourced services', '6428|Chi phí bằng tiền khác|Other cash expenses',
  '711|Thu nhập khác|Other income', '811|Chi phí khác|Other expenses',
  '821|Chi phí thuế thu nhập doanh nghiệp|Corporate income tax expense', '8211|Chi phí thuế TNDN hiện hành|Current income tax', '8212|Chi phí thuế TNDN hoãn lại|Deferred income tax',
  '911|Xác định kết quả kinh doanh|Income summary',
];

/** Tính chất theo thông lệ: loại 1, 2 dư Nợ (trừ 214 dư Có); 131, 331, 421 lưỡng tính; 3, 4 dư Có; 5 đến 9 không có số dư. */
function natureOf(code: string): AccountNature {
  if (['131', '331', '413', '421'].some((p) => code.startsWith(p))) return 'both';
  if (code.startsWith('214') || /^[34]/.test(code)) return 'credit';
  if (/^[12]/.test(code)) return 'debit';
  return 'none';
}

export function accountsSeed(): Account[] {
  const accounts: Account[] = [];
  for (const line of CHART) {
    const [code, name, nameEn] = line.split('|') as [string, string, string];
    // Cha là tài khoản gần nhất đứng trước có số là tiền tố của số này.
    const parent = [...accounts].reverse().find((a) => code.startsWith(a.code) && a.code.length < code.length);
    const objectKind: AccountObjectKind | null = code === '131' ? 'customer' : code === '331' ? 'vendor' : code === '141' || code === '334' ? 'employee' : null;
    accounts.push({
      id: `ac-${code}`,
      code,
      name,
      parentId: parent?.id ?? null,
      isActive: true,
      description: '',
      nameEn,
      nameZh: '',
      nameKo: '',
      nature: natureOf(code),
      foreignCurrency: ['1112', '1122', '131', '331'].includes(code),
      trackObject: objectKind !== null,
      objectKind: objectKind ?? 'customer',
      trackBankAccount: code.startsWith('112'),
      tracking: emptyAccountTracking(),
    });
  }
  return accounts;
}

type Closing = [order: number, from: string, to: string, side: ClosingAccount['side'], description: string, type: ClosingAccount['type']];

/** Tài khoản kết chuyển theo thông lệ TT200 (như danh sách mặc định của MISA). */
const CLOSINGS: Closing[] = [
  [1, '4131', '515', 'credit', 'Kết chuyển lãi chênh lệch tỷ giá hối đoái', 'businessResult'],
  [5, '4131', '635', 'debit', 'Kết chuyển lỗ chênh lệch tỷ giá hối đoái', 'businessResult'],
  [10, '5211', '5111', 'debit', 'Kết chuyển chiết khấu thương mại', 'businessResult'],
  [15, '5212', '5111', 'debit', 'Kết chuyển hàng bán bị trả lại', 'businessResult'],
  [20, '5213', '5111', 'debit', 'Kết chuyển giảm giá hàng bán', 'businessResult'],
  [25, '511', '911', 'both', 'Kết chuyển doanh thu bán hàng và cung cấp dịch vụ', 'businessResult'],
  [35, '515', '911', 'both', 'Kết chuyển doanh thu hoạt động tài chính', 'businessResult'],
  [40, '632', '911', 'both', 'Kết chuyển giá vốn hàng bán', 'businessResult'],
  [45, '635', '911', 'both', 'Kết chuyển chi phí hoạt động tài chính', 'businessResult'],
  [50, '641', '911', 'both', 'Kết chuyển chi phí bán hàng', 'businessResult'],
  [55, '642', '911', 'both', 'Kết chuyển chi phí quản lý doanh nghiệp', 'businessResult'],
  [60, '711', '911', 'both', 'Kết chuyển thu nhập khác phát sinh trong kỳ', 'businessResult'],
  [65, '811', '911', 'both', 'Kết chuyển chi phí khác phát sinh trong kỳ', 'businessResult'],
  [70, '8211', '911', 'both', 'Kết chuyển chi phí thuế TNDN', 'businessResult'],
  [75, '8212', '911', 'both', 'Kết chuyển chi phí thuế TNDN hoãn lại', 'businessResult'],
  [80, '911', '4212', 'both', 'Kết chuyển kết quả hoạt động kinh doanh trong kỳ', 'businessResult'],
  [1, '621', '154', '', 'Kết chuyển chi phí nguyên vật liệu trực tiếp', 'production'],
  [5, '622', '154', '', 'Kết chuyển chi phí nhân công trực tiếp', 'production'],
  [10, '623', '154', '', 'Kết chuyển chi phí sử dụng máy thi công', 'production'],
  [15, '627', '154', '', 'Kết chuyển chi phí sản xuất chung', 'production'],
];

export const closingsSeed = (): ClosingAccount[] =>
  CLOSINGS.map(([order, fromAccount, toAccount, side, description, type], i) => ({
    id: `cl-${i + 1}`,
    code: `${fromAccount}-${toAccount}`,
    type,
    fromAccount,
    toAccount,
    order,
    side,
    description,
    isActive: true,
  }));

type Auto = [docType: AutoPostingDocType, name: string, debit: string, credit: string];

const bank = (names: [string, string][], docType: 'bankPayment' | 'cashPayment', credit: string, suffix: string): Auto[] =>
  names.map(([name, debit]) => [docType, `${name}${suffix}`, debit, credit]);

const PAYMENTS: [string, string][] = [
  ['Chi cho hoạt động đầu tư XDCB', '2412'],
  ['Chi cho hoạt động sự nghiệp, dự án thuộc nguồn kinh phí sự nghiệp, kinh phí dự án', '161'],
  ['Chi cho nhượng bán TSCĐ', '811'],
  ['Chi cho thanh lý TSCĐ', '811'],
  ['Chi đầu tư chứng khoán ngắn hạn', '1211'],
  ['Chi đem đi cầm cố, ký quỹ, ký cược', '244'],
  ['Chi nộp thuế nhập khẩu vào ngân sách nhà nước', '3333'],
  ['Chi nộp thuế xuất khẩu vào ngân sách nhà nước', '3333'],
  ['Chi nộp thuế GTGT hàng nhập khẩu vào ngân sách nhà nước', '33312'],
  ['Chi nộp thuế GTGT vào ngân sách nhà nước', '33311'],
  ['Chi nộp thuế nhà đất, tiền thuê đất vào ngân sách nhà nước', '3337'],
  ['Chi nộp thuế tài nguyên vào ngân sách nhà nước', '3336'],
  ['Chi nộp thuế thu nhập cá nhân vào ngân sách nhà nước thay cho người có thu nhập cao', '3335'],
  ['Chi nộp thuế thu nhập doanh nghiệp vào ngân sách nhà nước', '3334'],
  ['Chi nộp thuế TTĐB vào ngân sách nhà nước', '3332'],
  ['Chi phí điện cho bán hàng', '6417'],
  ['Chi phí điện cho quản lý doanh nghiệp', '6427'],
  ['Chi phí điện thoại cho bán hàng', '6417'],
  ['Chi phí điện thoại cho quản lý doanh nghiệp', '6427'],
  ['Chi phí nước cho bán hàng', '6417'],
  ['Chi phí nước cho quản lý doanh nghiệp', '6427'],
  ['Chi phí thuê nhà', '6427'],
  ['Chi tạm ứng cho nhân viên', '141'],
  ['Chi tạm ứng lương cho nhân viên', '3341'],
  ['Chi thanh toán lương cho nhân viên', '3341'],
  ['Chi trả tiền nhà cung cấp', '331'],
  ['Chi trả tiền vay', '3411'],
];

const RECEIPTS: [string, string][] = [
  ['Nhận ký quỹ, ký cược', '344'],
  ['Thu hồi khoản cầm cố, ký quỹ, ký cược', '244'],
  ['Thu lãi đầu tư dài hạn', '515'],
  ['Thu lãi đầu tư ngắn hạn', '515'],
  ['Thu lãi tiền gửi ngân hàng', '515'],
  ['Thu tiền khách hàng', '131'],
  ['Thu tiền ứng trước của khách hàng', '131'],
  ['Thu tiền về nhượng bán TSCĐ', '711'],
  ['Thu tiền về thanh lý TSCĐ', '711'],
  ['Vay', '3411'],
];

function autoSeed(): Auto[] {
  const rows: Auto[] = [
    ...bank(PAYMENTS, 'bankPayment', '1121', ' bằng tiền gửi ngân hàng'),
    ...bank(PAYMENTS, 'cashPayment', '1111', ''),
    ...RECEIPTS.map(([name, credit]): Auto => ['bankReceipt', `${name} bằng tiền gửi ngân hàng`, '1121', credit]),
    ...RECEIPTS.map(([name, credit]): Auto => ['cashReceipt', `${name}`, '1111', credit]),
    ['cashReceipt', 'Thu tiền tạm ứng của nhân viên không sử dụng hết nhập lại quỹ', '1111', '141'],
    ['cashPayment', 'Chi tiền mua văn phòng phẩm', '6423', '1111'],
    ['cashPayment', 'Chi tiền lệ phí giao thông', '6425', '1111'],
    ['other', 'Bù trừ công nợ phải thu và công nợ phải trả', '331', '131'],
    ['other', 'Hạch toán thuế TNDN phải nộp', '8211', '3334'],
    ['other', 'Vay ngân hàng chuyển trả cho nhà cung cấp', '331', '3411'],
  ];
  return rows;
}

export const autoPostingsSeed = (): AutoPosting[] =>
  autoSeed().map(([docType, name, debitAccount, creditAccount], i) => ({ id: `ap-${i + 1}`, docType, name, debitAccount, creditAccount }));

const PURCHASE_KINDS = ['Mua hàng trong nước nhập kho', 'Mua hàng trong nước không qua kho', 'Mua hàng nhập khẩu nhập kho', 'Mua hàng nhập khẩu không qua kho'];
const PAY_METHODS = ['Chưa thanh toán', 'Tiền mặt', 'Ủy nhiệm chi', 'Séc chuyển khoản', 'Séc tiền mặt'];

/**
 * Tài khoản ngầm định: chỉ có tên các loại chứng từ thấy trên ảnh MISA (27 trong 132 dòng) và chi tiết của "Tính khấu hao TSCĐ".
 * Người dùng tự thêm phần còn lại khi chuyển dữ liệu từ phần mềm cũ `[XÁC NHẬN]` 07/12/2026.
 */
export function defaultAccountsSeed(): DefaultAccount[] {
  const names = [
    'Tính khấu hao TSCĐ',
    ...PURCHASE_KINDS.flatMap((kind) => PAY_METHODS.map((method) => `${kind} - ${method}`)),
    ...['Chưa thanh toán', 'Tiền mặt', 'Ủy nhiệm chi', 'Séc chuyển khoản'].map((method) => `Mua dịch vụ - ${method}`),
  ];
  return names.map((name, i) => ({
    id: `da-${i + 1}`,
    name,
    details:
      i === 0
        ? [
            { id: 'da-1-d1', column: 'TK Nợ', filterAccounts: ['623', '627', '641', '642', '466', '3533', '631', '632', '811', '241', '3562', '154', '138', '136'], defaultAccount: '' },
            { id: 'da-1-d2', column: 'TK Có', filterAccounts: ['214'], defaultAccount: '' },
          ]
        : [
            { id: `da-${i + 1}-d1`, column: 'TK Nợ', filterAccounts: [], defaultAccount: '' },
            { id: `da-${i + 1}-d2`, column: 'TK Có', filterAccounts: [], defaultAccount: '' },
          ],
  }));
}
