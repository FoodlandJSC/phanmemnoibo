import type { Bank, CompanyBankAccount, ExpenseItem } from '@foodland/shared';

/** Tên các ngân hàng trong ảnh danh mục (thông tin công khai). Logo để trống, người dùng tự chọn ảnh. */
const BANKS: [string, string][] = [
  ['ABBank', 'Ngân hàng TMCP An Bình'],
  ['ACB', 'Ngân hàng TMCP Á Châu'],
  ['Agribank', 'Ngân hàng Nông nghiệp và Phát triển Nông thôn Việt Nam'],
  ['ANZVL', 'Ngân hàng TNHH một thành viên ANZ (Việt Nam)'],
  ['BIDV', 'Ngân hàng TMCP Đầu tư và Phát triển Việt Nam'],
  ['CB', 'Ngân hàng TM TNHH MTV Xây dựng Việt Nam'],
  ['DongA Bank', 'Ngân hàng TMCP Đông Á'],
  ['Eximbank', 'Ngân hàng TMCP Xuất nhập khẩu Việt Nam'],
  ['GPBank', 'Ngân hàng TM TNHH MTV Dầu khí Toàn Cầu'],
  ['HDBank', 'Ngân hàng TMCP Phát triển TP. Hồ Chí Minh'],
  ['IVB', 'Ngân hàng TNHH Indovina'],
  ['LienVietPostBank', 'Ngân hàng Bưu điện Liên Việt'],
  ['MB', 'Ngân hàng TMCP Quân đội'],
  ['MHB', 'Ngân hàng Phát triển nhà ĐBSCL'],
  ['MSB', 'Ngân hàng TMCP Hàng hải Việt Nam'],
  ['Nam A Bank', 'Ngân hàng TMCP Nam Á'],
  ['OCB', 'Ngân hàng TMCP Phương Đông'],
  ['Ocean Bank', 'Ngân hàng Thương mại TNHH một thành viên Đại Dương'],
  ['PG Bank', 'Ngân hàng TMCP Xăng dầu Petrolimex'],
  ['Sacombank', 'Ngân hàng TMCP Sài Gòn Thương Tín'],
  ['Techcombank', 'Ngân hàng TMCP Kỹ thương Việt Nam'],
  ['Vietcombank', 'Ngân hàng TMCP Ngoại thương Việt Nam'],
  ['VIB', 'Ngân hàng TMCP Quốc tế Việt Nam'],
  ['VPBank', 'Ngân hàng TMCP Việt Nam Thịnh Vượng'],
];

export const banksSeed = (): Bank[] =>
  BANKS.map(([shortName, fullName], i) => ({ id: `bk-${i + 1}`, shortName, fullName, nameEn: '', headOfficeAddress: '', description: '', logo: '', isActive: true }));

const account = (id: string, accountNumber: string, shortName: string, branch: string, province: string): CompanyBankAccount => {
  const bank = banksSeed().find((b) => b.shortName === shortName)!;
  return { id, accountNumber, bankId: bank.id, bankName: bank.fullName, branch, province, branchAddress: '', holder: 'FoodlandJSC (mẫu)', defaultFor: '', description: '', isActive: true };
};

/** Tài khoản ngân hàng mẫu (số giả, không phải của công ty). */
export const bankAccountsSeed = (): CompanyBankAccount[] => [
  account('ba-1', '000111222301', 'MB', 'Chi nhánh Hà Nội', 'Hà Nội'),
  account('ba-2', '000111222302', 'MB', 'Chi nhánh Cầu Giấy', 'Hà Nội'),
  account('ba-3', '000333444501', 'Techcombank', 'Chi nhánh Thăng Long', 'Hà Nội'),
];

type Item = [code: string, name: string, parent: string | null];
const ITEMS: Item[] = [
  ['CP001', 'Chi phí bán hàng', null],
  ['CP0011', 'Sửa chữa, bảo dưỡng', 'CP001'],
  ['CP0012', 'Văn phòng phẩm', 'CP001'],
  ['CP0013', 'Cước gửi hàng', 'CP001'],
  ['CP0017', 'Điện thoại, fax', 'CP001'],
  ['CP0018', 'Kho bãi, vệ sinh', 'CP001'],
  ['CP002', 'Chi phí quản lý', null],
  ['CP0021', 'Tiền điện, internet', 'CP002'],
  ['CP0022', 'Tiếp khách, tài trợ', 'CP002'],
  ['CP0023', 'Xăng xe', 'CP002'],
  ['CP0026', 'Vật liệu, công cụ dụng cụ', 'CP002'],
  ['CP003', 'Chi phí tài chính', null],
  ['CP0031', 'Lãi vay ngân hàng', 'CP003'],
];

/** Khoản mục chi phí mẫu; tài khoản và khoản mục thật người dùng tự nhập. */
export const expenseItemsSeed = (): ExpenseItem[] =>
  ITEMS.map(([code, name, parent]) => ({ id: `ei-${code}`, code, name, parentId: parent ? `ei-${parent}` : null, description: '', isActive: true }));
