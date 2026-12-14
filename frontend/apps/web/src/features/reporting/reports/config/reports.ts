import { AGING_RANGES, type FinancialReportId, type FunctionKey, type ReportId, type ReportParams } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange, type PeriodKey } from '@/shared/lib/period';

export type PickKind = 'item' | 'customer' | 'supplier' | 'voucher' | 'order' | 'warehouse' | 'category' | 'productionIssue' | 'productionOrder' | 'department' | 'tool' | 'account' | 'ledgerAccount' | 'statCode' | 'journalType' | 'sourceType' | 'expenseAccount' | 'expenseItem' | 'project' | 'workOrder' | 'contract' | 'costObject' | 'employee' | 'debtObject' | 'debtAccount' | 'workProject' | 'workContract' | 'assetAccount' | 'inventoryAccount' | 'costPeriod';

type CheckField = 'showRatio' | 'onlyActive' | 'hideZero' | 'merge' | 'mergeTax' | 'unpaidOnly' | 'mergeItems' | 'doneToPeriodEnd' | 'skipCompleted' | 'skipUsedUp' | 'sortByCreated' | 'bothSides' | 'showInvoice' | 'showCarried' | 'parentCounter' | 'unitKnownOnly' | 'onlyDiff';

export interface ReportDef {
  id: ReportId;
  title: string;
  /** Tiêu đề trên kết quả, khi khác tên trong danh sách. */
  heading?: string;
  /** Tài khoản ghi ở dòng phụ đề. */
  account?: string;
  /** 'range': kỳ từ ngày đến ngày. 'asOf': chốt tại một ngày. 'year': cả năm. 'quarter': một quý. 'steps': các tháng, quý, năm.
   * 'budget': một tháng, một quý hoặc cả năm. */
  period: 'range' | 'asOf' | 'year' | 'quarter' | 'steps' | 'budget' | 'monthQuarter';
  /** Kỳ chọn sẵn của 'range'; mặc định "Đầu tháng đến hiện tại". */
  defaultPeriod?: PeriodKey;
  /** Ô "Đơn vị" bắt buộc chọn một, chọn sẵn đơn vị cấp công ty. */
  unitSelect?: boolean;
  /** Ô chỉ có một lựa chọn, như "Đơn vị tính", "Phân tích theo". */
  fixed?: { label: string; value: string }[];
  /** Ô "Bậc KMCP" (giá trị là nhãn). */
  expenseLevel?: string;
  /** Ô "So sánh với n năm trước". */
  compareYears?: boolean;
  /** Ô đánh dấu của MISA chưa có ảnh kết quả nên khóa lại. */
  lockedChecks?: { label: string; checked: boolean }[];
  /** Ô "Bậc tài khoản". */
  accountLevel?: boolean;
  /** Ô "Lấy lũy kế PS từ" (chỉ có một lựa chọn). */
  cumulativeFrom?: boolean;
  /** Lưới chọn báo cáo lập kèm; báo cáo đang mở luôn được chọn. */
  statements?: { id: FinancialReportId; code: string; name: string }[];
  /** Ô "Giám đốc" và "Ngày lập". */
  director?: boolean;
  /** Ô chọn loại CCDC. */
  toolType?: boolean;
  /** Ô chọn một đơn vị sử dụng. */
  departmentSelect?: boolean;
  /** Nhãn của ô trên, mặc định "Đơn vị sử dụng". */
  departmentLabel?: string;
  /** Ô "Tài khoản" chi phí, mặc định "<<Tất cả>>". */
  expenseAccountSelect?: boolean;
  /** Ô "Tài khoản" của sổ công nợ: tài khoản theo dõi nhân viên, khách hàng - nhà cung cấp, hoặc mọi tài khoản theo dõi đối tượng. */
  accountSelect?: { of: 'employee' | 'debt' | 'all' | 'tool' | 'tax'; /** Có dòng "<<Tất cả>>". */ all?: boolean };
  /** Lưới tài khoản công nợ chỉ liệt kê tài khoản theo dõi các loại đối tượng này. */
  accountKinds?: ('customer' | 'vendor' | 'employee')[];
  /** Nhãn ô "Thống kê theo", mặc định "Thống kê theo". */
  statByLabel?: string;
  /** Ô "Loại đối tượng" (lưu ở `statBy`) và lọc lưới đối tượng theo loại. */
  objectKindSelect?: boolean;
  /** Lưới đối tượng chỉ liệt kê các loại này (khi không có ô "Loại đối tượng"). */
  objectKinds?: ('customer' | 'vendor' | 'employee')[];
  /** Ô "Loại tiền" chỉ có ngoại tệ. */
  foreignCurrency?: boolean;
  /** Nhãn ô nhóm đối tượng, mặc định "Nhóm KH" hoặc "Nhóm NCC". */
  partnerGroupLabel?: string;
  /** Phần hộp tham số đổi theo "Thống kê theo". */
  byStat?: (statBy: string) => Partial<Pick<ReportDef, 'title' | 'grids' | 'departmentSelect' | 'checks'>>;
  /** Danh sách bắt buộc tích ít nhất một dòng, và tên dùng trong câu nhắc của MISA. */
  required?: Partial<Record<PickKind, string>>;
  /** Ô "Loại tiền". */
  currencySelect?: boolean;
  /** Ô "Tài khoản" tiền gửi. */
  bankLedgerAccount?: boolean;
  /** Ô "TK Ngân hàng". */
  bankAccountSelect?: boolean;
  /** Sổ nhật ký thu, chi: ô "Tài khoản" tiền, "Loại tiền", "TK Ngân hàng". */
  cashJournal?: boolean;
  /** Bảng tổng hợp chứng từ gốc: ô chọn tài khoản chính bên Nợ hoặc bên Có. */
  sideAccount?: 'Nợ' | 'Có';
  /** Chỉ hiện khi người dùng xem được tất cả các chức năng này. */
  needs?: FunctionKey[];
  /** Giá trị mặc định riêng của báo cáo. */
  defaults?: Partial<ReportParams>;
  statBy?: { value: string; label: string }[];
  /** Lựa chọn một trong vài kiểu, lưu ở `statBy`. */
  radio?: { label: string; options: { value: string; label: string }[] };
  /** Ô chọn một kho. */
  warehouseSelect?: boolean;
  checks?: { field: CheckField; label: string; /** Chỉ bật khi `statBy` bằng giá trị này. */ when?: string }[];
  /** Cho chỉnh mốc chia tuổi nợ ("Tùy chọn khoảng nợ"). */
  ranges?: boolean;
  /** Ô chọn một ngày ghi trên báo cáo (nhãn). */
  noticeDate?: string;
  /** 'payable': báo cáo mua hàng (nhà cung cấp, nhân viên mua, phiếu chi). */
  side?: 'payable';
  /** Ô "Nhóm KH" hoặc "Nhóm NCC". */
  partnerGroup?: boolean;
  itemGroup?: boolean;
  employee?: boolean;
  /** Các lưới tích chọn trong hộp tham số; không tích dòng nào là lấy tất cả. */
  grids: PickKind[];
  /** Lưới đơn đặt hàng chỉ liệt kê đơn đặt trong kỳ. */
  ordersInPeriod?: boolean;
}

const MERGE_LINES = { field: 'merge' as const, label: 'Cộng gộp các bút toán giống nhau' };

