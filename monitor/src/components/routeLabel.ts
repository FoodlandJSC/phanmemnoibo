/** Đổi "POST /api/sales-vouchers" thành câu người giám sát đọc được. */
const AREA: [string, string][] = [
  ['auth/login', 'đăng nhập'], ['auth/logout', 'đăng xuất'], ['auth/session', 'mở phần mềm'],
  ['sales-vouchers/available-lots', 'lô còn tồn'], ['sales-vouchers/customer-prices', 'giá đã bán cho khách'], ['sales-vouchers/next-numbers', 'số chứng từ bán'],
  ['sales-vouchers', 'chứng từ bán'], ['sales-orders', 'đơn đặt hàng'], ['sales-returns', 'hàng bán trả lại'], ['quotations', 'báo giá'],
  ['purchase-orders', 'đơn mua hàng'], ['purchase-vouchers', 'chứng từ mua'], ['purchase-returns', 'trả lại hàng mua'],
  ['stock-vouchers', 'nhập, xuất kho'], ['stock', 'tồn kho'], ['delivery', 'giao nhận'], ['waiting', 'chờ hàng về'],
  ['debts', 'công nợ'], ['cash', 'quỹ, ngân hàng'], ['reports', 'báo cáo'], ['sales-stats', 'thống kê bán hàng'], ['dashboard', 'bàn làm việc'],
  ['objects', 'khách hàng, nhà cung cấp'], ['items', 'hàng hóa'], ['warehouses', 'kho'], ['users', 'người dùng'], ['references', 'chứng từ tham chiếu'],
];
const READ_BY_POST = /\/(reports|sales-stats|dashboard)/;

export function routeLabel(method: string, route: string) {
  const path = route.replace(/^\/api\//, '');
  const found = AREA.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`));
  const name = found?.[1] ?? path;
  if (path.startsWith('auth/')) return name[0]!.toUpperCase() + name.slice(1);
  const verb = READ_BY_POST.test(route) || method === 'GET' ? (path.endsWith(':id') ? 'Mở' : 'Xem') : method === 'DELETE' ? 'Xóa' : method === 'PUT' ? 'Sửa' : 'Lưu';
  return `${verb} ${name}`;
}
