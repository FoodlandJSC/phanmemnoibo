import {
  createEmptyAccountObject,
  createEmptyItem,
  REGIONS,
  type AccountObject,
  type Department,
  type Item,
  type ItemCategory,
  type Unit,
  type Warehouse,
} from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';

const daysAgo = (days: number) => dayjs().subtract(days, 'day').format(ISO_DATE);

/** Dữ liệu mẫu (giá trị giả, không phải dữ liệu thật của công ty). */
const roundPrice = (value: number) => Math.round(value / 500) * 500;

function item(
  id: string,
  code: string,
  name: string,
  unit: string,
  purchasePrice: number,
  vatRate: number,
  category: string,
  extra: Partial<Item> = {},
): Item {
  return {
    ...createEmptyItem(),
    id,
    code,
    name,
    unit,
    purchasePrice,
    vatRate,
    categoryCodes: [category],
    warehouseCode: 'KHO01',
    inventoryAccount: '1561',
    salePrice1: roundPrice(purchasePrice * 1.25),
    salePrice2: roundPrice(purchasePrice * 1.2),
    salePrice3: roundPrice(purchasePrice * 1.15),
    fixedSalePrice: roundPrice(purchasePrice * 1.1),
    ...extra,
  };
}

export const ITEMS_SEED: Item[] = [
  item('it-01', 'GAO-ST25', 'Gạo ST25 túi 5kg', 'Túi', 145000, 5, 'GAO', { minStock: 500 }),
  item('it-02', 'DAU-AN-1L', 'Dầu ăn thực vật chai 1L', 'Chai', 48000, 8, 'GIA VI SAUCE'),
  item('it-03', 'NUOC-MAM-500', 'Nước mắm 500ml', 'Chai', 36000, 8, 'GIA VI SAUCE'),
  item('it-04', 'DUONG-1KG', 'Đường tinh luyện 1kg', 'Gói', 24000, 5, 'HUONG LIEU MUI', { minStock: 500 }),
  item('it-05', 'MUOI-500', 'Muối i-ốt gói 500g', 'Gói', 6000, 5, 'HUONG LIEU MUI'),
  item('it-06', 'MI-GOI-30', 'Mì gói thùng 30 gói', 'Thùng', 118000, 8, 'NGU COC AN LIEN'),
  item('it-07', 'SUA-TUOI-1L', 'Sữa tươi hộp 1L (thùng 12)', 'Thùng', 360000, 8, '75462'),
  item('it-08', 'TRUNG-GA-10', 'Trứng gà vỉ 10 quả', 'Vỉ', 32000, 0, 'THUC PHAM TUOI'),
  item('it-09', 'THIT-BA-CHI', 'Thịt ba chỉ heo', 'Kg', 128000, 0, 'THIT HEO'),
  item('it-10', 'CA-BASA-FILLET', 'Cá basa phi lê', 'Kg', 62000, 0, 'HAI SAN DONG LANH'),
  item('it-11', 'RAU-CAI', 'Rau cải xanh', 'Kg', 18000, 0, 'THUC PHAM TUOI'),
  item('it-12', 'CA-CHUA', 'Cà chua', 'Kg', 25000, 0, 'THUC PHAM TUOI'),
  item('it-13', 'HANH-TAY', 'Hành tây', 'Kg', 22000, 0, 'THUC PHAM TUOI'),
  item('it-14', 'BOT-MI-1KG', 'Bột mì đa dụng 1kg', 'Gói', 21000, 5, 'BOT LAM BANH'),
  item('it-15', 'XUC-XICH-500', 'Xúc xích que gói 500g', 'Gói', 58000, 8, 'THIT HEO'),
  item('it-16', 'NUOC-NGOT-24', 'Nước ngọt lon thùng 24', 'Thùng', 195000, 10, '75462', {
    unitConversions: [
      { id: 'uc-1', unit: 'Lon', rate: 24, operator: '/', salePrice1: 11000, salePrice2: 10500, salePrice3: 10000, fixedSalePrice: 9500 },
    ],
  }),
  item('it-17', 'NUOC-SUOI-24', 'Nước suối 500ml thùng 24', 'Thùng', 78000, 8, '75462'),
  item('it-18', 'BANH-QUY-400', 'Bánh quy hộp 400g', 'Hộp', 52000, 8, 'BANH KEO VN'),
  item('it-19', 'CAFE-HOA-TAN', 'Cà phê hòa tan hộp 20 gói', 'Hộp', 64000, 8, 'CA PHE COFFE'),
  item('it-20', 'TRA-TUI-LOC', 'Trà túi lọc hộp 25 gói', 'Hộp', 39000, 8, '75462'),
];