/** Xếp theo thứ tự đọc của MISA: hết cột trái rồi cột phải ở từng hàng. */
const RECEIVABLE: Omit<ReportDef, 'grids'>[] = [
  {
    id: 'summary',
    title: 'Tổng hợp công nợ phải thu khách hàng',
    period: 'range',
    statBy: [
      { value: '', label: '<<Không chọn>>' },
      { value: 'employee', label: 'Nhân viên' },
      { value: 'employeeCustomer', label: 'Nhân viên và khách hàng' },
      { value: 'reductions', label: 'Chi tiết theo các khoản giảm trừ' },
    ],
    checks: [
      { field: 'onlyActive', label: 'Chỉ lấy khách hàng có số dư hoặc phát sinh trong kỳ' },
      { field: 'hideZero', label: 'Không hiển thị khách hàng hết số dư cuối kỳ' },
    ],
  },
  { id: 'detail', title: 'Chi tiết công nợ phải thu khách hàng', period: 'range', checks: [MERGE_LINES] },
  {
    id: 'invoice',
    title: 'Chi tiết công nợ phải thu theo hóa đơn',
    period: 'range',
    statBy: [
      { value: '', label: 'Chỉ lấy hóa đơn trong kỳ' },
      { value: 'periodAndOpen', label: 'Lấy hóa đơn trong kỳ và hóa đơn còn phải thu đầu kỳ' },
    ],
  },
  {
    id: 'items',
    title: 'Chi tiết công nợ phải thu theo mặt hàng',
    period: 'range',
    checks: [{ field: 'merge', label: 'Cộng gộp tiền chiết khấu, tiền thuế của các mặt hàng khác nhau' }],
  },
  { id: 'overdue', title: 'Phân tích công nợ phải thu quá hạn', period: 'asOf' },
  { id: 'beforeDue', title: 'Phân tích công nợ phải thu trước hạn', period: 'asOf' },
  { id: 'aging', title: 'Phân tích công nợ phải thu theo tuổi nợ', period: 'asOf', ranges: true },
  { id: 'agingDetail', title: 'Chi tiết công nợ phải thu theo tuổi nợ', period: 'asOf', ranges: true },
  {
    id: 'confirmation',
    title: 'Biên bản đối chiếu và xác nhận công nợ',
    period: 'range',
    checks: [{ field: 'hideZero', label: 'Không hiển thị khách hàng có số dư cuối kỳ bằng 0' }],
  },
  { id: 'notice', title: 'Thông báo công nợ', period: 'range', noticeDate: 'Ngày thông báo' },
  { id: 'payments', title: 'Tổng hợp thanh toán công nợ khách hàng', period: 'range' },
  { id: 'groupSummary', title: 'Tổng hợp công nợ phải thu theo nhóm khách hàng', period: 'range' },
  { id: 'paymentDates', title: 'Báo cáo ngày thanh toán theo khách hàng', period: 'range' },
];

const RECEIVABLE_REPORTS: ReportDef[] = RECEIVABLE.map((def) => ({ ...def, account: '131', partnerGroup: true, grids: ['customer'] }));

const SALES_FILTERS = { period: 'range' as const, itemGroup: true, partnerGroup: true, employee: true, grids: ['item', 'customer'] as PickKind[] };

const SALES_REPORTS: ReportDef[] = [
  { id: 'salesSummary', title: 'Tổng hợp bán hàng theo mặt hàng', heading: 'Bảng chi tiết chênh lệch giá bán và giá nhập', period: 'range', itemGroup: true, grids: ['item', 'customer'] },
  { id: 'salesDetail', title: 'Sổ chi tiết bán hàng', ...SALES_FILTERS },
  { id: 'salesJournal', title: 'Sổ nhật ký bán hàng', period: 'range', grids: [], checks: [{ field: 'unpaidOnly', label: 'Chỉ hiển thị hóa đơn bán hàng chưa thu tiền' }] },
  { id: 'salesLedger', title: 'S35-DN: Sổ chi tiết bán hàng', period: 'range', itemGroup: true, grids: ['item'] },
  { id: 'salesSpec', title: 'Sổ chi tiết bán hàng theo mã quy cách', ...SALES_FILTERS },
  {
    id: 'stockOut',
    title: 'Tổng hợp xuất kho bán hàng',
    period: 'range',
    noticeDate: 'Ngày in báo cáo',
    grids: ['voucher'],
    checks: [{ field: 'mergeItems', label: 'Cộng gộp mặt hàng giống nhau, cùng ĐVT, đơn giá khác nhau trên chứng từ' }],
  },
];

const ORDER_REPORTS: ReportDef[] = [
  { id: 'orderProgress', title: 'Tình hình thực hiện đơn đặt hàng', ...SALES_FILTERS, checks: [{ field: 'doneToPeriodEnd', label: 'Lấy tình hình đã thực hiện đến cuối kỳ báo cáo' }] },
  { id: 'orderProfit', title: 'Báo cáo tổng hợp lãi lỗ theo đơn hàng', period: 'range', grids: ['order'] },
  {
    id: 'orderStock',
    title: 'Thống kê số lượng tồn kho và số lượng đặt hàng chưa giao',
    period: 'asOf',
    itemGroup: true,
    grids: ['item'],
    checks: [{ field: 'skipCompleted', label: 'Không lấy các đơn hàng có trạng thái Đã hoàn thành' }],
  },
  { id: 'orderProgressDetail', title: 'Báo cáo chi tiết tình hình thực hiện đơn đặt hàng', period: 'range', employee: true, grids: ['order'], ordersInPeriod: true },
  { id: 'orderProfitDetail', title: 'Báo cáo chi tiết lãi lỗ theo đơn hàng', period: 'range', grids: ['order'] },
];

const PAYABLE = { side: 'payable' as const, account: '331', partnerGroup: true, grids: ['supplier'] as PickKind[] };

const PAYABLE_REPORTS: ReportDef[] = [
  {
    ...PAYABLE,
    id: 'payableSummary',
    title: 'Tổng hợp công nợ phải trả nhà cung cấp',
    heading: 'Tổng hợp công nợ phải trả',
    period: 'range',
    checks: [
      { field: 'onlyActive', label: 'Chỉ lấy nhà cung cấp có số dư hoặc phát sinh trong kỳ' },
      { field: 'hideZero', label: 'Không hiển thị nhà cung cấp hết số dư cuối kỳ' },
    ],
  },
  {
    ...PAYABLE,
    id: 'payableDetail',
    title: 'Chi tiết công nợ phải trả nhà cung cấp',
    heading: 'Chi tiết công nợ phải trả',
    period: 'range',
    checks: [MERGE_LINES, { field: 'mergeTax', label: 'Cộng gộp các bút toán thuế giống nhau' }],
  },
  {
    ...PAYABLE,
    id: 'payableInvoice',
    title: 'Chi tiết công nợ phải trả theo hóa đơn',
    period: 'range',
    employee: true,
    statBy: [
      { value: '', label: 'Chỉ lấy hóa đơn trong kỳ' },
      { value: 'periodAndOpen', label: 'Lấy hóa đơn trong kỳ và hóa đơn còn phải trả đầu kỳ' },
    ],
  },
  { ...PAYABLE, id: 'payableAging', title: 'Phân tích công nợ phải trả theo tuổi nợ', period: 'asOf', ranges: true },
  {
    ...PAYABLE,
    id: 'payableItems',
    title: 'Chi tiết công nợ phải trả theo mặt hàng',
    period: 'range',
    checks: [{ field: 'merge', label: 'Cộng gộp tiền thuế của các mặt hàng khác nhau' }],
  },
  { ...PAYABLE, id: 'payableAgingDetail', title: 'Chi tiết công nợ phải trả theo tuổi nợ', period: 'asOf', ranges: true },
  {
    ...PAYABLE,
    id: 'payableConfirmation',
    title: 'Biên bản đối chiếu và xác nhận công nợ phải trả',
    period: 'range',
    checks: [{ field: 'hideZero', label: 'Không hiển thị nhà cung cấp có số dư cuối kỳ bằng 0' }],
  },
];

