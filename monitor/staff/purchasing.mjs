// Công việc của nhân viên mua hàng ảo: xem đơn khách còn thiếu hàng, đặt nhà cung cấp, nhận hàng nhập kho theo lô.
import { addDays, chance, money, monthStart, pick, today } from './util.mjs';

const NOTE = '[NV ảo] Mua bổ sung cho đơn khách';
const DEFAULT_WAREHOUSE = 'AA930';
const MAX_ITEMS_PER_ROUND = 8;

export class PurchasingStaff {
  /** Đơn mua đã đặt, đang chờ hàng về: id → thời điểm hàng về dự kiến. */
  arriving = new Map();

  constructor(worker) {
    this.w = worker;
  }

  async prepare() {
    const w = this.w;
    const objects = (await w.get('Xem danh mục nhà cung cấp', '/objects')).data;
    this.vendors = objects.filter((o) => o.isVendor && o.isActive !== false);
    this.vendorByName = new Map(this.vendors.map((v) => [v.name, v]));
    this.employees = objects.filter((o) => o.isEmployee && o.isActive !== false);
    // Điều khoản thanh toán có thật trong danh mục (đơn mua bắt buộc chọn điều khoản và số ngày được nợ).
    this.terms = (await w.get('Xem điều khoản thanh toán', '/catalog/payment-terms')).data.filter((t) => t.isActive !== false);
    this.defaultTerm = this.terms.find((t) => t.creditDays === 30) ?? this.terms.find((t) => t.creditDays > 0) ?? this.terms[0];
    const items = (await w.get('Xem danh mục hàng hóa', '/items')).data;
    this.items = new Map(items.map((i) => [i.code, i]));
    const warehouses = (await w.get('Xem danh sách kho', '/warehouses')).data.map((x) => x.code);
    this.warehouse = warehouses.includes(DEFAULT_WAREHOUSE) ? DEFAULT_WAREHOUSE : warehouses[0];
    // Đơn mua của ca trước chưa nhận hàng thì coi như sắp về.
    const open = (await w.get('Xem đơn mua chưa nhận', '/purchase-orders/open-lines')).data;
    for (const l of open) if (l.orderDate >= addDays(today(), -3)) this.arriving.set(l.orderId, Date.now() + w.scaled(5 * 60_000));
  }

  async step() {
    const due = [...this.arriving].filter(([, at]) => at <= Date.now());
    if (due.length && chance(0.8)) return this.receive(due[0][0]);
    if (Math.random() < 0.7) return this.restock();
    return this.browse();
  }

  /* ---------- Đặt hàng ---------- */

  /** Số còn thiếu của từng mã hàng = khách đang đặt − tồn kho − đang trên đường về. */
  async shortages() {
    const w = this.w;
    const recent = addDays(today(), -3);
    const wanted = (await w.get('Xem đơn khách đang chờ hàng', '/sales-orders/open-lines')).data.filter((l) => l.orderDate >= recent);
    if (!wanted.length) return [];
    const stock = new Map((await w.get('Tra tồn kho', '/stock/overview')).data.map((s) => [s.code, s.quantity]));
    const incoming = new Map();
    for (const l of (await w.get('Xem hàng đang đặt', '/purchase-orders/open-lines')).data) if (l.orderDate >= recent) incoming.set(l.itemCode, (incoming.get(l.itemCode) ?? 0) + l.quantity);
    const demand = new Map();
    for (const l of wanted) demand.set(l.itemCode, (demand.get(l.itemCode) ?? 0) + l.quantity);
    return [...demand]
      .map(([code, quantity]) => ({ code, need: quantity - Math.max(0, stock.get(code) ?? 0) - (incoming.get(code) ?? 0) }))
      .filter((s) => s.need > 0.00001 && this.items.get(s.code)?.type === 'goods');
  }

  /** Nhà cung cấp và giá theo lần mua gần nhất của mặt hàng. */
  async sourceOf(item) {
    const detail = (await this.w.get('Xem lịch sử mua của mặt hàng', `/stock/detail/${item.id}`)).data;
    const last = detail.purchases.find((p) => this.vendorByName.has(p.supplierName));
    const price = last?.costBeforeTax || item.purchasePrice || item.lastPurchasePrice || Math.round((item.salePrice1 || 20_000) * 0.75);
    return { vendor: last ? this.vendorByName.get(last.supplierName) : pick(this.vendors), price: Math.round(price) };
  }

