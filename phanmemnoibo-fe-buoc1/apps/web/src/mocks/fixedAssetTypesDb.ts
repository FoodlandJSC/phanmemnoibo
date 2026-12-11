import type { FixedAssetType } from '@foodland/shared';
import { assertParent, assertUniqueCode, createCatalogDb, hasChildren } from './catalogFactory';

/** Mỗi dòng: mã, tên, mã loại cha, TK nguyên giá, TK khấu hao. Danh sách ngầm định theo ảnh MISA. */
const TYPES: [string, string, string | null, string, string][] = [
  ['10', 'Tài sản cố định hữu hình', null, '', ''],
  ['11', 'Nhà cửa, vật kiến trúc', '10', '2111', '2141'],
  ['12', 'Máy móc, thiết bị', '10', '2112', '2141'],
  ['13', 'Phương tiện vận tải, truyền dẫn', '10', '2113', '2141'],
  ['14', 'Thiết bị, dụng cụ quản lý', '10', '2114', '2141'],
  ['15', 'Vườn cây lâu năm, súc vật làm việc và cho sản phẩm', '10', '2115', '2141'],
  // Ảnh bị cắt ở "giao cho các...", phần sau viết theo tên chuẩn.
  ['16', 'Các TSCĐ là kết cấu hạ tầng, có giá trị lớn do Nhà nước ĐTXD từ NSNN giao cho các tổ chức kinh tế quản lý, khai thác, sử dụng', '10', '', ''],
  ['17', 'Tài sản cố định khác', '10', '2118', '2141'],
  ['20', 'Tài sản cố định vô hình', null, '', ''],
  ['21', 'Quyền sử dụng đất', '20', '2131', '2143'],
  ['22', 'Quyền phát hành', '20', '2132', '2143'],
  ['23', 'Bản quyền, bằng sáng chế', '20', '2133', '2143'],
  ['24', 'Nhãn hiệu hàng hóa', '20', '2134', '2143'],
  ['25', 'Phần mềm máy vi tính', '20', '2135', '2143'],
  ['26', 'Giấy phép và giấy phép nhượng quyền', '20', '2136', '2143'],
  ['27', 'Tài sản cố định vô hình khác', '20', '2138', '2143'],
];

const seed: FixedAssetType[] = TYPES.map(([code, name, parent, assetAccount, depreciationAccount]) => ({
  id: `fat-${code}`,
  code,
  name,
  parentId: parent ? `fat-${parent}` : null,
  assetAccount,
  depreciationAccount,
  description: '',
  isActive: true,
}));

export const fixedAssetTypesDb = createCatalogDb<FixedAssetType>('fat', seed, {
  check: (input, others, exceptId) => {
    assertUniqueCode(input.code, others);
    if (!input.name.trim()) throw new Error('Nhập tên.');
    assertParent(input.parentId, others, exceptId);
  },
  blocked: hasChildren,
});

export const assetTypesUseAccount = (accountNo: string) =>
  fixedAssetTypesDb.all().some((t) => t.assetAccount === accountNo || t.depreciationAccount === accountNo);

export function renameAssetTypeAccount(from: string, to: string) {
  for (const type of fixedAssetTypesDb.all()) {
    if (type.assetAccount === from) type.assetAccount = to;
    if (type.depreciationAccount === from) type.depreciationAccount = to;
  }
}
