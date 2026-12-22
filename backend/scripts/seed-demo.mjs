// Tạo dữ liệu thử (hư cấu) qua API của backend đang chạy, để mọi quy tắc nghiệp vụ (lô, giá vốn, sổ cái, công nợ)
// chạy đúng như khi người dùng tự nhập.
//
//   pnpm db:seed:demo                      (backend đang chạy ở http://localhost:3000)
//   BACKEND_URL=... SEED_EMAIL=... SEED_PASSWORD=... pnpm db:seed:demo
//
// Chỉ chạy trên CSDL chưa có đối tượng (khách hàng, nhà cung cấp, nhân viên).

const BASE = `${(process.env.BACKEND_URL ?? 'http://localhost:3000').replace(/\/$/, '')}/api`;
const EMAIL = process.env.SEED_EMAIL ?? 'admin@example.com';
const PASSWORD = process.env.SEED_PASSWORD ?? 'Foodland@123';
let cookie = '';

async function call(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text}`);
  return text ? JSON.parse(text) : undefined;
}
const get = (path) => call('GET', path);
const post = (path, body) => call('POST', path, body);
const put = (path, body) => call('PUT', path, body);

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Ngày cách hôm nay `back` ngày. */
const day = (back) => {
  const d = new Date();
  d.setDate(d.getDate() - back);
  return iso(d);
};
const openingDate = `${new Date().getFullYear() - 1}-12-31`;

let state = 20261215;
const random = () => {
  state = (state * 48271) % 2147483647;
  return state / 2147483647;
};
const between = (min, max) => min + Math.floor(random() * (max - min + 1));
const pick = (list) => list[between(0, list.length - 1)];

async function addMissing(slug, key, rows) {
  const existing = new Set((await get(`/catalog/${slug}`)).map((r) => r[key]));
  for (const row of rows) if (!existing.has(row[key])) await post(`/catalog/${slug}`, row);
}

async function main() {
  await post('/auth/login', { email: EMAIL, password: PASSWORD, remember: false });
  if ((await get('/objects')).length > 0) {
    console.log('CSDL đã có khách hàng, nhà cung cấp hoặc nhân viên: không tạo dữ liệu thử.');
    return;
  }
  const step = (name) => console.log(`- ${name}`);

  step('Danh mục');
  await addMissing('units', 'name', ['kg', 'Thùng', 'Gói', 'Hộp', 'Chai', 'Cái'].map((name) => ({ name, description: '', isActive: true })));
  const departments = await get('/catalog/departments');
  let root = departments.find((d) => !d.parentId)?.code;
  if (!root) {
    root = 'FL';
    await post('/catalog/departments', { code: root, name: 'FoodlandJSC', parentId: null, description: '', level: '', salaryExpenseAccount: '', isActive: true });
  }
  await addMissing('departments', 'code', [['KD', 'Phòng Kinh doanh'], ['KHO', 'Bộ phận Kho'], ['KT', 'Phòng Kế toán']].map(([code, name]) => ({ code, name, parentId: root, description: '', level: '', salaryExpenseAccount: '6421', isActive: true })));
  await addMissing('expense-items', 'code', [['VC', 'Chi phí vận chuyển'], ['DN', 'Điện, nước'], ['VPP', 'Văn phòng phẩm'], ['LUONG', 'Lương nhân viên']].map(([code, name]) => ({ code, name, parentId: null, description: '', isActive: true })));
  await addMissing('partner-groups', 'code', [['DAILY', 'Đại lý'], ['NHAHANG', 'Nhà hàng, khách sạn'], ['SIEUTHI', 'Siêu thị, cửa hàng'], ['NCC', 'Nhà cung cấp']].map(([code, name]) => ({ code, name, parentId: null, description: '', isActive: true })));
  await addMissing('item-categories', 'code', [['DONG', 'Hàng đông lạnh'], ['MAT', 'Hàng mát'], ['KHO', 'Hàng khô']].map(([code, name]) => ({ code, name, parentId: null, isActive: true })));
  await addMissing('banks', 'shortName', [{ shortName: 'VCB', fullName: 'Ngân hàng TMCP Ngoại thương Việt Nam', isActive: true }, { shortName: 'MB', fullName: 'Ngân hàng TMCP Quân đội', isActive: true }]);

  const warehouseCodes = new Set((await get('/warehouses')).map((w) => w.code));
  for (const [code, name] of [['KHODONG', 'Kho đông'], ['KHOMAT', 'Kho mát'], ['KHOKHO', 'Kho khô']]) {
    if (!warehouseCodes.has(code)) await post('/warehouses', { code, name });
  }

  step('Nhân viên, khách hàng, nhà cung cấp');
  const employees = [];
  for (const [code, name, departmentCode] of [['NV001', 'Nguyễn Văn An (mẫu)', 'KD'], ['NV002', 'Trần Thị Bình (mẫu)', 'KD'], ['NV003', 'Lê Văn Cường (mẫu)', 'KHO'], ['NV004', 'Phạm Thị Dung (mẫu)', 'KT']]) {
    employees.push(await post('/objects', { code, name, isEmployee: true, isOrganization: false, departmentCode, contractType: 'indefinite' }));
  }
  const [seller1, seller2, keeper] = employees;
  const customerRows = [
    ['KH001', 'Nhà hàng Hương Sen (mẫu)', 'NHAHANG', 'Miền Bắc', seller1],
    ['KH002', 'Khách sạn Biển Xanh (mẫu)', 'NHAHANG', 'Miền Trung', seller1],
    ['KH003', 'Siêu thị An Phát (mẫu)', 'SIEUTHI', 'Miền Bắc', seller2],
    ['KH004', 'Cửa hàng Thực phẩm Sạch 24h (mẫu)', 'SIEUTHI', 'Miền Bắc', seller2],
    ['KH005', 'Đại lý Minh Khang (mẫu)', 'DAILY', 'Miền Nam', seller1],
    ['KH006', 'Đại lý Phúc Lộc (mẫu)', 'DAILY', 'Miền Nam', seller2],
    ['KH007', 'Bếp ăn công nghiệp Thành Đạt (mẫu)', 'NHAHANG', 'Miền Bắc', seller2],
  ];
  const customers = [];
  for (const [code, name, group, region, seller] of customerRows) {
    customers.push(await post('/objects', { code, name, isCustomer: true, groupCodes: [group], region, salesPersonId: seller.id, address: `Địa chỉ mẫu của ${code}`, phone: `0900000${code.slice(2)}`, creditDays: 30 }));
  }
  const suppliers = [];
  for (const [code, name] of [['NCC001', 'Công ty Thực phẩm Đông Á (mẫu)'], ['NCC002', 'Trang trại Ba Vì (mẫu)'], ['NCC003', 'Công ty Gia vị Việt (mẫu)']]) {
    suppliers.push(await post('/objects', { code, name, isVendor: true, groupCodes: ['NCC'], address: `Địa chỉ mẫu của ${code}`, creditDays: 30 }));
  }

  step('Vật tư, hàng hóa');
  const itemRows = [
    // mã, tên, ĐVT, nhóm, kho, giá mua, giá bán, thuế
    ['THIT-BA-CHI', 'Thịt ba chỉ đông lạnh', 'kg', 'DONG', 'KHODONG', 95_000, 135_000, 8],
    ['THIT-BO-MY', 'Thịt bò Mỹ thái lát', 'kg', 'DONG', 'KHODONG', 210_000, 275_000, 8],
    ['CA-HOI-PHILE', 'Cá hồi phi lê', 'kg', 'DONG', 'KHODONG', 320_000, 405_000, 8],
    ['TOM-SU', 'Tôm sú đông lạnh', 'kg', 'DONG', 'KHODONG', 230_000, 295_000, 8],
    ['XUC-XICH-500', 'Xúc xích gói 500g', 'Gói', 'MAT', 'KHOMAT', 42_000, 58_000, 8],
    ['SUA-TUOI-1L', 'Sữa tươi hộp 1 lít', 'Hộp', 'MAT', 'KHOMAT', 28_000, 36_000, 8],
    ['PHO-MAI', 'Phô mai lát', 'Gói', 'MAT', 'KHOMAT', 65_000, 89_000, 8],
    ['GAO-ST25', 'Gạo ST25', 'kg', 'KHO', 'KHOKHO', 24_000, 32_000, 5],
    ['DAU-AN-5L', 'Dầu ăn can 5 lít', 'Chai', 'KHO', 'KHOKHO', 175_000, 215_000, 8],
    ['NUOC-MAM', 'Nước mắm chai 750ml', 'Chai', 'KHO', 'KHOKHO', 45_000, 62_000, 8],
  ];
  const items = [];
  for (const [code, name, unit, category, warehouseCode, purchasePrice, salePrice1, vatRate] of itemRows) {
    const created = await post('/items', { code, name, unit, type: 'goods', categoryCodes: [category], warehouseCode, inventoryAccount: '156', revenueAccount: '5111', purchasePrice, salePrice1, vatRate, minStock: 20 });
    items.push({ ...created, code, name, unit, warehouseCode, purchasePrice, salePrice1, vatRate });
  }

  step('Tài khoản ngân hàng, số dư ban đầu');
  const bank = (accountNumber, bankId, defaultFor) => post('/bank-accounts', { accountNumber, bankId, branch: '', province: '', branchAddress: '', holder: 'FoodlandJSC', defaultFor, description: '', isActive: true });
  const vcb = await bank('0011000000001', 'VCB', '');
  const mb = await bank('8880000000002', 'MB', '');
  await put('/opening/accounts/1111', { debit: 250_000_000, credit: 0 });
  await put('/opening/banks', { rows: [{ id: '', bankAccountId: vcb.id, accountNo: '1121', debit: 1_200_000_000, credit: 0 }, { id: '', bankAccountId: mb.id, accountNo: '1121', debit: 300_000_000, credit: 0 }] });
  const invoice = (id, docNo, amount) => ({ id, date: openingDate, docNo, dueDate: day(20), amount, outstanding: amount, prepaid: 0, employeeId: seller1.id });
  await put('/opening/partner-detail/customer/131', { id: '', partnerId: customers[0].id, debit: 0, credit: 0, details: [], invoices: [invoice('o1', 'HDCU-001', 18_500_000)] });
  await put('/opening/partner-detail/customer/131', { id: '', partnerId: customers[2].id, debit: 0, credit: 0, details: [], invoices: [invoice('o2', 'HDCU-002', 9_200_000)] });
  await put('/opening/partner-detail/vendor/331', { id: '', partnerId: suppliers[0].id, debit: 0, credit: 0, details: [], invoices: [invoice('o3', 'HDMUA-001', 42_000_000)] });
  await put('/opening/stock-lines', {
    performerId: keeper.id,
    lines: [items[7], items[9]].map((item, i) => ({ id: `o${i}`, receiptDate: openingDate, receiptNo: 'OPN', itemId: item.id, warehouseCode: item.warehouseCode, unit: item.unit, quantity: 200, value: 200 * item.purchasePrice, vatAmount: Math.round((200 * item.purchasePrice * item.vatRate) / 100), lotNo: '', expiryDate: null })),
  });

  // Số dư TK 156 khớp tồn kho đầu kỳ; vốn góp (4111) là phần còn lại để bảng cân đối đầu kỳ cân.
  const openingStock = 200 * (items[7].purchasePrice + items[9].purchasePrice);
  await put('/opening/accounts/156', { debit: openingStock, credit: 0 });
  await put('/opening/accounts/4111', { debit: 0, credit: 250_000_000 + 1_500_000_000 + 18_500_000 + 9_200_000 + openingStock - 42_000_000 });

  step('Đơn mua hàng, chứng từ mua hàng');
  const later = (back, days) => day(back - days);
  const orderLine = (item, quantity, price) => ({ itemCode: item.code, itemName: item.name, unit: item.unit, quantity, unitPrice: price, vatRate: item.vatRate, warehouseCode: item.warehouseCode });
  for (const [i, back] of [12, 3].entries()) {
    const no = (await get('/purchase-orders/next-no')).orderNo;
    await post('/purchase-orders', { orderNo: no, orderDate: day(back), deliveryDate: later(back, 7), supplierId: suppliers[i].id, supplierName: suppliers[i].name, buyerId: keeper.id, currencyCode: 'VND', exchangeRate: 1, description: 'Đặt hàng bổ sung (mẫu)', lines: [orderLine(items[i], 100, items[i].purchasePrice), orderLine(items[i + 4], 150, items[i + 4].purchasePrice)] });
  }
  const purchases = [
    [80, 0, [0, 1, 2, 3], 120],
    [72, 1, [4, 5, 6], 150],
    [65, 2, [7, 8, 9], 250],
    [40, 0, [0, 1, 4, 5], 90],
    [24, 1, [2, 6, 8], 70],
    [9, 2, [0, 3, 7, 9], 80],
  ];
  for (const [index, [back, supplier, picks, quantity]] of purchases.entries()) {
    const numbers = await get('/purchase-vouchers/next-numbers');
    const paid = index === 2;
    await post('/purchase-vouchers', {
      type: 'stock', isPaid: paid, paymentMethod: 'cash', invoiceMode: 'none', voucherNo: numbers.voucherNo, postingDate: day(back), voucherDate: day(back),
      ...(paid ? { cashNo: numbers.cashNo, cashDate: day(back), cashPostingDate: day(back), payReason: 'Chi tiền mua hàng' } : {}),
      supplierId: suppliers[supplier].id, supplierName: suppliers[supplier].name, description: `Nhập hàng của ${suppliers[supplier].name}`, currencyCode: 'VND', exchangeRate: 1, shippingFee: index % 2 ? 450_000 : 0,
      lines: picks.map((p) => ({
        itemCode: items[p].code, itemName: items[p].name, unit: items[p].unit, warehouseCode: items[p].warehouseCode, debitAccount: '156', creditAccount: paid ? '1111' : '331',
        quantity, unitPrice: items[p].purchasePrice, vatRate: items[p].vatRate, lotNo: `L${numbers.voucherNo.slice(-4)}`, expiryDate: items[p].warehouseCode === 'KHOKHO' ? null : day(back - between(120, 300)),
      })),
    });
  }

  step('Báo giá, đơn đặt hàng');
  const saleLine = (item, quantity, extra = {}) => ({ itemCode: item.code, itemName: item.name, unit: item.unit, quantity, unitPrice: item.salePrice1, vatRate: item.vatRate, ...extra });
  for (const [i, back] of [20, 8, 2].entries()) {
    const { quoteNo } = await get('/quotations/next-no');
    await post('/quotations', { quoteNo, quoteDate: day(back), validUntil: later(back, 30), customerId: customers[i].id, customerName: customers[i].name, note: 'Báo giá (mẫu)', salesPersonId: seller1.id, currencyCode: 'VND', exchangeRate: 1, lines: [saleLine(items[i], 50), saleLine(items[i + 4], 30)] });
  }
  for (const [i, back] of [10, 4, 1].entries()) {
    const { no } = await get('/sales-orders/next-no');
    await post('/sales-orders', { orderNo: no, orderDate: day(back), deliveryDate: later(back, 5), customerId: customers[i + 2].id, customerName: customers[i + 2].name, description: 'Đơn đặt hàng (mẫu)', currencyCode: 'VND', exchangeRate: 1, lines: [saleLine(items[i], 40), saleLine(items[i + 7], 25)] });
  }

  step('Chứng từ bán hàng');
  const sales = [];
  for (let n = 0; n < 24; n++) {
    const back = Math.max(1, 62 - Math.round(n * 2.6));
    const customer = customers[n % customers.length];
    const seller = customerRows[n % customers.length][4];
    const paid = n % 7 === 3;
    const lines = [];
    const chosen = new Set();
    for (let k = between(1, 3); k > 0; k--) {
      const item = pick(items);
      if (chosen.has(item.code)) continue;
      const quantity = between(4, 18);
      // Chỉ lấy lô đã nhập trước ngày bán.
      const lots = (await get(`/stock/lots?itemCode=${item.code}`)).filter((l) => l.remaining >= quantity && l.receiptDate <= day(back));
      if (!lots.length) continue;
      chosen.add(item.code);
      lines.push(saleLine(item, quantity, { warehouseCode: lots[0].warehouseCode, lotId: lots[0].id, debitAccount: paid ? '1111' : '131', revenueAccount: '5111', vatAccount: '33311', costAccount: '632', inventoryAccount: '156' }));
    }
    if (!lines.length) continue;
    const numbers = await get('/sales-vouchers/next-numbers');
    sales.push(await post('/sales-vouchers', {
      type: 1, isPaid: paid, paymentMethod: 'cash', isIssueStock: true, withInvoice: false, isInvoiced: false, voucherNo: paid ? '' : numbers.voucherNo, cashNo: paid ? numbers.cashNo : '',
      postingDate: day(back), voucherDate: day(back), issueNo: numbers.issueNo, issuePostingDate: day(back), issueDate: day(back), customerId: customer.id, customerName: customer.name,
      salesPersonId: seller.id, address: customer.address, description: `Bán hàng cho ${customer.name}`, currencyCode: 'VND', exchangeRate: 1, lines,
    }));
  }
  // Một chứng từ "chờ hàng về".
  const waitingNumbers = await get('/sales-vouchers/next-numbers');
  await post('/sales-vouchers', {
    type: 1, isPaid: false, paymentMethod: 'cash', isIssueStock: true, withInvoice: false, isInvoiced: false, voucherNo: waitingNumbers.voucherNo, postingDate: day(0), voucherDate: day(0),
    issueNo: waitingNumbers.issueNo, issuePostingDate: day(0), issueDate: day(0), customerId: customers[1].id, customerName: customers[1].name, salesPersonId: seller1.id, currencyCode: 'VND', exchangeRate: 1,
    lines: [saleLine(items[2], 15, { warehouseCode: 'KHODONG', waiting: true, debitAccount: '131', revenueAccount: '5111', vatAccount: '33311', costAccount: '632', inventoryAccount: '156' })],
  });

  step('Trả lại hàng bán, hàng mua');
  const returned = sales.find((v) => !v.isPaid);
  const line = returned.lines[0];
  const returnNumbers = await get('/sales-returns/next-numbers');
  await post('/sales-returns', {
    type: 1, settlement: 'offsetDebt', isStockIn: true, priceMode: 'fromIssue', customerId: returned.customerId, customerName: returned.customerName, postingDate: day(1), voucherDate: day(1),
    debitNo: returnNumbers.debitNo, receiptNo: returnNumbers.receiptNo, currencyCode: 'VND', exchangeRate: 1, description: 'Khách trả hàng (mẫu)',
    lines: [{ itemCode: line.itemCode, itemName: line.itemName, unit: line.unit, quantity: 2, unitPrice: line.unitPrice, vatRate: line.vatRate, returnAccount: '5212', settleAccount: '131', vatAccount: '33311', salesVoucherLineId: line.id, warehouseCode: line.warehouseCode, inventoryAccount: '156', costAccount: '632', unitCost: line.unitCost, lotNo: line.lotNo }],
  });
  const source = (await get('/purchase-returns/sources?stockOut=true')).find((s) => s.available >= 3 && s.lotId);
  if (source) {
    const numbers = await get('/purchase-returns/next-numbers');
    const item = items.find((i) => i.code === source.itemCode);
    const supplier = suppliers.find((s) => s.id === source.supplierId) ?? suppliers[0];
    await post('/purchase-returns', {
      settlement: 'offsetDebt', isStockOut: true, supplierId: supplier.id, supplierName: supplier.name, postingDate: day(1), voucherDate: day(1), issueNo: numbers.issueNo, currencyCode: 'VND', exchangeRate: 1, description: 'Trả hàng lỗi (mẫu)',
      lines: [{ itemCode: item.code, itemName: item.name, unit: item.unit, warehouseCode: source.warehouseCode ?? item.warehouseCode, lotId: source.lotId, debitAccount: '331', creditAccount: '156', quantity: 3, unitPrice: item.purchasePrice, vatRate: item.vatRate, vatAccount: '1331', purchaseVoucherLineId: source.id, purchaseVoucherNo: source.voucherNo }],
    });
  }

  step('Thu, chi, chuyển tiền');
  const receivables = (await get(`/cash/settle-docs?kind=receipt&asOf=${day(0)}`)).slice(0, 6);
  for (const [i, doc] of receivables.entries()) {
    const amount = i % 2 ? Math.round(doc.outstanding / 2) : doc.outstanding;
    await post('/cash/settle', { kind: 'receipt', method: i % 3 === 2 ? 'bank' : 'cash', partnerId: doc.partnerId, date: day(5 - Math.min(i, 4)), total: amount, employeeId: seller1.id, items: [{ docKind: doc.docKind, docId: doc.docId, voucherNo: doc.voucherNo, amount, discount: 0 }] });
  }
  const payables = (await get(`/cash/settle-docs?kind=payment&asOf=${day(0)}`)).slice(0, 3);
  for (const doc of payables) {
    await post('/cash/settle', { kind: 'payment', method: 'bank', partnerId: doc.partnerId, date: day(3), total: doc.outstanding, employeeId: null, items: [{ docKind: doc.docKind, docId: doc.docId, voucherNo: doc.voucherNo, amount: doc.outstanding, discount: 0 }] });
  }
  for (const [back, text, amount, expenseItem, department] of [[30, 'Chi tiền điện, nước', 4_800_000, 'DN', 'KHO'], [16, 'Mua văn phòng phẩm', 1_250_000, 'VPP', 'KT'], [6, 'Chi phí vận chuyển giao hàng', 2_600_000, 'VC', 'KD']]) {
    const { no } = await get('/cash/next-number?kind=payment&method=cash');
    await post('/cash', { kind: 'payment', method: 'cash', voucherNo: no, postingDate: day(back), voucherDate: day(back), reason: 'other', reasonText: text, lines: [{ description: text, debitAccount: '6422', creditAccount: '1111', amount, expenseItem, department }] });
  }
  const transferNo = (await get('/bank-transfers/next-no')).no;
  await post('/bank-transfers', { transferNo, postingDate: day(7), voucherDate: day(7), fromAccountId: vcb.id, toAccountId: mb.id, reason: 'Điều chuyển vốn', lines: [{ description: 'Điều chuyển vốn', debitAccount: '1121', creditAccount: '1121', amount: 150_000_000 }] });

  step('Kho: xuất khác, chuyển kho');
  const lotWith = async (item, quantity) => (await get(`/stock/lots?itemCode=${item.code}`)).find((l) => l.remaining >= quantity);
  const issueLot = await lotWith(items[5], 4);
  if (issueLot) {
    const { issueNo } = await get('/sales-vouchers/next-numbers');
    await post('/stock-issues', { issueNo, postingDate: day(2), voucherDate: day(2), reason: 'Hủy hàng hỏng (mẫu)', lines: [{ itemCode: items[5].code, itemName: items[5].name, unit: items[5].unit, warehouseCode: issueLot.warehouseCode, quantity: 4, lotId: issueLot.id, debitAccount: '6422', creditAccount: '156' }] });
  }
  const moveLot = await lotWith(items[4], 20);
  if (moveLot) {
    const { no } = await get('/stock-transfers/next-no');
    await post('/stock-transfers', { transferNo: no, postingDate: day(2), voucherDate: day(2), description: 'Chuyển hàng sang kho đông (mẫu)', lines: [{ itemCode: items[4].code, itemName: items[4].name, fromWarehouse: moveLot.warehouseCode, toWarehouse: 'KHODONG', unit: items[4].unit, quantity: 20, lotId: moveLot.id }] });
  }

  step('Công cụ dụng cụ');
  await addMissing('tool-types', 'code', [{ code: 'KHOBAI', name: 'Dụng cụ kho', parentId: null, description: '', isActive: true }, { code: 'VANPHONG', name: 'Thiết bị văn phòng', parentId: null, description: '', isActive: true }]);
  const lastMonthEnd = new Date(new Date().getFullYear(), new Date().getMonth(), 0);
  const recordDate = iso(new Date(lastMonthEnd.getFullYear(), lastMonthEnd.getMonth(), 2));
  for (const [code, name, typeId, unit, quantity, unitPrice, periods, departmentCode, departmentName] of [
    ['CC001', 'Cân điện tử 100kg', 'KHOBAI', 'Cái', 2, 1_800_000, 12, 'KHO', 'Bộ phận Kho'],
    ['CC002', 'Máy tính bàn', 'VANPHONG', 'Cái', 2, 9_000_000, 36, 'KT', 'Phòng Kế toán'],
  ]) {
    const { no } = await get('/tools/next-no');
    const amount = quantity * unitPrice;
    await post('/tools', {
      voucherNo: no, recordDate, code, name, typeId, groupName: '', reason: 'Mua mới', unit, quantity, unitPrice, amount, periods, periodAmount: Math.round(amount / periods), pendingAccount: '242', stopAllocation: false,
      usages: [{ id: 'u', departmentCode, departmentName, quantity }], allocations: [{ id: 'a', objectCode: departmentCode, objectName: departmentName, rate: 100, expenseAccount: '6422', expenseItem: '' }],
      descriptions: [], sources: [], isOpening: false, openingAllocated: 0, openingRemainingPeriods: 0,
    });
  }
  const month = lastMonthEnd.getMonth() + 1;
  const year = lastMonthEnd.getFullYear();
  const { no: allocationNo } = await get('/tool-allocations/next-no');
  const proposal = await get(`/tool-allocations/propose?month=${month}&year=${year}`);
  if (proposal.items.length) {
    await post('/tool-allocations', { voucherNo: allocationNo, month, year, description: `Phân bổ chi phí CCDC tháng ${month}/${year}`, postingDate: iso(lastMonthEnd), voucherDate: iso(lastMonthEnd), referenceNote: '', ...proposal });
  }

  step('Giao nhận');
  const shipments = (await get('/delivery/shipments')).filter((s) => s.status === 'ready');
  const confirm = (list, status, at) => (list.length ? post('/delivery/confirm', { ids: list.map((s) => s.id), status, at, deliverer: 'Người giao (mẫu)', note: '' }) : undefined);
  const stamp = `${day(0)}T08:00`;
  await confirm(shipments.slice(4, 14), 'delivered', stamp);
  await confirm(shipments.slice(2, 4), 'shipping', stamp);

  console.log('Đã tạo xong dữ liệu thử.');
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
