/**
 * Cột của file nhập Excel. `header` là tên cột trong file mẫu; `aliases` nhận thêm tiêu đề của file xuất từ
 * phần mềm này và từ MISA, để dùng lại được mà không phải đổi tên cột. So tiêu đề không phân biệt hoa thường.
 */
import type { ImportEntity } from '@foodland/shared';

export interface ImportField {
  key: string;
  header: string;
  aliases?: string[];
}

export interface ImportSpec {
  title: string;
  fileName: string;
  fields: ImportField[];
  /** Ghi chú dưới ô chọn file. */
  hint: string;
}

const f = (key: string, header: string, ...aliases: string[]): ImportField => ({ key, header, aliases });

const partnerFields = (noun: 'khách hàng' | 'nhà cung cấp', short: string): ImportField[] => [
  f('code', `Mã ${noun}`, 'mã', `mã ${short}`, 'mã đối tượng'),
  f('name', `Tên ${noun}`, 'tên', `tên ${short}`, 'tên đối tượng'),
  f('address', 'Địa chỉ'),
  f('groups', 'Nhóm KH, NCC', 'nhóm kh,ncc', `nhóm ${noun}`, 'nhóm'),
  f('taxCode', 'Mã số thuế', 'mst'),
  f('phone', 'Điện thoại'),
  f('contactName', 'Người liên hệ', 'họ và tên nlh'),
  f('contactTitle', 'Chức danh', 'chức danh nlh'),
  f('contactMobile', 'ĐT di động người liên hệ', 'đt di động nlh', 'điện thoại di động'),
  f('contactEmail', 'Email người liên hệ', 'email nlh'),
  f('email', 'Email'),
  f('website', 'Website'),
  f('fax', 'Fax'),
  f('region', 'Vùng miền'),
  f('province', 'Tỉnh/TP', 'tỉnh/thành phố'),
  f('creditDays', 'Số ngày được nợ'),
  f('maxDebtAmount', 'Số nợ tối đa'),
  f('bankAccountNumber', 'Số tài khoản'),
  f('bankName', 'Tên ngân hàng'),
  f('bankBranch', 'Chi nhánh', 'chi nhánh tài khoản ngân hàng'),
  f('description', 'Diễn giải'),
  f('individual', 'Là tổ chức/cá nhân'),
  noun === 'khách hàng' ? f('isVendor', 'Là nhà cung cấp') : f('isCustomer', 'Là khách hàng'),
  f('inactive', 'Ngừng theo dõi'),
];

const ITEM_FIELDS: ImportField[] = [
  f('code', 'Mã', 'mã hàng', 'mã vật tư', 'mã vthh'),
  f('name', 'Tên', 'tên hàng', 'tên vật tư'),
  f('type', 'Tính chất'),
  f('groups', 'Nhóm VTHH'),
  f('unit', 'ĐVT chính', 'đơn vị tính chính'),
  f('warehouse', 'Kho ngầm định'),
  f('salePrice1', 'Đơn giá bán 1'),
  f('salePrice2', 'Đơn giá bán 2'),
  f('salePrice3', 'Đơn giá bán 3'),
  f('fixedSalePrice', 'Đơn giá cố định', 'giá bán cố định'),
  f('purchasePrice', 'Đơn giá mua cố định'),
  f('vatRate', 'Thuế suất GTGT'),
  f('priceIncludesTax', 'Là đơn giá sau thuế'),
  f('minStock', 'Số lượng tồn tối thiểu'),
  f('warrantyPeriod', 'Thời hạn BH'),
  f('origin', 'Nguồn gốc'),
  f('description', 'Mô tả'),
  f('purchaseDescription', 'Diễn giải khi mua'),
  f('saleDescription', 'Diễn giải khi bán'),
  f('features', 'Đặc tính'),
  f('inventoryAccount', 'Tài khoản kho', 'tk kho'),
  f('expenseAccount', 'TK chi phí'),
  f('revenueAccount', 'TK doanh thu'),
  f('discountAccount', 'TK chiết khấu'),
  f('allowanceAccount', 'TK giảm giá'),
  f('returnAccount', 'TK trả lại'),
  f('purchaseDiscountRate', 'Tỷ lệ CKMH'),
  f('importTaxRate', 'Thuế suất thuế NK'),
  f('exportTaxRate', 'Thuế suất thuế XK'),
  f('exciseGroup', 'Nhóm HHDV chịu thuế TTĐB'),
  f('inactive', 'Ngừng theo dõi'),
  // Khối đơn vị chuyển đổi: tiêu đề giá trùng khối trên, cột xuất hiện lần hai được hiểu là giá theo đơn vị này.
  f('convUnit', 'Đơn vị chuyển đổi'),
  f('convRate', 'Tỷ lệ chuyển đổi về đơn vị chính', 'tỷ lệ chuyển đổi về đvt chính', 'tỷ lệ chuyển đổi'),
  f('convOperator', 'Phép tính', 'phép tính chuyển đổi'),
  f('convSalePrice1', 'Đơn giá bán 1'),
  f('convSalePrice2', 'Đơn giá bán 2'),
  f('convSalePrice3', 'Đơn giá bán 3'),
  f('convFixedSalePrice', 'Đơn giá cố định'),
];