/** Mặt hàng chỉ để xem danh mục; không dùng khi sinh đơn mua mẫu. */
export const EXTRA_ITEMS_SEED: Item[] = [
  item('it-21', 'DV-GIAO-HANG', 'Dịch vụ giao hàng (mẫu)', '', 0, 8, 'TAI SAN', {
    type: 'service',
    warehouseCode: null,
    inventoryAccount: '',
  }),
  item('it-22', 'HANG-NGUNG', 'Mặt hàng ngừng kinh doanh (mẫu)', 'Gói', 10000, 8, 'BANH KEO VN', { isActive: false }),
];

const supplier = (n: number, name: string, extra: Partial<AccountObject> = {}): AccountObject => {
  const nn = String(n).padStart(2, '0');
  return {
    ...createEmptyAccountObject('vendor'),
    createdDate: '2025-06-01',
    id: `sp-${nn}`,
    code: `NCC0${nn}`,
    name,
    address: `Địa chỉ mẫu ${nn}`,
    taxCode: `00000000${nn}`,
    phone: `0000 000 0${nn}`,
    groupCodes: ['Nhà cung cấp'],
    ...extra,
  };
};

export const SUPPLIERS_SEED: AccountObject[] = [
  supplier(1, 'Công ty Thực phẩm Hòa Bình (mẫu)', {
    paymentTerm: 'DK005',
    creditDays: 30,
    buyerId: 'em-01',
    email: 'ncc001@example.com',
    contactName: 'Người liên hệ mẫu',
    bankAccounts: [
      { id: 'ba-1', accountNumber: '000000001', bankName: 'Ngân hàng mẫu', branch: 'Chi nhánh mẫu', province: 'Tỉnh mẫu' },
    ],
  }),
  supplier(2, 'Công ty Nông sản Xanh (mẫu)'),
  supplier(3, 'Công ty Thủy sản Biển Đông (mẫu)'),
  // Vừa là nhà cung cấp vừa là khách hàng.
  supplier(4, 'Cửa hàng Gạo Ba Sáu (mẫu)', { isCustomer: true }),
  supplier(5, 'Công ty Đồ uống Sao Mai (mẫu)'),
  supplier(6, 'Công ty Bánh kẹo An Lạc (mẫu)'),
  supplier(7, 'Trang trại Trứng sữa Việt (mẫu)'),
  supplier(8, 'Công ty Gia vị Đại Phát (mẫu)'),
  supplier(9, 'Cá nhân bán rau (mẫu)', { isOrganization: false, taxCode: '', groupCodes: [] }),
  supplier(10, 'Cơ sở ngừng giao dịch (mẫu)', { isActive: false }),
];

const customer = (n: number, name: string, group: string, extra: Partial<AccountObject> = {}): AccountObject => {
  const nn = String(n).padStart(2, '0');
  return {
    ...createEmptyAccountObject('customer'),
    id: `cu-${nn}`,
    code: `KH0${nn}`,
    name,
    address: `Địa chỉ khách mẫu ${nn}`,
    taxCode: `11000000${nn}`,
    phone: `0000 111 0${nn}`,
    groupCodes: [group],
    // Chừa vài khách chưa có vùng để thấy trường hợp chưa nhập.
    region: n % 7 === 0 ? '' : (REGIONS[n % REGIONS.length] ?? ''),
    salesPersonId: `em-0${(n % 8) + 1}`,
    createdDate: '2025-06-01',
    contactName: `Liên hệ mẫu ${nn}`,
    contactTitle: n % 2 === 0 ? 'Quản lý' : 'Bếp trưởng',
    ...extra,
  };
};

export const CUSTOMERS_SEED: AccountObject[] = [
  customer(1, 'Nhà hàng Hoa Sen (mẫu)', 'Cửa hàng ăn uống', {
    paymentTerm: 'DK004',
    creditDays: 15,
    email: 'kh001@example.com',
    invoiceRecipientName: 'Người nhận hóa đơn mẫu',
    invoiceRecipientEmail: 'hoadon@example.com',
  }),
  customer(2, 'Khách sạn Biển Xanh (mẫu)', 'Khách sạn Hotel'),
  customer(3, 'Khu nghỉ dưỡng Đồi Thông (mẫu)', 'Khu nghỉ dưỡng'),
  customer(4, 'Quán cơm Văn Phòng Số 4 (mẫu)', 'Cơm văn phòng'),
  customer(5, 'Bếp ăn Trường Mẫu (mẫu)', 'Trường đại học'),
  // Hai khách thêm vào phần mềm gần đây, để thử "khách mới" của thống kê.
  customer(6, 'Nhà hàng Lẩu Phố (mẫu)', 'Lẩu nướng', { createdDate: daysAgo(60) }),
  customer(7, 'Homestay Lưng Đồi (mẫu)', 'Nhà nghỉ Homestay'),
  customer(8, 'Nhà hàng Chay An Nhiên (mẫu)', 'Nha hang Chay', { createdDate: daysAgo(25) }),
  customer(9, 'Cá nhân mua lẻ (mẫu)', 'Nhà hàng quán ăn', {
    isOrganization: false,
    taxCode: '',
    contactName: '',
    contactTitle: '',
  }),
  customer(10, 'Quán đã đóng cửa (mẫu)', 'Cửa hàng ăn uống', { isActive: false }),
];