const PURCHASE_FILTERS = {
  side: 'payable' as const,
  period: 'range' as const,
  itemGroup: true,
  partnerGroup: true,
  employee: true,
  grids: ['item', 'supplier'] as PickKind[],
};

const PURCHASE_REPORTS: ReportDef[] = [
  { id: 'purchaseSummary', side: 'payable', title: 'Tổng hợp mua hàng', heading: 'Tổng hợp mua hàng theo mặt hàng', period: 'range', itemGroup: true, grids: ['item'] },
  { id: 'purchaseDetail', title: 'Sổ chi tiết mua hàng', ...PURCHASE_FILTERS },
  { id: 'purchaseSpec', title: 'Sổ chi tiết mua hàng theo mã quy cách', ...PURCHASE_FILTERS },
  {
    id: 'purchaseJournal',
    side: 'payable',
    title: 'Sổ nhật ký mua hàng',
    period: 'range',
    grids: [],
    checks: [{ field: 'unpaidOnly', label: 'Chỉ hiển thị hóa đơn mua hàng chưa thanh toán ngay' }],
  },
  { id: 'purchaseOrderProgress', title: 'Tình hình thực hiện đơn mua hàng', ...PURCHASE_FILTERS },
];

/** Xếp theo thứ tự đọc của MISA (trái, phải từng hàng). */
const WAREHOUSE_REPORTS: ReportDef[] = [
  { id: 'stockSummary', title: 'Tổng hợp tồn kho', period: 'range', itemGroup: true, grids: ['warehouse'] },
  { id: 'stockByGroup', title: 'Tổng hợp tồn kho theo nhóm VTHH', period: 'range', grids: ['category', 'warehouse'] },
  { id: 'stockMatrix', title: 'Tổng hợp tồn trên nhiều kho (Dạng bảng chéo)', period: 'asOf', itemGroup: true, grids: ['warehouse', 'item'] },
  { id: 'stockS10', title: 'S10-DN: Sổ chi tiết vật liệu, công cụ (sản phẩm, hàng hóa)', period: 'range', itemGroup: true, warehouseSelect: true, grids: ['item'] },
  {
    id: 'stockDetail',
    title: 'Sổ chi tiết vật tư hàng hóa',
    period: 'range',
    itemGroup: true,
    warehouseSelect: true,
    grids: ['item'],
    radio: {
      label: 'Hiển thị',
      options: [
        { value: '', label: 'Có nhập xuất tồn' },
        { value: 'moves', label: 'Phát sinh nhập xuất' },
      ],
    },
  },
  { id: 'stockLotLedger', title: 'Sổ chi tiết vật tư, hàng hóa theo chứng từ nhập', period: 'range', itemGroup: true, grids: ['item', 'warehouse'] },
  { id: 'productionProgress', title: 'Báo cáo tiến độ sản xuất', period: 'range', grids: ['productionOrder'] },
  { id: 'productionIssue', title: 'Tổng hợp xuất kho theo lệnh sản xuất', period: 'range', grids: ['productionIssue'] },
  { id: 'stockByReceipt', title: 'Báo cáo hàng tồn kho theo chứng từ nhập', period: 'range', itemGroup: true, grids: ['item', 'warehouse'] },
  { id: 'stockTransferLog', title: 'Sổ chuyển kho nội bộ', period: 'range', grids: [] },
  {
    id: 'stockBranch',
    title: 'Báo cáo đối chiếu xuất nhập hàng giữa các chi nhánh',
    period: 'range',
    grids: [],
    radio: {
      label: 'Nội dung đối chiếu',
      options: [
        { value: '', label: 'Xuất hàng cho chi nhánh khác' },
        { value: 'in', label: 'Nhập hàng từ chi nhánh khác' },
      ],
    },
    checks: [{ field: 'doneToPeriodEnd', label: 'Lấy cả phiếu xuất chưa lập phiếu nhập trước kỳ báo cáo', when: 'in' }],
  },
  { id: 'stockUninvoiced', title: 'Danh sách phiếu xuất kho chưa lập hóa đơn bán hàng', period: 'range', partnerGroup: true, grids: ['customer'] },
  { id: 'stockCard', title: 'Thẻ kho (Số lô, hạn sử dụng)', period: 'range', itemGroup: true, warehouseSelect: true, grids: ['item'] },
];

/** Xếp theo thứ tự đọc của MISA (trái, phải từng hàng). */
const TOOL_REPORTS: ReportDef[] = [
  {
    id: 'toolAllocation',
    title: 'Bảng tính phân bổ công cụ dụng cụ',
    period: 'range',
    toolType: true,
    grids: [],
    checks: [{ field: 'skipUsedUp', label: 'Không lấy CCDC đã hết giá trị tính đến đầu kỳ' }],
    defaults: { skipUsedUp: true },
  },
  {
    id: 'toolAllocationYear',
    title: 'Bảng tính phân bổ công cụ dụng cụ theo năm',
    period: 'year',
    toolType: true,
    grids: [],
    checks: [{ field: 'skipUsedUp', label: 'Không lấy CCDC đã phân bổ hết từ năm trước' }],
  },
  { id: 'toolLedger', title: 'Sổ theo dõi công cụ dụng cụ', heading: 'Sổ theo dõi TS công cụ dụng cụ', period: 'range', toolType: true, grids: [] },
  { id: 'toolDecrease', title: 'Báo cáo chi tiết giảm công cụ dụng cụ', period: 'range', toolType: true, grids: ['department', 'tool'] },
  { id: 'toolByDepartment', title: 'Sổ theo dõi công cụ dụng cụ theo đơn vị sử dụng', period: 'range', toolType: true, departmentSelect: true, grids: [] },
  { id: 'toolGroupByDepartment', title: 'Thống kê nhóm công cụ theo đơn vị sử dụng', heading: 'Thống kê nhóm công cụ dụng cụ theo đơn vị sử dụng', period: 'range', departmentSelect: true, grids: [] },
];

const SORT_BY_CREATED = { field: 'sortByCreated' as const, label: 'Sắp xếp chứng từ theo thứ tự lập' };

/** Hai báo cáo chung của Quỹ và Ngân hàng: lấy cả tiền mặt lẫn tiền gửi. */
const CASH_FORECAST: ReportDef = { id: 'cashForecast', title: 'Dự báo thu, chi công nợ', period: 'asOf', grids: [], needs: ['cash', 'bank', 'receivables', 'payables'] };
const CASH_FLOW: ReportDef = { id: 'cashFlow', title: 'Dòng tiền', period: 'range', grids: [], needs: ['cash', 'bank'] };

