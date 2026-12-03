import type { ID, ISODate } from './common';

/** Giá trị ô "Tính chất". */
export type ItemType = 'goods' | 'product' | 'service' | 'description';

export const ITEM_TYPE_LABELS: Record<ItemType, string> = {
  goods: 'Vật tư hàng hóa',
  product: 'Thành phẩm',
  service: 'Dịch vụ',
  description: 'Chỉ là diễn giải',
};

/** Đơn vị tính. Vật tư và chứng từ lưu thẳng tên đơn vị. */
export interface Unit {
  id: ID;
  name: string;
  description: string;
  /** false = "Ngừng theo dõi". */
  isActive: boolean;
}

export type UnitInput = Omit<Unit, 'id'>;

/** Đơn vị chuyển đổi: 1 `unit` = `rate` (nhân hoặc chia) đơn vị chính. */
export interface UnitConversion {
  id: ID;
  unit: string;
  rate: number | null;
  operator: '*' | '/';
  salePrice1: number;
  salePrice2: number;
  salePrice3: number;
  fixedSalePrice: number;
}

/** Loại tiền theo danh sách tĩnh trong SQL v9. */
export const CURRENCIES = ['VND', 'USD', 'EUR', 'CNY', 'JPY'];

/** Một đơn giá mua cố định theo loại tiền và đơn vị tính (`item_price`, PURCHASE_FIXED). */
export interface PurchasePrice {
  id: ID;
  currencyCode: string;
  unit: string;
  price: number;
}

/** Một bậc chiết khấu theo số lượng. */
export interface DiscountTier {
  id: ID;
  fromQuantity: number | null;
  toQuantity: number | null;
  rate: number | null;
}

export interface SpecCode {
  /** "Mã quy cách 1", "2"... */
  index: number;
  enabled: boolean;
  label: string;
  allowDuplicate: boolean;
}

/**
 * Vật tư hàng hóa, theo form MISA. Một số trường chưa có cột trong SQL v9, xem docs/HANDOVER.md.
 */
export interface Item {
  id: ID;
  code: string;
  name: string;
  type: ItemType;
  categoryCodes: string[];
  description: string;
  /** ĐVT chính. */
  unit: string;
  warrantyPeriod: string;
  minStock: number;
  origin: string;
  purchaseDescription: string;
  saleDescription: string;
  /* Tab Ngầm định */
  warehouseCode: string | null;
  inventoryAccount: string;
  revenueAccount: string;
  discountAccount: string;
  allowanceAccount: string;
  returnAccount: string;
  expenseAccount: string;
  /** Tỷ lệ CK mua hàng (%). */
  purchaseDiscountRate: number;
  /** Đơn giá mua cố định (chưa thuế), VND theo ĐVT chính. */
  purchasePrice: number;
  /** Đơn giá mua cố định theo loại tiền hoặc đơn vị khác. */
  otherPurchasePrices: PurchasePrice[];
  salePrice1: number;
  salePrice2: number;
  salePrice3: number;
  fixedSalePrice: number;
  priceIncludesTax: boolean;
  /** Thuế suất GTGT, đơn vị %; null = chưa chọn. */
  vatRate: number | null;
  importTaxRate: number;
  exportTaxRate: number;
  exciseGroup: string;
  /* Tab Chiết khấu */
  hasDiscount: boolean;
  discountTiers: DiscountTier[];
  unitConversions: UnitConversion[];
  /* Tab Mã quy cách */
  trackSpec: boolean;
  specCodes: SpecCode[];
  /* Tab Đặc tính, hình ảnh */
  features: string;
  /** Ảnh dạng data URL (backend thật sẽ lưu file). */
  image: string;
  /** false = "Ngừng theo dõi". */
  isActive: boolean;
}

export type ItemInput = Omit<Item, 'id'>;

/** Dòng danh sách: kèm số liệu do kho và mua hàng tính ra, không nhập tay. */
export type ItemRow = Item & { stockQuantity: number; stockValue: number; lastPurchasePrice: number };