const employee = (n: number, extra: Partial<AccountObject> = {}): AccountObject => {
  const nn = String(n).padStart(2, '0');
  return {
    ...createEmptyAccountObject('employee'),
    createdDate: '2025-06-01',
    id: `em-${nn}`,
    code: `NV0${nn}`,
    name: `Nhân viên mẫu ${nn}`,
    gender: n % 3 === 0 ? 'female' : 'male',
    phone: `0000 000 1${nn}`,
    departmentCode: n % 2 === 0 ? 'VP01' : 'KD01',
    jobTitle: n % 2 === 0 ? 'Bán hàng' : 'Thủ kho',
    contractType: n % 4 === 0 ? 'collaborator' : 'oneYear',
    ...extra,
  };
};

export const EMPLOYEES_SEED: AccountObject[] = [
  employee(1, {
    birthDate: '1990-01-01',
    idCardNo: '000000000001',
    idIssueDate: '2021-01-01',
    idIssuePlace: 'Nơi cấp mẫu',
    address: 'Địa chỉ nhân viên mẫu',
    email: 'nv001@example.com',
    departmentCode: 'CARRY',
    jobTitle: 'Vận chuyển',
    bankAccounts: [
      { id: 'ba-em-1', accountNumber: '000000009', bankName: 'Ngân hàng mẫu', branch: '', province: '' },
    ],
  }),
  ...[2, 3, 4, 5, 6, 7, 8].map((n) => employee(n)),
];

/** Chỉ để xem danh mục; không dùng khi sinh đơn mua mẫu. */
export const FORMER_EMPLOYEE: AccountObject = employee(9, { name: 'Nhân viên đã nghỉ (mẫu)', isActive: false });

export const ACCOUNT_OBJECTS_SEED: AccountObject[] = [
  ...SUPPLIERS_SEED,
  ...CUSTOMERS_SEED,
  ...EMPLOYEES_SEED,
  FORMER_EMPLOYEE,
];

export const WAREHOUSES_SEED: Warehouse[] = [
  { id: 'wh-01', code: 'KHO01', name: 'Kho mẫu A', inventoryAccount: '1561', address: 'Địa chỉ kho mẫu A', isActive: true },
  { id: 'wh-02', code: 'KHO02', name: 'Kho mẫu B', inventoryAccount: '1561', address: 'Địa chỉ kho mẫu B', isActive: true },
  { id: 'wh-03', code: 'KHO03', name: 'Kho mẫu C', inventoryAccount: '1561', address: '', isActive: true },
];

type SeedCategory = [code: string, name: string, children?: SeedCategory[]];