const STOCK_FIELDS: ImportField[] = [
  f('warehouse', 'Mã kho', 'tên kho', 'kho', 'kho nhập'),
  f('code', 'Mã hàng', 'mã', 'mã vật tư'),
  f('name', 'Tên hàng'),
  f('unit', 'ĐVT', 'đơn vị tính'),
  f('quantity', 'Số lượng', 'số lượng tồn', 'cuối kỳ - số lượng'),
  f('unitPrice', 'Đơn giá', 'đơn giá (chưa thuế)'),
  f('value', 'Giá trị tồn', 'giá trị', 'cuối kỳ - giá trị', 'giá trị chưa thuế'),
  f('vatRate', 'Thuế suất GTGT', '% gtgt', 'thuế suất'),
  f('lotNo', 'Số lô'),
  f('expiryDate', 'Hạn sử dụng', 'hạn dùng', 'hsd'),
  f('receiptDate', 'Ngày nhập kho'),
  f('receiptNo', 'Số phiếu nhập'),
];

export const IMPORT_SPECS: Record<ImportEntity, ImportSpec> = {
  customers: { title: 'Nhập khách hàng từ Excel', fileName: 'mau-nhap-khach-hang', fields: partnerFields('khách hàng', 'kh'), hint: 'Bắt buộc: mã và tên. Nhóm chưa có sẽ được tạo; nhiều nhóm ngăn bằng dấu chấm phẩy.' },
  vendors: { title: 'Nhập nhà cung cấp từ Excel', fileName: 'mau-nhap-nha-cung-cap', fields: partnerFields('nhà cung cấp', 'ncc'), hint: 'Bắt buộc: mã và tên. Mã trùng với khách hàng thì đối tượng đó có thêm vai trò nhà cung cấp.' },
  items: { title: 'Nhập vật tư, hàng hóa từ Excel', fileName: 'mau-nhap-vat-tu', fields: ITEM_FIELDS, hint: 'Bắt buộc: mã, tên, ĐVT chính. Đơn vị, nhóm, kho chưa có sẽ được tạo. Thêm đơn vị chuyển đổi thứ hai: dòng kế tiếp để trống mã.' },
  'opening-stock': { title: 'Nhập tồn kho đầu kỳ từ Excel', fileName: 'mau-nhap-ton-dau-ky', fields: STOCK_FIELDS, hint: 'Mã hàng và kho phải có sẵn trong danh mục (kho so theo mã hoặc tên). Dùng được file "Tổng hợp tồn kho" của MISA: lấy số Cuối kỳ. Thuế GTGT lấy theo cột thuế suất trong file, không có thì theo mặt hàng.' },
};
