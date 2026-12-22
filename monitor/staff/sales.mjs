// Công việc của nhân viên bán hàng ảo: nhận khách đặt, báo giá, lên đơn, xuất bán theo lô, sửa đơn, nhận hàng trả lại.
// Khách, mặt hàng và giá lấy từ dữ liệu thật: khách từng mua gì thì đặt lại mặt hàng đó với giá đã bán.
import { addDays, chance, money, monthStart, pick, today } from './util.mjs';

const QUANTITIES = [1, 1, 2, 2, 3, 5, 5, 5, 10, 10, 20];
const NOTE = '[NV ảo] Khách đặt qua điện thoại';

export class SalesStaff {
  /** Đơn do nhân viên này lập mà chưa giao đủ: id → { orderNo, customerName, since }. */
  openOrders = new Map();
  /** Số liệu thống kê của công ty tính theo chứng từ bán mỗi người mỗi ngày. */
  documents = ['Chứng từ bán'];
  vouchers = [];

  constructor(worker) {
    this.w = worker;
  }

  async prepare() {
    const w = this.w;
    const objects = (await w.get('Xem danh mục khách hàng', '/objects')).data;
    this.customers = objects.filter((o) => o.isCustomer && o.isActive !== false);
    // Chứng từ bán bắt buộc có NV bán hàng và điều khoản thanh toán (khi ghi nợ): lấy theo khách, thiếu thì dùng giá trị chung.
    this.employees = objects.filter((o) => o.isEmployee && o.isActive !== false);
    this.customerById = new Map(this.customers.map((c) => [c.id, c]));
    this.terms = (await w.get('Xem điều khoản thanh toán', '/catalog/payment-terms')).data.filter((t) => t.isActive !== false);
    this.defaultTerm = this.terms.find((t) => t.creditDays === 30) ?? this.terms.find((t) => t.creditDays > 0) ?? this.terms[0];
    const items = (await w.get('Xem danh mục hàng hóa', '/items')).data;
    this.goods = new Map(items.filter((i) => i.type === 'goods' && i.isActive !== false).map((i) => [i.id, i]));
    this.byCode = new Map([...this.goods.values()].map((i) => [i.code, i]));
    // Đơn còn dở từ ca trước (cùng tài khoản) thì làm tiếp.
    const open = (await w.get('Xem đơn còn chưa giao', '/sales-orders/open-lines')).data;
    for (const l of open) if (l.orderDate >= addDays(today(), -7)) this.openOrders.set(l.orderId, { orderNo: l.orderNo, customerName: l.customerName, since: 0 });
  }

  async step() {
    const roll = Math.random();
    if (this.openOrders.size && roll < 0.3) return this.deliverSome();
    if (roll < 0.72) return this.takeOrder();
    if (roll < 0.78) return this.changeOrder();
    if (roll < 0.82 && this.vouchers.length) return this.returnGoods();
    return this.browse();
  }

  /* ---------- Nhận đơn ---------- */

  /** NV bán hàng và điều khoản thanh toán của khách (khách chưa có thì dùng nhân viên đầu danh mục và điều khoản 30 ngày). */
  sellerOf(customerId) {
    const customer = this.customerById.get(customerId);
    const term = this.terms.find((t) => t.code === customer?.paymentTerm) ?? this.defaultTerm;
    return { salesPersonId: customer?.salesPersonId ?? this.employees[0]?.id ?? null, paymentTerm: term?.code ?? null, creditDays: customer?.creditDays ?? term?.creditDays ?? 30 };
  }

  async chooseCustomer() {
    for (let i = 0; i < 6; i++) {
      const customer = pick(this.customers);
      const prices = (await this.w.get('Tra giá đã bán cho khách', `/sales-vouchers/customer-prices/${customer.id}`)).data;
      const history = Object.entries(prices).filter(([itemId, price]) => this.goods.has(itemId) && price > 0);
      if (history.length) return { customer, history };
    }
    return null;
  }