  async restock() {
    const w = this.w;
    await w.think('Rà đơn khách xem còn thiếu hàng gì', 30, 90);
    const short = await this.shortages();
    if (!short.length) return w.note('Đủ hàng cho các đơn đang chờ');
    w.note(`Thiếu ${short.length} mặt hàng cho đơn khách`);

    const byVendor = new Map();
    for (const s of short.slice(0, MAX_ITEMS_PER_ROUND)) {
      const item = this.items.get(s.code);
      const { vendor, price } = await this.sourceOf(item);
      if (!vendor) continue;
      // Mua dư một ít để bán tiếp, làm tròn chẵn.
      const quantity = Math.max(10, Math.ceil((s.need * 1.5) / 5) * 5);
      const line = { itemCode: item.code, itemName: item.name, unit: item.unit, quantity, unitPrice: price, vatRate: item.vatRate ?? 8, warehouseCode: this.warehouse, expectedDate: addDays(today(), 1) };
      byVendor.set(vendor.id, { vendor, lines: [...(byVendor.get(vendor.id)?.lines ?? []), line] });
    }
    for (const { vendor, lines } of byVendor.values()) {
      const term = this.terms.find((t) => t.code === vendor.paymentTerm) ?? this.defaultTerm;
      await w.think(`Đặt hàng ${vendor.name} (${lines.length} mặt hàng)`, 60, 120);
      const order = await w.create('Lập đơn mua hàng', '/purchase-orders', async () => ({
        orderNo: (await w.get('Lấy số đơn mua', '/purchase-orders/next-no')).data.orderNo,
        orderDate: today(), deliveryDate: addDays(today(), 1), supplierId: vendor.id, supplierName: vendor.name, supplierAddress: vendor.address || 'Hà Nội', supplierTaxCode: vendor.taxCode || '0100000000', buyerId: this.employees[0]?.id ?? null, paymentTerm: term?.code ?? null, creditDays: term?.creditDays ?? 30, description: NOTE, currencyCode: 'VND', exchangeRate: 1, lines,
      }));
      w.count('Đơn mua');
      w.note(`Lập đơn mua ${order.orderNo}: ${vendor.name}, ${lines.length} mặt hàng`);
      this.arriving.set(order.id, Date.now() + w.scaled((8 + Math.random() * 20) * 60_000));
    }
  }

  /* ---------- Nhận hàng ---------- */