export function createEmptyItem(): ItemInput {
  return {
    code: '',
    name: '',
    type: 'goods',
    categoryCodes: [],
    description: '',
    unit: '',
    warrantyPeriod: '',
    minStock: 0,
    origin: '',
    purchaseDescription: '',
    saleDescription: '',
    warehouseCode: null,
    inventoryAccount: '',
    // Tài khoản ngầm định theo ảnh form MISA.
    revenueAccount: '5111',
    discountAccount: '5211',
    allowanceAccount: '5213',
    returnAccount: '5212',
    expenseAccount: '632',
    purchaseDiscountRate: 0,
    purchasePrice: 0,
    otherPurchasePrices: [],
    salePrice1: 0,
    salePrice2: 0,
    salePrice3: 0,
    fixedSalePrice: 0,
    priceIncludesTax: false,
    vatRate: null,
    importTaxRate: 0,
    exportTaxRate: 0,
    exciseGroup: '',
    hasDiscount: false,
    discountTiers: [],
    unitConversions: [],
    trackSpec: false,
    // [GIẢ ĐỊNH] 5 mã quy cách (ảnh thấy 5 dòng, còn thanh cuộn).
    specCodes: [1, 2, 3, 4, 5].map((index) => ({ index, enabled: false, label: '', allowDuplicate: false })),
    features: '',
    image: '',
    isActive: true,
  };
}

/**
 * Nhóm vật tư, hàng hóa, dịch vụ. Vật tư giữ mã nhóm trong `categoryCodes`.
 * SQL v9 chưa có bảng cho nhóm, xem docs/HANDOVER.md.
 */
export interface ItemCategory {
  id: ID;
  code: string;
  name: string;
  parentId: ID | null;
  isActive: boolean;
}

/** `memberIds`: vật tư được chọn vào nhóm. */
export type ItemCategoryInput = Omit<ItemCategory, 'id'> & { memberIds: ID[] };

export interface BankAccount {
  id: ID;
  accountNumber: string;
  bankName: string;
  branch: string;
  province: string;
}

export interface DeliveryPlace {
  id: ID;
  address: string;
}

/** Vai trò đang thao tác: danh mục Khách hàng hoặc Nhà cung cấp. */
export type PartnerRole = 'customer' | 'vendor';

/**
 * Đối tượng (khách hàng, nhà cung cấp), theo form MISA. Trong CSDL là một bảng `account_object`,
 * một đối tượng có thể vừa là khách hàng vừa là nhà cung cấp.
 * Một số trường chưa có cột trong SQL v9, xem docs/HANDOVER.md.
 */
export interface AccountObject {
  id: ID;
  code: string;
  name: string;
  isOrganization: boolean;
  isCustomer: boolean;
  isVendor: boolean;
  /** false = "Ngừng theo dõi" (áp dụng cho cả hai vai trò). */
  isActive: boolean;
  address: string;
  taxCode: string;
  /** Tổ chức: Điện thoại. Cá nhân: ĐT di động. */
  phone: string;
  description: string;
  groupCodes: string[];
  fax: string;
  email: string;
  website: string;
  paymentTerm: string | null;
  creditDays: number | null;
  maxDebtAmount: number;
  /** NV mua hàng (khi là nhà cung cấp). */
  buyerId: ID | null;
  /** NV bán hàng (khi là khách hàng). */
  salesPersonId: ID | null;
  /* Cá nhân */
  salutation: string;
  landline: string;
  idCardNo: string;
  idIssueDate: ISODate | null;
  idIssuePlace: string;
  /* Vị trí địa lý */
  country: string;
  province: string;
  ward: string;
  /* Thông tin liên hệ (tổ chức) */
  contactSalutation: string;
  contactName: string;
  contactTitle: string;
  contactMobile: string;
  contactOtherMobile: string;
  contactLandline: string;
  contactEmail: string;
  contactAddress: string;
  legalRepresentative: string;
  /* Thông tin người nhận hóa đơn (khách hàng tổ chức) */
  invoiceRecipientName: string;
  invoiceRecipientPhone: string;
  invoiceRecipientAddress: string;
  invoiceRecipientEmail: string;
  bankAccounts: BankAccount[];
  deliveryPlaces: DeliveryPlace[];
}

export type AccountObjectInput = Omit<AccountObject, 'id'>;

export function createEmptyAccountObject(role: PartnerRole): AccountObjectInput {
  return {
    code: '',
    name: '',
    isOrganization: true,
    isCustomer: role === 'customer',
    isVendor: role === 'vendor',
    isActive: true,
    address: '',
    taxCode: '',
    phone: '',
    description: '',
    groupCodes: [],
    fax: '',
    email: '',
    website: '',
    paymentTerm: null,
    creditDays: null,
    maxDebtAmount: 0,
    buyerId: null,
    salesPersonId: null,
    salutation: '',
    landline: '',
    idCardNo: '',
    idIssueDate: null,
    idIssuePlace: '',
    country: 'Việt Nam',
    province: '',
    ward: '',
    contactSalutation: '',
    contactName: '',
    contactTitle: '',
    contactMobile: '',
    contactOtherMobile: '',
    contactLandline: '',
    contactEmail: '',
    contactAddress: '',
    legalRepresentative: '',
    invoiceRecipientName: '',
    invoiceRecipientPhone: '',
    invoiceRecipientAddress: '',
    invoiceRecipientEmail: '',
    bankAccounts: [],
    deliveryPlaces: [],
  };
}