  async takeOrder() {
    const w = this.w;
    await w.think('Nghe khách gọi đặt hàng', 20, 60);
    const chosen = await this.chooseCustomer();
    if (!chosen) return w.note('Không tìm được khách có lịch sử giá, bỏ lượt', false);
    const { customer, history } = chosen;
    const stock = (await w.get('Tra tồn kho', '/stock/overview')).data;
    const onHand = new Map(stock.map((s) => [s.id, s.quantity]));
    // Khách thường lấy hàng đang có; thỉnh thoảng hỏi cả mặt hàng đang hết để bên mua phải đi mua.
    const inStock = history.filter(([id]) => (onHand.get(id) ?? 0) > 0);
    const wanted = Math.min(history.length, pick([1, 1, 2, 2, 3, 4]));
    const chosenItems = new Map();
    while (chosenItems.size < wanted) {
      const [id, price] = pick(inStock.length && chance(0.6) ? inStock : history);
      chosenItems.set(id, price);
      if (chosenItems.size >= new Set(history.map(([x]) => x)).size) break;
    }
    const lines = [...chosenItems].map(([id, price]) => {
      const item = this.goods.get(id);
      return { itemCode: item.code, itemName: item.name, unit: item.unit, quantity: pick(QUANTITIES), unitPrice: price, vatRate: item.vatRate ?? 8, warehouseCode: '' };
    });
    const seller = this.sellerOf(customer.id);
    const head = { customerId: customer.id, customerName: customer.name, address: customer.address ?? '', salesPersonId: seller.salesPersonId, currencyCode: 'VND', exchangeRate: 1 };

    let quotationId = null;
    if (chance(0.2)) {
      await w.think(`Làm báo giá cho ${customer.name}`, 40, 90);
      const quote = await w.create('Lập báo giá', '/quotations', async () => ({
        ...head,
        quoteNo: (await w.get('Lấy số báo giá', '/quotations/next-no')).data.quoteNo,
        quoteDate: today(),
        validUntil: addDays(today(), 15),
        note: NOTE,
        lines,
      }));
      quotationId = quote.id;
      w.count('Báo giá');
      w.note(`Lập báo giá ${quote.quoteNo} cho ${customer.name}`);
    }

    await w.think(`Lên đơn đặt hàng cho ${customer.name} (${lines.length} mặt hàng)`, 60, 150);
    const order = await w.create('Lập đơn đặt hàng', '/sales-orders', async () => ({
      ...head,
      orderNo: (await w.get('Lấy số đơn hàng', '/sales-orders/next-no')).data.no,
      orderDate: today(),
      deliveryDate: addDays(today(), 1),
      paymentTerm: seller.paymentTerm,
      creditDays: seller.creditDays,
      description: NOTE,
      quotationId,
      lines,
    }));
    w.count('Đơn đặt hàng');
    w.note(`Lập đơn ${order.orderNo}: ${customer.name}, ${lines.length} mặt hàng, ${money(order.totalAmount)} đ`);
    const expected = lines.reduce((sum, l) => {
      const amount = Math.round(l.quantity * l.unitPrice);
      return sum + amount + Math.round((amount * l.vatRate) / 100);
    }, 0);
    w.verify(`Đơn ${order.orderNo}: tổng tiền`, Math.abs(order.totalAmount - expected) <= lines.length, `phần mềm ${money(order.totalAmount)}, tính lại ${money(expected)}`);
    this.openOrders.set(order.id, { orderNo: order.orderNo, customerName: customer.name, since: Date.now() });
    if (chance(0.7)) {
      await w.think(`Chuẩn bị xuất hàng cho đơn ${order.orderNo}`, 20, 60);
      await this.deliver(order.id);
    }
  }

  /* ---------- Xuất bán ---------- */

  async deliverSome() {
    const [orderId, info] = pick([...this.openOrders]);
    await this.w.think(`Kiểm tra lại đơn ${info.orderNo} xem hàng đã về chưa`, 15, 40);
    await this.deliver(orderId);
  }