const CASH_REPORTS: ReportDef[] = [
  { id: 'cashLedger', title: 'Sổ kế toán chi tiết quỹ tiền mặt', period: 'range', currencySelect: true, grids: ['account'], checks: [MERGE_LINES, SORT_BY_CREATED] },
  CASH_FORECAST,
  CASH_FLOW,
];

const BANK_REPORTS: ReportDef[] = [
  {
    id: 'bankLedger',
    title: 'Sổ tiền gửi ngân hàng',
    period: 'range',
    bankLedgerAccount: true,
    currencySelect: true,
    bankAccountSelect: true,
    grids: [],
    checks: [MERGE_LINES, SORT_BY_CREATED],
    defaults: { accountNo: '1121', currency: 'VND', merge: true, sortByCreated: true },
  },
  { id: 'bankBalances', title: 'Bảng kê số dư ngân hàng', period: 'range', bankLedgerAccount: true, currencySelect: true, grids: [], defaults: { accountNo: '112' } },
  CASH_FORECAST,
  CASH_FLOW,
];

/* ---------- Báo cáo tài chính ---------- */

const HIDE_ZERO_LINES = { field: 'hideZero' as const, label: 'Không hiển thị các chỉ tiêu có số liệu = 0' };
const BOTH_SIDES = { field: 'bothSides' as const, label: 'Hiển thị số dư 2 bên' };

/** Báo cáo tài chính lấy số từ mọi chứng từ nên chỉ hiện khi xem được các chức năng này `[GIẢ ĐỊNH]`. */
const FINANCE_NEEDS: FunctionKey[] = ['cash', 'bank', 'receivables', 'payables', 'stock', 'tools'];

const GOING_CONCERN = {
  label: '',
  options: [
    { value: '', label: 'Doanh nghiệp đáp ứng giả định hoạt động liên tục' },
    { value: 'no', label: 'Doanh nghiệp không đáp ứng giả định hoạt động liên tục' },
  ],
};

const FINANCE_REPORTS: ReportDef[] = (
  [
    { id: 'trialBalanceManagement', title: 'Bảng cân đối tài khoản (Mẫu quản trị)', period: 'range', accountLevel: true, cumulativeFrom: true, checks: [BOTH_SIDES], defaults: { accountLevel: 1 } },
    { id: 'trialBalance', title: 'Bảng cân đối tài khoản', period: 'range', accountLevel: true, checks: [BOTH_SIDES], defaults: { accountLevel: 1 } },
    {
      id: 'balanceSheet',
      title: 'B01-DN: Bảng cân đối kế toán',
      period: 'range',
      radio: GOING_CONCERN,
      director: true,
      checks: [HIDE_ZERO_LINES],
      statements: [
        { id: 'balanceSheet', code: 'B01-DN', name: 'Bảng cân đối kế toán' },
        { id: 'incomeStatement', code: 'B02-DN', name: 'Báo cáo kết quả hoạt động kinh doanh' },
        { id: 'cashStatement', code: 'B03-DN', name: 'Báo cáo lưu chuyển tiền tệ (PP trực tiếp)' },
        { id: 'cashStatementIndirect', code: 'B03-DN-GT', name: 'Báo cáo lưu chuyển tiền tệ (PP gián tiếp)' },
      ],
    },
    { id: 'incomeStatement', title: 'B02-DN: Báo cáo kết quả hoạt động kinh doanh', period: 'range', checks: [HIDE_ZERO_LINES] },
    { id: 'stateObligations', title: 'Tình hình thực hiện nghĩa vụ với nhà nước', period: 'range' },
    { id: 'cashStatement', title: 'B03-DN: Báo cáo lưu chuyển tiền tệ (PP trực tiếp)', period: 'range', checks: [HIDE_ZERO_LINES] },
    { id: 'cashStatementIndirect', title: 'B03-DN-GT: Báo cáo lưu chuyển tiền tệ (PP gián tiếp)', period: 'range', checks: [HIDE_ZERO_LINES] },
    { id: 'financialNotes', title: 'B09-DN: Thuyết minh báo cáo tài chính', period: 'range' },
    {
      id: 'balanceSheetInterim',
      title: 'B01a-DN: Bảng cân đối kế toán giữa niên độ (Dạng đầy đủ)',
      period: 'quarter',
      director: true,
      checks: [HIDE_ZERO_LINES],
      statements: [
        { id: 'balanceSheetInterim', code: 'B01a-DN', name: 'Bảng cân đối kế toán giữa niên độ (Dạng đầy đủ)' },
        { id: 'incomeStatementInterim', code: 'B02a-DN', name: 'Báo cáo kết quả hoạt động kinh doanh giữa niên độ (Dạng đầy đủ)' },
        { id: 'cashStatementInterim', code: 'B03a-DN', name: 'Báo cáo lưu chuyển tiền tệ giữa niên độ (Dạng đầy đủ - PP trực tiếp)' },
      ],
    },
    { id: 'incomeStatementInterim', title: 'B02a-DN: Báo cáo kết quả hoạt động kinh doanh giữa niên độ (Dạng đầy đủ)', period: 'quarter', checks: [HIDE_ZERO_LINES] },
    { id: 'cashStatementInterim', title: 'B03a-DN: Báo cáo lưu chuyển tiền tệ giữa niên độ (Dạng đầy đủ - PP trực tiếp)', period: 'quarter', checks: [HIDE_ZERO_LINES] },
  ] satisfies Omit<ReportDef, 'grids' | 'needs'>[]
).map((def) => ({ ...def, grids: [], needs: FINANCE_NEEDS }));

/* ---------- Báo cáo phân tích ---------- */

const CURRENCY_UNIT = { label: 'Đơn vị tiền tệ', value: 'Đồng' };
const VALUE_UNIT = { label: 'Đơn vị tính', value: 'Đồng' };
const MAIN_UNIT = { label: 'Đơn vị tính', value: 'Đơn vị tính chính' };
const ANALYZE_BY = { label: 'Phân tích theo', value: 'Theo tài khoản chi phí và KMCP' };
const COMPARE_STEPS = { label: 'Đánh giá Tăng/Giảm giữa các kỳ', checked: false };

/** Phân tích theo thời gian, theo đơn vị lấy số từ sổ cái như báo cáo tài chính. */
const LEDGER_BY_TIME = { period: 'steps' as const, grids: [] as PickKind[], lockedChecks: [COMPARE_STEPS], needs: FINANCE_NEEDS };
const LEDGER_BY_UNIT = { period: 'range' as const, grids: ['department'] as PickKind[], needs: FINANCE_NEEDS };
const SALES_ANALYSIS = { itemGroup: true, partnerGroup: true, fixed: [MAIN_UNIT], grids: ['item', 'customer'] as PickKind[] };