/**
 * Nhóm khách hàng, nhà cung cấp, theo màn danh mục của MISA. Đối tượng giữ mã nhóm trong `groupCodes`.
 * SQL v9 chưa có bảng cho nhóm (đang coi là danh sách tĩnh), xem docs/HANDOVER.md.
 */
export interface PartnerGroup {
  id: ID;
  code: string;
  name: string;
  description: string;
  /** Nhóm cha (ô "Thuộc"); null = nhóm gốc. */
  parentId: ID | null;
  /** false = "Ngừng theo dõi". */
  isActive: boolean;
}

/** `memberIds`: khách hàng, nhà cung cấp được chọn vào nhóm. */
export type PartnerGroupInput = Omit<PartnerGroup, 'id'> & { memberIds: ID[] };

/** Đối tượng có thể đưa vào nhóm. */
export type Partner = Pick<AccountObject, 'id' | 'code' | 'name' | 'address' | 'taxCode' | 'phone' | 'groupCodes'>;

export type Tree<T> = T & { children?: Tree<T>[] };
export type PartnerGroupTree = Tree<PartnerGroup>;

/** Một dòng của cây đã trải phẳng để hiển thị trên lưới hoặc ô chọn. */
export type TreeNode<T> = T & { depth: number; hasChildren: boolean };
export type PartnerGroupNode = TreeNode<PartnerGroup>;

type Grouped = { id: ID; code: string; parentId: ID | null };

/** Dựng cây nhóm, anh em xếp theo mã. */
export function buildGroupTree<T extends Grouped>(groups: T[], parentId: ID | null = null): Tree<T>[] {
  return groups
    .filter((g) => g.parentId === parentId)
    .sort((a, b) => a.code.localeCompare(b.code, 'vi'))
    .map((g) => {
      const children = buildGroupTree(groups, g.id);
      return children.length > 0 ? { ...g, children } : { ...g };
    });
}

export function flattenGroupTree<T extends Grouped>(tree: Tree<T>[], depth = 0): TreeNode<T>[] {
  return tree.flatMap((node) => {
    const { children, ...rest } = node;
    return [
      { ...(rest as unknown as T), depth, hasChildren: Boolean(children) },
      ...flattenGroupTree<T>(children ?? [], depth + 1),
    ];
  });
}

/** Mã của nhóm được chọn và mọi nhóm con cháu (để lọc danh sách theo nhóm). */
export function codesInGroup<T extends Grouped>(groups: T[], code: string): Set<string> {
  const codes = new Set([code]);
  const root = groups.find((g) => g.code === code);
  if (root) {
    for (const node of flattenGroupTree(buildGroupTree(groups, root.id))) codes.add(node.code);
  }
  return codes;
}

/** Nhân viên (bản rút gọn). Cột hiển thị theo ô chọn "NV mua hàng" của MISA. */
export interface Employee {
  id: ID;
  code: string;
  name: string;
  department: string;
  mobile: string;
}

/** Kho (bản rút gọn dùng cho bản mẫu FE). */
export interface Warehouse {
  id: ID;
  code: string;
  name: string;
}

export interface PaymentTerm {
  code: string;
  name: string;
  /** Số ngày được nợ tự điền khi chọn điều khoản; null = để người dùng nhập. */
  creditDays: number | null;
}

/**
 * Điều khoản thanh toán: danh sách tĩnh do FE giữ (không có bảng).
 * Mã và tên theo ảnh MISA; mục "TM" sau DK008 theo người dùng cho biết (03/12/2026).
 * [GIẢ ĐỊNH] Số ngày được nợ suy từ tên điều khoản ("gối đầu" để trống).
 */
export const PAYMENT_TERMS: PaymentTerm[] = [
  { code: 'DK001', name: 'Thanh toán ngay', creditDays: 0 },
  { code: 'DK002', name: 'Thanh toán gối đầu', creditDays: null },
  { code: 'DK003', name: 'Thanh toán sau 7 ngày', creditDays: 7 },
  { code: 'DK004', name: 'Thanh toán sau 15 ngày', creditDays: 15 },
  { code: 'DK005', name: 'Thanh toán 30 ngày', creditDays: 30 },
  { code: 'DK006', name: 'Thanh toán sau 45 ngày', creditDays: 45 },
  { code: 'DK007', name: 'Thanh toán sau 60 ngày', creditDays: 60 },
  { code: 'DK008', name: 'Thanh toán sau 90 ngày', creditDays: 90 },
  { code: 'TM', name: 'TM', creditDays: null },
];