  async deliver(orderId) {
    const w = this.w;
    const res = await w.session.call('GET', `/sales-orders/${orderId}`);
    if (res.status === 404) return this.openOrders.delete(orderId);
    w.check(res, 'Mở đơn đặt hàng');
    const order = res.data;
    const open = order.lines.map((l) => ({ ...l, open: l.quantity - l.deliveredQuantity })).filter((l) => l.open > 0.00001);
    if (!open.length || order.status === 'cancelled' || order.status === 'completed') return this.openOrders.delete(orderId);

    const parts = [];
    const lotsBefore = new Map();
    let short = 0;
    for (const line of open) {
      const item = this.byCode.get(line.itemCode);
      if (!item) continue;
      const lots = (await w.get('Xem lô còn tồn', `/sales-vouchers/available-lots/${item.id}`)).data;
      lotsBefore.set(item.id, lots);
      let left = line.open;
      for (const lot of lots) {
        if (left <= 0.00001) break;
        const used = parts.filter((p) => p.lot.id === lot.id).reduce((s, p) => s + p.quantity, 0);
        const take = Math.min(left, lot.remaining - used);
        if (take <= 0.00001) continue;
        parts.push({ line, item, lot, quantity: Math.round(take * 10000) / 10000 });
        left -= take;
      }
      if (left > 0.00001) short++;
    }
    if (!parts.length) return w.note(`Đơn ${order.orderNo} chưa có hàng, chờ bên mua`);
    // Thiếu một phần: thường chờ đủ hàng, đơn để lâu thì giao trước phần đang có.
    const waited = Date.now() - (this.openOrders.get(orderId)?.since ?? 0);
    if (short && waited < w.scaled(20 * 60_000) && chance(0.7)) return w.note(`Đơn ${order.orderNo} còn thiếu ${short} mặt hàng, chờ đủ rồi giao`);

    await w.think(`Lập chứng từ bán cho đơn ${order.orderNo}`, 60, 120);
    const paid = chance(0.15);
    const lines = parts.map((p) => ({
      itemCode: p.item.code, itemName: p.item.name, unit: p.line.unit, quantity: p.quantity, unitPrice: p.line.unitPrice, vatRate: p.line.vatRate,
      warehouseCode: p.lot.warehouseCode, lotId: p.lot.id, debitAccount: paid ? '1111' : '131', revenueAccount: '5111', vatAccount: '33311', costAccount: '632', inventoryAccount: p.item.inventoryAccount || '1561',
      salesOrderLineId: p.line.id,
    }));
    const credit = paid ? {} : { paymentTerm: order.paymentTerm || this.sellerOf(order.customerId).paymentTerm, creditDays: order.creditDays ?? 30, dueDate: addDays(today(), order.creditDays ?? 30) };
    const voucher = await w.create('Lập chứng từ bán', '/sales-vouchers', async () => {
      const no = (await w.get('Lấy số chứng từ bán', '/sales-vouchers/next-numbers')).data;
      return {
        type: 1, isPaid: paid, paymentMethod: 'cash', isIssueStock: true, withInvoice: false, isInvoiced: false,
        voucherNo: paid ? '' : no.voucherNo, cashNo: paid ? no.cashNo : '', postingDate: today(), voucherDate: today(),
        issueNo: no.issueNo, issuePostingDate: today(), issueDate: today(), customerId: order.customerId, customerName: order.customerName,
        address: order.address, salesPersonId: order.salesPersonId ?? this.sellerOf(order.customerId).salesPersonId, ...credit,
        description: `[NV ảo] Xuất hàng theo đơn ${order.orderNo}`, currencyCode: 'VND', exchangeRate: 1, lines,
      };
    });
    const number = voucher.isPaid ? voucher.cashNo : voucher.voucherNo;
    w.count('Chứng từ bán');
    w.note(`Xuất bán ${number} cho đơn ${order.orderNo}: ${order.customerName}, ${parts.length} dòng${paid ? ', thu tiền ngay' : ', ghi nợ'}`);
    this.vouchers.push({ id: voucher.id, number });
    await this.verifyDelivery(order, voucher, parts, lotsBefore, number);
  }