/** Xếp theo thứ tự đọc của MISA (trái, phải từng hàng). */
const ANALYSIS_REPORTS: ReportDef[] = [
  {
    ...LEDGER_BY_TIME,
    id: 'resultByTime',
    title: 'Phân tích kết quả kinh doanh theo thời gian (chi tiết doanh thu, chi phí)',
    fixed: [CURRENCY_UNIT],
    expenseLevel: 'Bậc KMCP',
    defaults: { expenseLevel: 2 },
  },
  {
    ...SALES_ANALYSIS,
    id: 'salesByYear',
    title: 'Báo cáo phân tích số lượng bán, doanh số theo năm',
    period: 'year',
    statBy: [{ value: '', label: 'Khách hàng và mặt hàng theo tháng' }],
  },
  {
    ...SALES_ANALYSIS,
    id: 'salesCompare',
    title: 'Báo cáo so sánh số lượng bán, doanh số theo kỳ',
    period: 'range',
    statBy: [{ value: '', label: 'So sánh cùng kỳ báo cáo giữa các năm' }],
    compareYears: true,
    lockedChecks: [{ label: 'Hiển thị theo dạng mở rộng', checked: true }],
  },
  {
    ...LEDGER_BY_UNIT,
    id: 'revenueByUnit',
    title: 'Phân tích chi tiết doanh thu theo đơn vị',
    fixed: [VALUE_UNIT],
    checks: [{ field: 'showRatio', label: 'Tính tỷ trọng doanh thu của từng đơn vị' }],
  },
  {
    ...LEDGER_BY_UNIT,
    id: 'resultByUnit',
    title: 'Phân tích kết quả kinh doanh theo đơn vị (chi tiết doanh thu, chi phí)',
    fixed: [VALUE_UNIT],
    expenseLevel: 'Bậc KMCP',
  },
  {
    ...LEDGER_BY_UNIT,
    id: 'costByUnit',
    title: 'Phân tích chi tiết chi phí theo đơn vị',
    fixed: [VALUE_UNIT, ANALYZE_BY],
    expenseLevel: 'Bậc khoản mục chi phí',
    checks: [{ field: 'showRatio', label: 'Tính tỷ trọng chi phí' }],
    defaults: { showRatio: true },
  },
  { ...LEDGER_BY_TIME, id: 'revenueByTime', title: 'Phân tích chi tiết doanh thu theo thời gian', fixed: [CURRENCY_UNIT] },
  { ...LEDGER_BY_TIME, id: 'costByTime', title: 'Phân tích chi tiết chi phí theo thời gian', fixed: [CURRENCY_UNIT, ANALYZE_BY], expenseLevel: 'Bậc KMCP' },
  {
    id: 'revenueByItem',
    title: 'Phân tích chi tiết doanh thu sản phẩm/nhóm sản phẩm',
    heading: 'Phân tích chi tiết doanh thu sản phẩm/nhóm sản phẩm theo thời gian',
    period: 'steps',
    itemGroup: true,
    fixed: [MAIN_UNIT],
    grids: ['item'],
    lockedChecks: [COMPARE_STEPS],
  },
];

/* ---------- Tổng hợp: Sổ cái, Nhật ký ---------- */

const LEDGER = { period: 'range' as const, grids: [] as PickKind[], needs: FINANCE_NEEDS };
const LEDGER_ACCOUNTS = { ...LEDGER, grids: ['ledgerAccount'] as PickKind[] };
const sourceSummaryDef = (side: 'Nợ' | 'Có') => ({
  ...LEDGER,
  title: `Bảng tổng hợp chứng từ gốc cùng loại (Ghi ${side} TK)`,
  sideAccount: side,
  grids: ['sourceType'] as PickKind[],
  radio: {
    label: `Lọc TK ${side === 'Nợ' ? 'Có' : 'Nợ'}`,
    options: [
      { value: '', label: 'Tài khoản chi tiết' },
      { value: 'parent', label: 'Tài khoản tổng hợp' },
    ],
  },
  lockedChecks: [{ label: 'Hiển thị theo dạng mở rộng', checked: false }],
});
const CASH_JOURNAL = { ...LEDGER, cashJournal: true, checks: [{ field: 'merge' as const, label: 'Cộng gộp theo chứng từ' }], defaults: { accountNo: '111' } };

/** Xếp theo thứ tự đọc của MISA (trái, phải từng hàng). */
const LEDGER_REPORTS: ReportDef[] = [
  {
    ...LEDGER_ACCOUNTS,
    id: 'accountLedger',
    title: 'Sổ chi tiết các tài khoản',
    currencySelect: true,
    statBy: [
      { value: '', label: 'Số dư và phát sinh' },
      { value: 'moves', label: 'Chỉ có phát sinh' },
    ],
    checks: [MERGE_LINES],
  },
  { ...sourceSummaryDef('Có'), id: 'sourceSummaryCredit' },
  { ...sourceSummaryDef('Nợ'), id: 'sourceSummaryDebit' },
  {
    ...LEDGER_ACCOUNTS,
    id: 'nominalLedger',
    title: 'S03b-DN: Sổ cái (Hình thức Nhật ký chung)',
    checks: [MERGE_LINES],
    lockedChecks: [{ label: 'Hiển thị phát sinh theo tiết khoản của TK tổng hợp', checked: false }],
    defaults: { merge: true },
  },
  { ...LEDGER_ACCOUNTS, id: 'ctgsLedger', title: 'S02c1-DN: Sổ cái (Hình thức Chứng từ ghi sổ)', checks: [MERGE_LINES], defaults: { merge: true } },
  { ...LEDGER, id: 'ctgsRegister', title: 'S02b-DN: Sổ đăng ký chứng từ ghi sổ' },
  {
    ...LEDGER,
    id: 'journalLedger',
    title: 'S01-DN: Nhật ký - Sổ cái',
    checks: [MERGE_LINES, { field: 'showInvoice', label: 'Hiển thị số hóa đơn' }],
    lockedChecks: [
      { label: 'In báo cáo theo dạng mở rộng', checked: false },
      { label: 'In báo cáo theo dạng mẫu dọc', checked: false },
    ],
  },
  { ...LEDGER, id: 'generalJournal', title: 'Sổ nhật ký chung', checks: [MERGE_LINES, { field: 'showCarried', label: 'Hiển thị số lũy kế kỳ trước chuyển sang' }] },
  { ...CASH_JOURNAL, id: 'receiptJournal', title: 'S03a1-DN: Sổ nhật ký thu tiền' },
  { ...CASH_JOURNAL, id: 'paymentJournal', title: 'S03a2-DN: Sổ nhật ký chi tiền' },
  { ...LEDGER_ACCOUNTS, id: 'accountTurnover', title: 'Bảng tổng hợp phát sinh tài khoản', checks: [{ field: 'parentCounter', label: 'TK đối ứng là TK tổng hợp' }] },
  { ...LEDGER, id: 'statCodeSummary', title: 'Báo cáo tổng hợp theo mã thống kê', grids: ['ledgerAccount', 'statCode'] },
  { ...LEDGER, id: 'unbookedVouchers', title: 'Liệt kê chứng từ chưa lập chứng từ ghi sổ', defaultPeriod: 'thisMonth', grids: ['journalType'] },
];

/* ---------- Tổng hợp: Chi phí, lãi lỗ ---------- */

const COST = { period: 'range' as const, grids: [] as PickKind[], needs: FINANCE_NEEDS };
const UNIT_KNOWN = { field: 'unitKnownOnly' as const, label: 'Chỉ lấy lên chi phí đã xác định đơn vị sử dụng' };
const WORK_GRID: Record<string, PickKind> = { '': 'costObject', project: 'project', order: 'workOrder', contract: 'contract' };