  async receive(orderId) {
    const w = this.w;
    this.arriving.delete(orderId);
    const res = await w.session.call('GET', `/purchase-orders/${orderId}`);
    if (res.status === 404) return;
    w.check(res, 'Mở đơn mua');
    const order = res.data;
    const open = order.lines.map((l) => ({ ...l, open: l.quantity - l.receivedQuantity })).filter((l) => l.open > 0.00001);
    if (!open.length || order.status === 'cancelled' || order.status === 'completed') return;
    await w.think(`Hàng của ${order.supplierName} về, kiểm đếm và nhập kho`, 60, 150);
    const paid = chance(0.1);
    const stamp = today().slice(2).replaceAll('-', '');
    const lines = open.map((l, index) => {
      const amount = Math.round(l.open * l.unitPrice);
      const vatAmount = Math.round((amount * l.vatRate) / 100);
      return {
        itemCode: l.itemCode, itemName: l.itemName, unit: l.unit, warehouseCode: l.warehouseCode || this.warehouse, debitAccount: this.items.get(l.itemCode)?.inventoryAccount || '1561', creditAccount: paid ? '1111' : '331', vatAccount: '1331',
        quantity: l.open, unitPrice: l.unitPrice, unitPriceAfterTax: Math.round(l.unitPrice * (1 + l.vatRate / 100)), amount, vatRate: l.vatRate, vatAmount, stockValue: amount + vatAmount,
        lotNo: `NVA${stamp}-${index + 1}`, expiryDate: addDays(today(), 180 + Math.floor(Math.random() * 360)), purchaseOrderLineId: l.id, purchaseOrderNo: order.orderNo,
      };
    });
    const voucher = await w.create('Lập chứng từ mua', '/purchase-vouchers', async () => {
      const no = (await w.get('Lấy số chứng từ mua', '/purchase-vouchers/next-numbers')).data;
      // Ô bắt buộc: NV mua hàng; ghi nợ thì có điều khoản, số ngày nợ, hạn thanh toán (lấy theo đơn mua, không có thì 30 ngày).
      const creditDays = order.creditDays ?? this.defaultTerm?.creditDays ?? 30;
      const terms = paid ? {} : { paymentTerm: order.paymentTerm || this.defaultTerm?.code, creditDays, dueDate: addDays(today(), creditDays) };
      return {
        buyerId: order.buyerId ?? this.employees[0]?.id ?? null, ...terms,
        type: 'stock', isPaid: paid, paymentMethod: 'cash', invoiceMode: 'none', voucherNo: no.voucherNo, cashNo: paid ? no.cashNo : '', cashPostingDate: paid ? today() : '', cashDate: paid ? today() : '',
        postingDate: today(), voucherDate: today(), supplierId: order.supplierId, supplierName: order.supplierName, deliverer: 'Tài xế nhà cung cấp', payReason: paid ? `Trả tiền hàng đơn ${order.orderNo}` : '',
        description: `[NV ảo] Nhập hàng theo đơn ${order.orderNo}`, currencyCode: 'VND', exchangeRate: 1, shippingFee: 0, lines,
      };
    });
    const total = lines.reduce((s, l) => s + l.amount + l.vatAmount, 0);
    w.count('Chứng từ mua (nhập kho)');
    w.note(`Nhập kho ${voucher.voucherNo} theo đơn ${order.orderNo}: ${lines.length} dòng, ${money(total)} đ${paid ? ', trả tiền mặt' : ', ghi nợ'}`);
    await this.verifyReceipt(order, voucher, lines);
  }

  async verifyReceipt(order, voucher, lines) {
    const w = this.w;
    const after = (await w.get('Xem lại đơn mua', `/purchase-orders/${order.id}`)).data;
    w.verify(`Đơn mua ${order.orderNo}: số đã nhận`, after.lines.every((l) => l.receivedQuantity >= l.quantity - 0.001), 'đơn chưa ghi nhận đủ số vừa nhập');
    const line = lines[0];
    const lots = (await w.get('Xem lô vừa nhập', `/stock/lots?itemCode=${encodeURIComponent(line.itemCode)}`)).data;
    const lot = lots.find((x) => x.receiptNo === voucher.voucherNo);
    // Đang có đơn bán chờ hàng thì một phần lô có thể đã được xuất ngay.
    w.verify(`${voucher.voucherNo}: lô ${line.itemCode} có trong tồn kho`, !!lot && lot.remaining <= line.quantity + 0.001, lot ? `còn ${lot.remaining}, nhập ${line.quantity}` : 'không thấy lô');
  }

  /* ---------- Việc xem, tra cứu ---------- */

  async browse() {
    const w = this.w;
    const range = `from=${monthStart()}&to=${today()}`;
    const report = (id) => () => w.post('Xem báo cáo mua hàng', '/reports/run', { id, params: { from: monthStart(), to: today(), noticeDate: today() } });
    const [label, run] = pick([
      ['Xem lại đơn mua trong tháng', () => w.get('Mở danh sách đơn mua', `/purchase-orders?${range}`)],
      ['Xem lại chứng từ mua trong tháng', () => w.get('Mở danh sách chứng từ mua', `/purchase-vouchers?${range}`)],
      ['Theo dõi hàng về', () => w.get('Xem hàng về', '/delivery/arrivals')],
      ['Xem công nợ nhà cung cấp', () => w.get('Xem công nợ phải trả', `/debts/payable?asOf=${today()}`)],
      ['Xem báo cáo tổng hợp mua hàng', report('purchaseSummary')],
    ]);
    await w.think(label, 20, 60);
    await run();
    w.count('Lượt tra cứu');
    w.note(label);
  }
}