  async verifyDelivery(order, voucher, parts, lotsBefore, number) {
    const w = this.w;
    const waiting = voucher.lines.filter((l) => l.waiting).length;
    w.verify(`${number}: mọi dòng đã lấy được lô`, waiting === 0, `${waiting} dòng thành "chờ hàng"`);
    const noCost = voucher.lines.filter((l) => !(l.costAmount > 0));
    w.verify(`${number}: có giá vốn`, noCost.length === 0, `dòng không có giá vốn: ${noCost.map((l) => l.itemCode).join(', ')}`);

    for (const [itemId, before] of lotsBefore) {
      const used = parts.filter((p) => p.item.id === itemId);
      if (!used.length) continue;
      const after = (await w.get('Xem lại tồn theo lô', `/sales-vouchers/available-lots/${itemId}`)).data;
      for (const lotId of new Set(used.map((p) => p.lot.id))) {
        const sold = used.filter((p) => p.lot.id === lotId).reduce((s, p) => s + p.quantity, 0);
        const was = before.find((l) => l.id === lotId).remaining;
        const now = after.find((l) => l.id === lotId)?.remaining ?? 0;
        // Người khác có thể vừa bán cùng lô nên chỉ sai khi tồn không giảm đủ.
        w.verify(`${number}: tồn lô ${used[0].item.code} giảm đúng`, now <= was - sold + 0.001, `trước ${was}, bán ${sold}, còn ${now}`);
      }
    }
    const after = (await w.get('Xem lại đơn đặt hàng', `/sales-orders/${order.id}`)).data;
    for (const lineId of new Set(parts.map((p) => p.line.id))) {
      const sold = parts.filter((p) => p.line.id === lineId).reduce((s, p) => s + p.quantity, 0);
      const before = order.lines.find((l) => l.id === lineId);
      const now = after.lines.find((l) => l.id === lineId);
      w.verify(`Đơn ${order.orderNo}: số đã giao của ${before.itemCode}`, !!now && now.deliveredQuantity >= before.deliveredQuantity + sold - 0.001, `trước ${before.deliveredQuantity}, giao thêm ${sold}, đơn ghi ${now?.deliveredQuantity}`);
    }
    if (after.lines.every((l) => l.deliveredQuantity >= l.quantity - 0.00001)) this.openOrders.delete(order.id);
    const list = (await w.get('Mở danh sách chứng từ bán', `/sales-vouchers?from=${today()}&to=${today()}`)).data;
    w.verify(`${number}: có trong danh sách của người lập`, list.some((v) => v.id === voucher.id), 'không thấy trong danh sách hôm nay');
  }

  /* ---------- Khách đổi ý, trả hàng ---------- */

  async changeOrder() {
    const w = this.w;
    if (!this.openOrders.size) return this.browse();
    const [orderId] = pick([...this.openOrders]);
    const order = (await w.get('Mở đơn đặt hàng', `/sales-orders/${orderId}`)).data;
    if (order.vouchers.length || order.status === 'completed' || order.status === 'cancelled') return this.browse();
    await w.think(`Khách gọi đổi số lượng đơn ${order.orderNo}`, 30, 80);
    const index = Math.floor(Math.random() * order.lines.length);
    const quantity = pick(QUANTITIES.filter((q) => q !== order.lines[index].quantity));
    const { id: _id, orderNo, ...rest } = order;
    const seller = this.sellerOf(order.customerId);
    const res = await w.session.call('PUT', `/sales-orders/${orderId}`, { ...rest, orderNo, salesPersonId: rest.salesPersonId ?? seller.salesPersonId, paymentTerm: rest.paymentTerm ?? seller.paymentTerm, creditDays: rest.creditDays ?? seller.creditDays, lines: order.lines.map((l, i) => (i === index ? { ...l, quantity } : l)) });
    w.check(res, 'Sửa đơn đặt hàng');
    w.count('Sửa đơn');
    w.note(`Sửa đơn ${orderNo}: ${order.lines[index].itemCode} còn ${quantity}`);
    w.verify(`Đơn ${orderNo}: số lượng sau khi sửa`, res.data.lines.some((l) => l.itemCode === order.lines[index].itemCode && l.quantity === quantity), 'số lượng không đổi');
  }