/** Xếp theo thứ tự đọc của MISA (trái, phải từng hàng). */
const COST_REPORTS: ReportDef[] = [
  { ...COST, id: 'unitProfit', title: 'Báo cáo tổng hợp lãi lỗ theo đơn vị', grids: ['department'] },
  { ...COST, id: 'unitProfitDetail', title: 'Báo cáo chi tiết lãi lỗ theo đơn vị', grids: ['department'] },
  {
    ...COST,
    id: 'expenseSummary',
    title: 'Tổng hợp chi phí',
    statBy: [
      { value: '', label: 'Đơn vị' },
      { value: 'item', label: 'Khoản mục chi phí' },
    ],
    departmentLabel: 'Đơn vị',
    byStat: (statBy) =>
      statBy === 'item'
        ? { title: 'Tổng hợp chi phí theo khoản mục chi phí', grids: ['expenseAccount', 'expenseItem'], departmentSelect: true }
        : { title: 'Tổng hợp chi phí theo đơn vị', grids: ['department', 'expenseAccount'] },
  },
  { ...COST, id: 'expenseByUnitItem', title: 'Tổng hợp chi phí theo đơn vị và khoản mục chi phí', grids: ['expenseAccount', 'department', 'expenseItem'] },
  {
    ...COST,
    id: 'expenseLines',
    title: 'Chi tiết phát sinh tài khoản theo đơn vị và khoản mục chi phí',
    statBy: [
      { value: 'unit', label: 'Đơn vị' },
      { value: 'item', label: 'Khoản mục chi phí' },
      { value: '', label: 'Đơn vị và khoản mục chi phí' },
    ],
    departmentLabel: 'Đơn vị',
    byStat: (statBy) =>
      statBy === 'item'
        ? { title: 'Chi tiết phát sinh tài khoản theo khoản mục chi phí', grids: ['expenseAccount', 'expenseItem'], checks: [MERGE_LINES] }
        : {
            title: `Chi tiết phát sinh tài khoản theo ${statBy === 'unit' ? 'đơn vị' : 'đơn vị và khoản mục chi phí'}`,
            grids: statBy === 'unit' ? ['expenseAccount'] : ['expenseAccount', 'expenseItem'],
            departmentSelect: true,
            checks: [MERGE_LINES, UNIT_KNOWN],
          },
  },
  {
    ...COST,
    id: 'workExpense',
    title: 'Tổng hợp chi phí công trình, hợp đồng theo khoản mục chi phí',
    statBy: [
      { value: '', label: 'Công trình' },
      { value: 'contract', label: 'Hợp đồng' },
    ],
    expenseAccountSelect: true,
    byStat: (statBy) => ({
      title: `Tổng hợp chi phí ${statBy === 'contract' ? 'hợp đồng' : 'công trình'} theo khoản mục chi phí`,
      grids: [statBy === 'contract' ? 'contract' : 'project', 'expenseItem'],
    }),
  },
  {
    ...COST,
    id: 'workLedger',
    title: 'Sổ chi tiết tài khoản theo đối tượng THCP, công trình, đơn hàng, hợp đồng và khoản mục chi phí',
    statBy: [
      { value: '', label: 'Đối tượng tập hợp chi phí' },
      { value: 'project', label: 'Công trình' },
      { value: 'order', label: 'Đơn hàng' },
      { value: 'contract', label: 'Hợp đồng' },
    ],
    required: { costObject: 'Đối tượng tập hợp chi phí', project: 'Công trình', workOrder: 'Đơn hàng', contract: 'Hợp đồng/dự án' },
    byStat: (statBy) => ({
      title: `Sổ chi tiết tài khoản theo ${({ project: 'công trình', order: 'đơn hàng', contract: 'hợp đồng' } as Record<string, string>)[statBy] ?? 'đối tượng tập hợp chi phí'} và khoản mục chi phí`,
      grids: ['ledgerAccount', WORK_GRID[statBy] ?? 'costObject', 'expenseItem'],
    }),
  },
  { ...COST, id: 'prepaidStatus', title: 'Tình hình phân bổ chi phí trả trước' },
  { ...COST, id: 'prepaidAllocation', title: 'Bảng tính phân bổ chi phí trả trước' },
];

/* ---------- Tổng hợp: Sổ công nợ ---------- */

const DEBT_BOOK = { period: 'range' as const, grids: [] as PickKind[], needs: FINANCE_NEEDS };
const WORK_REQUIRED = { workProject: 'Công trình', workContract: 'Hợp đồng/dự án' };
const workByStat = (name: string) => (statBy: string): Partial<Pick<ReportDef, 'title' | 'grids'>> =>
  statBy === 'contract'
    ? { title: `${name} theo hợp đồng`, grids: ['employee', 'workContract'] }
    : statBy === 'project'
      ? { title: `${name} theo công trình`, grids: ['employee', 'workProject'] }
      : {};

/** Xếp theo thứ tự đọc của MISA (trái, phải từng hàng). */
const DEBT_BOOK_REPORTS: ReportDef[] = [
  {
    ...DEBT_BOOK,
    id: 'employeeWorkDetail',
    title: 'Chi tiết công nợ nhân viên theo công trình, hợp đồng',
    statBy: [
      { value: 'project', label: 'Công trình' },
      { value: 'contract', label: 'Hợp đồng' },
    ],
    accountSelect: { of: 'employee' },
    grids: ['employee', 'workProject'],
    required: WORK_REQUIRED,
    defaults: { statBy: 'project', accountNo: '141' },
    byStat: workByStat('Chi tiết công nợ nhân viên'),
  },
  {
    ...DEBT_BOOK,
    id: 'employeeSummary',
    title: 'Tổng hợp công nợ nhân viên',
    statBy: [
      { value: '', label: '<<Không chọn>>' },
      { value: 'project', label: 'Công trình' },
      { value: 'contract', label: 'Hợp đồng' },
    ],
    accountSelect: { of: 'employee', all: true },
    grids: ['employee'],
    required: WORK_REQUIRED,
    byStat: workByStat('Tổng hợp công nợ nhân viên'),
  },
  {
    ...DEBT_BOOK,
    id: 'objectLedger',
    title: 'Sổ chi tiết tài khoản theo đối tượng',
    accountSelect: { of: 'all' },
    objectKindSelect: true,
    partnerGroup: true,
    partnerGroupLabel: 'Nhóm KH/NCC',
    grids: ['debtObject'],
    checks: [MERGE_LINES],
    defaults: { accountNo: '131' },
  },
  {
    ...DEBT_BOOK,
    id: 'partnerPaymentLedger',
    title: 'S31-DN: Sổ chi tiết thanh toán với người mua (người bán)',
    currencySelect: true,
    partnerGroup: true,
    partnerGroupLabel: 'Nhóm KH/NCC',
    objectKinds: ['customer', 'vendor'],
    grids: ['debtAccount', 'debtObject'],
    checks: [MERGE_LINES],
  },
  {
    ...DEBT_BOOK,
    id: 'foreignPaymentLedger',
    title: 'Sổ theo dõi thanh toán bằng ngoại tệ',
    foreignCurrency: true,
    accountSelect: { of: 'debt' },
    objectKindSelect: true,
    partnerGroup: true,
    partnerGroupLabel: 'Nhóm KH/NCC',
    grids: ['debtObject'],
    checks: [MERGE_LINES],
    defaults: { accountNo: '131', currency: 'USD' },
  },
];