/** Nhóm vật tư mẫu, một phần chép từ ảnh MISA. */
const CATEGORY_TREE: SeedCategory[] = [
  ['75462', 'PHA CHE DO UONG'],
  [
    'BANH KEO',
    'BANH KEO',
    [
      ['BANH KEO BRAND', 'BANH KEO nhan hieu'],
      ['BANH KEO DONG LANH', 'BANH KEO DONG LANH'],
      ['BANH KEO NK', 'BANH KEO NK'],
      ['BANH KEO TRANG TRI', 'BANH KEO TRANG TRI'],
      ['BANH KEO VN', 'BANH KEO VIET NAM'],
      ['BANH TUOI HANG NGAY', 'BANH TUOI HANG NGAY'],
      ['BIM BIM SNACK', 'BIM BIM SNACK'],
      ['KEM BANH KEM', 'KEM BANH KEM'],
      ['KEO CAO SU GUM', 'KEO CAO SU'],
      ['MUT OMAI', 'MUT OMAI TRAI CAY CHE BIEN'],
      ['NGU COC AN LIEN', 'NGU COC AN LIEN'],
      ['NTP', 'NTP'],
      ['TRAI CAY SAY AN LIEN', 'TRAI CAY HAT SAY AN LIEN'],
    ],
  ],
  [
    'BAO BI',
    'BAO BI',
    [
      ['BAO BI GIAY', 'BAO BI GIAY'],
      ['BAO BI HOP XOP', 'BAO BI HOP XOP'],
    ],
  ],
  [
    'BO SUA SAN PHAM',
    'BO SUA SAN PHAM',
    [
      ['BO BUTTER', 'BO BUTTER'],
      ['KEM TUOI CHE BIEN', 'KEM TUOI CHE BIEN'],
      ['MERCI', 'TP MERCI'],
      ['PHOMAI', 'PHOMAI'],
      ['SUA CHE BIEN', 'SUA KET HOP VOI THUC PHAM'],
      ['SUA CHUA', 'SUA CHUA UONG'],
      ['SUA MILK', 'SUA MILK'],
      ['VINAMILK', 'VINAMILK'],
    ],
  ],
  [
    'BRAND SUPLY',
    'BRAND SUPLY NHÃN HIỆU',
    [
      ['CAMPAGNA', 'CAMPAGNA'],
      ['CHINA FOOD', 'THUC PHAM TRUNG QUOC'],
      ['DSHINING', 'DSHINING'],
      ['FOBE', 'FOBE'],
      ['INDIAN FOOD', 'THUC PHAM AN DO'],
      ['JAPAN FOOD', 'THUC PHAM NHAT BAN'],
      ['JAPAN HANG NHAT', 'HANG HOA NHAT BAN'],
      ['JINHYUN', 'JINHYUN HAN QUOC'],
      ['KOREAN FOOD', 'HAN QUOC KOREAN FOOD'],
      ['MALAY FOOD', 'THỰC PHẨM MALAY'],
      ['THAI LAN FOOD', 'THUC PHAM THÁI'],
    ],
  ],
  ['BOT LAM BANH', 'BOT LAM BANH'],
  ['CA PHE COFFE', 'CA PHE COFFE'],
  ['GAO', 'GAO'],
  ['GIA VI SAUCE', 'GIA VI SAUCE'],
  ['HAI SAN DONG LANH', 'HAI SAN DONG LANH'],
  ['HUONG LIEU MUI', 'HUONG LIEU MUI'],
  ['TAI SAN', 'TAI SAN'],
  ['THIT HEO', 'THIT HEO'],
  ['THUC PHAM TUOI', 'THUC PHAM TUOI'],
];

function flattenCategories(nodes: SeedCategory[], parentId: string | null): ItemCategory[] {
  return nodes.flatMap(([code, name, children = []], i) => {
    const id = `${parentId ?? 'ic'}-${i + 1}`;
    return [{ id, code, name, parentId, isActive: true }, ...flattenCategories(children, id)];
  });
}

export const ITEM_CATEGORIES_SEED: ItemCategory[] = flattenCategories(CATEGORY_TREE, null);

/** Chép phần nhìn thấy trong ảnh MISA (MISA có 73 đơn vị); "Kg", "Chai" viết hoa cho khớp dữ liệu mẫu. */
const UNIT_NAMES: [name: string, description?: string][] = [
  ['banh'], ['Bánh'], ['Bao'], ['Bìa'], ['Bịch'], ['Bình'], ['Bó'], ['Bộ'], ['bông'], ['Cái'], ['Can'],
  ['Cành'], ['Cây'], ['Chai'], ['Chiếc'], ['Chuyến'], ['cm', 'Xentimét'], ['Cốc'], ['Con'], ['Cuốn'],
  ['Cuộn'], ['Điếu'], ['dm', 'Đêximét'], ['đôi'], ['g', 'Gam'], ['gam'], ['Giờ'], ['goi'], ['Gói'], ['gr'],
  ['Hộp'], ['Hũ'], ['Két'], ['Kg', 'Kilôgam'], ['Khay', 'Khay'], ['Khối'], ['Kwh', 'Kilôoát/giờ'], ['Lon'],
  ['Lọ'], ['Lốc'], ['Thùng'], ['Túi'], ['Vỉ'],
];

export const UNITS_SEED: Unit[] = UNIT_NAMES.map(([name, description = ''], i) => ({
  id: `un-${i + 1}`,
  name,
  description,
  isActive: true,
}));

const department = (id: string, code: string, name: string, parentId: string | null, level = 'Phòng ban'): Department => ({
  id,
  code,
  name,
  parentId,
  level,
  salaryExpenseAccount: '',
  isActive: true,
});

/** Đơn vị mẫu, một phần theo ô chọn "Đơn vị" trong ảnh MISA. */
export const DEPARTMENTS_SEED: Department[] = [
  department('dp-1', 'FL', 'FoodlandJSC', null, 'Công ty'),
  department('dp-2', 'CARRY', 'Tổ vận chuyển', 'dp-1'),
  department('dp-3', 'KD', 'Kho đông', 'dp-1'),
  department('dp-4', 'KD01', 'Kho đông', 'dp-3'),
  department('dp-5', 'KD02', 'Kho mát', 'dp-3'),
  department('dp-6', 'KDM01', 'Kho đông mới', 'dp-3'),
  department('dp-7', 'KDM02', 'Kho mát mới', 'dp-3'),
  department('dp-8', 'KHO', 'Kho ngoài', 'dp-1'),
  department('dp-9', 'VP01', 'Văn phòng bán', 'dp-1'),
];