  async returnGoods() {
    const w = this.w;
    await w.think('Khách báo trả lại một phần hàng', 30, 80);
    const sources = (await w.get('Chọn chứng từ để trả lại', '/sales-returns/sources?type=1')).data;
    const usable = sources.filter((s) => s.available >= 1 && s.postingDate === today());
    if (!usable.length) return w.note('Không có hàng nào trả được, bỏ qua');
    const source = pick(usable);
    const item = this.byCode.get(source.itemCode);
    const ret = await w.create('Lập phiếu hàng bán trả lại', '/sales-returns', async () => {
      const no = (await w.get('Lấy số phiếu trả lại', '/sales-returns/next-numbers')).data;
      return {
        type: 1, settlement: 'offsetDebt', isStockIn: true, priceMode: 'fromIssue', customerId: source.customerId, customerName: source.customerName, salesPersonId: this.sellerOf(source.customerId).salesPersonId,
        postingDate: today(), voucherDate: today(), debitNo: no.debitNo, receiptNo: no.receiptNo, currencyCode: 'VND', exchangeRate: 1, description: '[NV ảo] Khách trả hàng',
        lines: [{
          itemCode: source.itemCode, itemName: source.itemName, unit: source.unit, quantity: 1, unitPrice: source.unitPrice, discountRate: source.discountRate, vatRate: source.vatRate,
          returnAccount: '5212', settleAccount: '131', vatAccount: '33311', salesVoucherLineId: String(source.id).split('.')[0], warehouseCode: source.warehouseCode,
          inventoryAccount: item?.inventoryAccount || '1561', costAccount: '632', unitCost: source.unitCost,
        }],
      };
    });
    w.count('Trả lại hàng');
    w.note(`Nhận trả lại 1 ${source.unit} ${source.itemCode} của ${source.voucherNo} (${ret.debitNo})`);
  }

  /* ---------- Việc xem, tra cứu ---------- */

  async browse() {
    const w = this.w;
    const range = `from=${monthStart()}&to=${today()}`;
    const report = (id) => () => w.post('Xem báo cáo bán hàng', '/reports/run', { id, params: { from: monthStart(), to: today(), noticeDate: today() } });
    const [label, run] = pick([
      ['Xem lại các đơn đặt hàng trong tháng', () => w.get('Mở danh sách đơn đặt hàng', `/sales-orders?${range}`)],
      ['Xem lại chứng từ bán trong tháng', () => w.get('Mở danh sách chứng từ bán', `/sales-vouchers?${range}`)],
      ['Tra tồn kho để trả lời khách', () => w.get('Tra tồn kho', '/stock/overview')],
      ['Hỏi tiến độ giao hàng', () => w.get('Xem đơn đi giao', '/delivery/shipments')],
      ['Xem công nợ khách', () => w.get('Xem công nợ phải thu', `/debts/receivable?asOf=${today()}`)],
      ['Xem báo cáo tổng hợp bán hàng', report('salesSummary')],
      ['Xem sổ chi tiết bán hàng', report('salesDetail')],
    ]);
    await w.think(label, 20, 60);
    await run();
    w.count('Lượt tra cứu');
    w.note(label);
  }

  /** Tổ bán không được mở chứng từ của người khác. */
  async checkPrivacy(othersVoucherId) {
    if (!othersVoucherId) return;
    const res = await this.w.session.call('GET', `/sales-vouchers/${othersVoucherId}`);
    this.w.verify('Phân quyền: tổ bán không mở được chứng từ người khác', res.status === 404, `mở chứng từ của người khác trả về HTTP ${res.status}`);
    // Lần gọi này được đếm ở "lỗi người dùng" (4xx) trên trang giám sát, ghi rõ để không hiểu nhầm.
    if (res.status === 404) this.w.note('Thử mở chứng từ của người khác: bị chặn đúng (404)');
  }
}