/* ---------- Báo cáo đối chiếu ---------- */

const RECONCILE = { period: 'range' as const, grids: [] as PickKind[], needs: FINANCE_NEEDS };
const ONLY_DIFF = (label = 'Chỉ hiển thị các dòng phát sinh chênh lệch') => ({ field: 'onlyDiff' as const, label });

/** Xếp theo thứ tự đọc của MISA (trái, phải từng hàng). */
const RECONCILE_REPORTS: ReportDef[] = [
  {
    ...RECONCILE,
    id: 'purchaseCostAllocation',
    title: 'Tình hình phân bổ chi phí mua hàng',
    checks: [ONLY_DIFF('Chỉ hiển thị các chứng từ chi phí chưa phân bổ hết')],
    defaults: { onlyDiff: true },
  },
  {
    ...RECONCILE,
    id: 'purchaseCostCheck',
    title: 'Đối chiếu chi phí mua trên chứng từ mua hàng và chứng từ chi phí',
    checks: [ONLY_DIFF()],
    defaults: { onlyDiff: true },
  },
  {
    ...RECONCILE,
    id: 'payableMatch',
    title: 'Đối chiếu chứng từ công nợ phải trả và chứng từ thanh toán',
    side: 'payable',
    partnerGroup: true,
    accountKinds: ['vendor'],
    grids: ['debtAccount', 'supplier'],
  },
  {
    ...RECONCILE,
    id: 'receivableMatch',
    title: 'Đối chiếu chứng từ công nợ phải thu và chứng từ thanh toán',
    partnerGroup: true,
    accountKinds: ['customer'],
    grids: ['debtAccount', 'customer'],
  },
  { ...RECONCILE, id: 'purchaseInvoiceCheck', title: 'Đối chiếu thông tin hóa đơn trên bảng kê mua vào và chứng từ', period: 'monthQuarter' },
  {
    ...RECONCILE,
    id: 'taxLedgerCheck',
    title: 'Báo cáo đối chiếu bảng kê thuế và sổ cái',
    period: 'monthQuarter',
    accountSelect: { of: 'tax' },
    checks: [ONLY_DIFF()],
    defaults: { accountNo: '133', onlyDiff: true },
  },
  {
    ...RECONCILE,
    id: 'stockLedgerCheck',
    title: 'Báo cáo đối chiếu kho và sổ cái',
    statByLabel: 'Kỳ đối chiếu',
    statBy: [
      { value: 'day', label: 'Ngày' },
      { value: 'month', label: 'Tháng' },
    ],
    grids: ['inventoryAccount', 'warehouse'],
    checks: [ONLY_DIFF()],
    lockedChecks: [{ label: 'Lấy chứng từ chuyển kho hạch toán cùng TK Nợ/Có lên số liệu theo sổ kho', checked: true }],
    defaults: { statBy: 'day', onlyDiff: true },
  },
  {
    ...RECONCILE,
    id: 'assemblyCheck',
    title: 'Đối chiếu giá trị nhập, xuất kho của lệnh lắp ráp, tháo dỡ',
    checks: [ONLY_DIFF('Chỉ hiển thị các dòng có chênh lệch')],
    defaults: { onlyDiff: true },
  },
  { ...RECONCILE, id: 'stockKeeperCheck', title: 'Đối chiếu nhập xuất giữa kế toán và thủ kho', warehouseSelect: true, itemGroup: true, grids: ['item'] },
  {
    ...RECONCILE,
    id: 'assetLedgerCheck',
    title: 'Báo cáo đối chiếu sổ tài sản và sổ cái',
    grids: ['assetAccount'],
    checks: [ONLY_DIFF()],
    defaults: { onlyDiff: true },
  },
  {
    ...RECONCILE,
    id: 'toolLedgerCheck',
    title: 'Báo cáo đối chiếu sổ theo dõi CCDC, chi phí trả trước và sổ cái',
    accountSelect: { of: 'tool' },
    checks: [ONLY_DIFF()],
    defaults: { accountNo: '242', onlyDiff: true },
  },
  {
    ...RECONCILE,
    id: 'costPeriodCheck',
    title: 'Báo cáo đối chiếu giá thành và giá trị nhập kho',
    defaultPeriod: 'thisYear',
    grids: ['costPeriod'],
    required: { costPeriod: 'Kỳ tính giá thành' },
    checks: [ONLY_DIFF('Chỉ lấy lên đối tượng THCP có sai lệch')],
  },
  { ...RECONCILE, id: 'ledgerCauseCheck', title: 'Kiểm tra nguyên nhân lệch sổ cái (Hình thức Chứng từ ghi sổ)' },
  { ...RECONCILE, id: 'unpostedVouchers', title: 'Liệt kê các chứng từ đã ghi sổ nhưng không lên số liệu trên sổ' },
];

/* ---------- Thủ quỹ, Thủ kho ---------- */

const CASHIER_REPORTS: ReportDef[] = [
  { id: 'cashierLedger', title: 'Sổ quỹ tiền mặt', period: 'range', defaultPeriod: 'thisMonth', currencySelect: true, grids: [], defaults: { currency: 'VND' } },
];

const KEEPER_STOCK = { period: 'range' as const, itemGroup: true, fixed: [MAIN_UNIT] };

/** Xếp theo thứ tự đọc của MISA (trái, phải từng hàng). */
const KEEPER_REPORTS: ReportDef[] = [
  { ...KEEPER_STOCK, id: 'keeperSummary', title: 'Báo cáo tổng hợp tồn kho', grids: ['warehouse'] },
  { ...KEEPER_STOCK, id: 'keeperLotSummary', title: 'Tổng hợp tồn kho theo lô', grids: ['warehouse'] },
  { ...KEEPER_STOCK, id: 'keeperCard', title: 'Thẻ kho (Sổ kho)', warehouseSelect: true, grids: ['item'] },
  { ...KEEPER_STOCK, id: 'keeperLotLedger', title: 'Sổ chi tiết vật tư hàng hóa theo lô', warehouseSelect: true, grids: ['item'] },
];

/* ---------- Ngân sách ---------- */

const BUDGET = { period: 'budget' as const, unitSelect: true, fixed: [CURRENCY_UNIT], grids: [] as PickKind[], needs: FINANCE_NEEDS };
/** Bản "theo thời gian" có thêm ô "Thống kê theo". */
const BUDGET_BY_TIME = { ...BUDGET, statBy: [{ value: '', label: '<<Không chọn>>' }] };

/** Xếp theo thứ tự đọc của MISA (trái, phải từng hàng). */
const BUDGET_REPORTS: ReportDef[] = [
  { ...BUDGET_BY_TIME, id: 'budgetRevenueByTime', title: 'Tình hình doanh thu thực tế so với dự toán theo thời gian' },
  { ...BUDGET, id: 'budgetRevenueByUnit', title: 'Tình hình doanh thu thực tế so với dự toán theo đơn vị' },
  { ...BUDGET_BY_TIME, id: 'budgetCostByTime', title: 'Tình hình chi phí thực tế so với dự toán theo thời gian' },
  { ...BUDGET, id: 'budgetCostByUnit', title: 'Tình hình chi phí thực tế so với dự toán theo đơn vị' },
  { ...BUDGET_BY_TIME, id: 'budgetByTime', title: 'Tình hình ngân sách thực tế so với dự toán theo thời gian' },
  { ...BUDGET, id: 'budgetByUnit', title: 'Tình hình ngân sách thực tế so với dự toán theo đơn vị' },
];

export type ReportModuleKey = 'finance' | 'analysis' | 'cash' | 'bank' | 'sales' | 'purchase' | 'warehouse' | 'tools' | 'general' | 'cashier' | 'keeper' | 'budget' | 'reconcile';

export const REPORT_MODULES = [
  {
    key: 'finance' as const,
    title: 'Báo cáo tài chính',
    permission: 'cash' as const,
    groups: [{ title: '', reports: FINANCE_REPORTS }],
  },
  {
    key: 'analysis' as const,
    title: 'Báo cáo phân tích',
    permission: 'receivables' as const,
    groups: [{ title: '', reports: ANALYSIS_REPORTS }],
  },
  {
    key: 'cash' as const,
    title: 'Quỹ',
    permission: 'cash' as const,
    groups: [{ title: '', reports: CASH_REPORTS }],
  },
  {
    key: 'bank' as const,
    title: 'Ngân hàng',
    permission: 'bank' as const,
    groups: [{ title: '', reports: BANK_REPORTS }],
  },
  {
    key: 'sales' as const,
    title: 'Bán hàng',
    permission: 'receivables' as const,
    groups: [
      { title: 'Công nợ', reports: RECEIVABLE_REPORTS },
      { title: 'Bán hàng', reports: SALES_REPORTS },
      { title: 'Đơn đặt hàng', reports: ORDER_REPORTS },
    ],
  },
  {
    key: 'purchase' as const,
    title: 'Mua hàng',
    permission: 'payables' as const,
    groups: [
      { title: 'Công nợ', reports: PAYABLE_REPORTS },
      { title: 'Mua hàng', reports: PURCHASE_REPORTS },
    ],
  },
  {
    key: 'warehouse' as const,
    title: 'Kho',
    permission: 'stock' as const,
    // MISA không chia nhóm.
    groups: [{ title: '', reports: WAREHOUSE_REPORTS }],
  },
  {
    key: 'tools' as const,
    title: 'Công cụ dụng cụ',
    permission: 'tools' as const,
    groups: [{ title: '', reports: TOOL_REPORTS }],
  },
  {
    key: 'general' as const,
    title: 'Tổng hợp',
    permission: 'cash' as const,
    groups: [
      { title: 'Sổ cái, Nhật ký', reports: LEDGER_REPORTS },
      { title: 'Chi phí, lãi lỗ', reports: COST_REPORTS },
      { title: 'Sổ công nợ', reports: DEBT_BOOK_REPORTS },
    ],
  },
  {
    key: 'cashier' as const,
    title: 'Thủ quỹ',
    permission: 'cash' as const,
    groups: [{ title: '', reports: CASHIER_REPORTS }],
  },
  {
    key: 'keeper' as const,
    title: 'Thủ kho',
    permission: 'stock' as const,
    groups: [{ title: '', reports: KEEPER_REPORTS }],
  },
  {
    key: 'budget' as const,
    title: 'Ngân sách',
    permission: 'receivables' as const,
    groups: [{ title: '', reports: BUDGET_REPORTS }],
  },
  {
    key: 'reconcile' as const,
    title: 'Báo cáo đối chiếu',
    permission: 'cash' as const,
    groups: [{ title: '', reports: RECONCILE_REPORTS }],
  },
];

/** Mặc định như MISA: đầu tháng đến hiện tại, mọi khách hàng. */
export function defaultParams(def?: ReportDef): ReportParams {
  const today = dayjs();
  return {
    from: today.startOf('month').format(ISO_DATE),
    to: today.format(ISO_DATE),
    partnerIds: [],
    groupCode: '',
    statBy: '',
    onlyActive: true,
    hideZero: false,
    merge: false,
    mergeTax: false,
    warehouseCodes: [],
    categoryPicks: [],
    ranges: AGING_RANGES,
    noticeDate: today.format(ISO_DATE),
    itemIds: [],
    categoryCode: '',
    employeeId: '',
    docIds: [],
    unpaidOnly: false,
    mergeItems: true,
    doneToPeriodEnd: false,
    skipCompleted: false,
    toolTypeId: '',
    departmentCodes: [],
    skipUsedUp: false,
    currency: '',
    accountNo: '',
    accountCodes: [],
    bankAccountId: '',
    sortByCreated: false,
    accountLevel: 1,
    bothSides: false,
    statements: [],
    director: '',
    timeStep: 'month',
    expenseLevel: 1,
    showRatio: false,
    compareYears: 1,
    docTypes: [],
    statCodes: [],
    showInvoice: false,
    showCarried: false,
    parentCounter: false,
    expenseItemCodes: [],
    workCodes: [],
    unitKnownOnly: false,
    onlyDiff: false,
    // Phân tích theo thời gian, theo năm: mặc định cả năm hiện tại.
    ...(def?.period === 'steps' || def?.period === 'year' ? { from: today.startOf('year').format(ISO_DATE), to: today.endOf('year').format(ISO_DATE) } : {}),
    ...(def?.period === 'quarter' ? quarterRange(today.year(), Math.floor(today.month() / 3) + 1) : {}),
    ...(def?.period === 'budget' ? { to: today.endOf('month').format(ISO_DATE) } : {}),
    ...(def?.period === 'monthQuarter' ? { timeStep: 'month' as const, from: today.startOf('month').format(ISO_DATE), to: today.endOf('month').format(ISO_DATE) } : {}),
    ...(def?.defaultPeriod ? periodRange(def.defaultPeriod) : {}),
    ...def?.defaults,
  };
}

/** "Từ", "Đến" của một kỳ chọn sẵn. */
function periodRange(key: PeriodKey) {
  const [from, to] = getPeriodRange(key);
  return { from: from.format(ISO_DATE), to: to.format(ISO_DATE) };
}

/** Ngày đầu và cuối của một quý. */
export function quarterRange(year: number, quarter: number) {
  const first = dayjs(`${year}-01-01`).add((quarter - 1) * 3, 'month');
  return { from: first.format(ISO_DATE), to: first.add(3, 'month').subtract(1, 'day').format(ISO_DATE) };
}

export function subtitleOf(def: ReportDef, params: ReportParams) {
  if (def.period === 'year') return `Năm: ${params.to.slice(0, 4)}`;
  if (def.period === 'monthQuarter') {
    const month = Number(params.from.slice(5, 7));
    return params.timeStep === 'quarter' ? `Quý ${Math.ceil(month / 3)} năm ${params.from.slice(0, 4)}` : `Tháng ${String(month).padStart(2, '0')} năm ${params.from.slice(0, 4)}`;
  }
  const period = def.period === 'asOf' ? `Đến ngày ${fmtDate(params.to)}` : `Từ ngày ${fmtDate(params.from)} đến ngày ${fmtDate(params.to)}`;
  const account = def.account ?? (def.bankLedgerAccount ? params.accountNo : '');
  const currency = def.currencySelect ? `Loại tiền: ${params.currency || 'Tổng hợp'}` : '';
  return [account && `Tài khoản: ${account}`, currency, period].filter(Boolean).join('; ');
}
