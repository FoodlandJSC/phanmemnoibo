/**
 * Đối soát số liệu: kiểm tra chéo giữa chứng từ, kho và sổ cái bằng SQL đọc thẳng CSDL.
 * Trạng thái: ok | warn | fail | info.
 */
const money = (n) => Math.round(n).toLocaleString('vi-VN');
const raw = async (db, sql) => (await db.query(sql)).rows;

/** Phép kiểm tra "không được có dòng nào": có dòng là lỗi. */
function none(id, group, title, question, query, failText, status = 'fail') {
  return {
    id, group, title, question,
    run: async (db) => {
      const rows = await query(db);
      return rows.length === 0 ? { status: 'ok', summary: 'Không có trường hợp nào.' } : { status, summary: `${rows.length} ${failText}`, count: rows.length, sample: rows.slice(0, 10) };
    },
  };
}

/** Phép kiểm tra hai số phải bằng nhau (sai lệch dưới 1 đồng là khớp). */
function equal(id, group, title, question, query, labels) {
  return {
    id, group, title, question,
    run: async (db) => {
      const { a, b } = await query(db);
      const diff = Math.round((a - b) * 100) / 100;
      return Math.abs(diff) < 1
        ? { status: 'ok', summary: `Khớp: ${labels[0]} = ${labels[1]} = ${money(a)}.` }
        : { status: 'fail', summary: `Lệch ${money(diff)}: ${labels[0]} ${money(a)}, ${labels[1]} ${money(b)}.`, count: 1, sample: [{ [labels[0]]: a, [labels[1]]: b, 'Chênh lệch': diff }] };
    },
  };
}

const CHECKS = [
  equal('sales-revenue', 'Bán hàng', 'Doanh thu chứng từ bán = doanh thu sổ cái', 'Tiền hàng sau chiết khấu trên chứng từ bán đã ghi sổ có bằng sổ cái (ghi có TK 511 trừ chiết khấu ghi nợ TK 521) không?',
    async (db) => {
      const [r] = await raw(db, `SELECT (SELECT COALESCE(SUM(l.amount - l.discount_amount), 0) FROM sales_voucher_line l JOIN sales_voucher v ON v.sales_voucher_id = l.sales_voucher_id WHERE v.is_posted)::text AS a, (SELECT COALESCE(SUM(CASE WHEN credit_account LIKE '511%' THEN amount ELSE 0 END - CASE WHEN debit_account LIKE '521%' THEN amount ELSE 0 END), 0) FROM general_ledger WHERE ref_type = 'SALES_VOUCHER')::text AS b`);
      return { a: Number(r.a), b: Number(r.b) };
    }, ['Chứng từ bán', 'Sổ cái TK 511 trừ 521']),
  equal('sales-vat', 'Bán hàng', 'Thuế GTGT đầu ra chứng từ = sổ cái', 'Thuế GTGT trên chứng từ bán có bằng số ghi có TK 3331 trong sổ cái không?',
    async (db) => {
      const [r] = await raw(db, `SELECT (SELECT COALESCE(SUM(l.vat_amount), 0) FROM sales_voucher_line l JOIN sales_voucher v ON v.sales_voucher_id = l.sales_voucher_id WHERE v.is_posted)::text AS a, (SELECT COALESCE(SUM(amount), 0) FROM general_ledger WHERE ref_type = 'SALES_VOUCHER' AND credit_account LIKE '3331%')::text AS b`);
      return { a: Number(r.a), b: Number(r.b) };
    }, ['Chứng từ bán', 'Sổ cái TK 3331']),
  equal('purchase-vat', 'Mua hàng', 'Thuế GTGT đầu vào chứng từ = sổ cái', 'Thuế GTGT trên chứng từ mua có bằng số ghi nợ TK 133 trong sổ cái không?',
    async (db) => {
      const [r] = await raw(db, `SELECT (SELECT COALESCE(SUM(vat_amount), 0) FROM purchase_voucher_line)::text AS a, (SELECT COALESCE(SUM(amount), 0) FROM general_ledger WHERE ref_type = 'PURCHASE_VOUCHER' AND debit_account LIKE '133%')::text AS b`);
      return { a: Number(r.a), b: Number(r.b) };
    }, ['Chứng từ mua', 'Sổ cái TK 133']),
  none('sales-without-gl', 'Bán hàng', 'Chứng từ bán đã lưu nhưng chưa vào sổ cái', 'Có chứng từ bán nào có dòng hàng mà không có bút toán nào trong sổ cái không?',
    (db) => raw(db, `SELECT v.voucher_no AS "Số chứng từ", v.posting_date::text AS "Ngày" FROM sales_voucher v WHERE v.is_posted AND EXISTS (SELECT 1 FROM sales_voucher_line l WHERE l.sales_voucher_id = v.sales_voucher_id AND (l.amount > 0 OR l.vat_amount > 0)) AND NOT EXISTS (SELECT 1 FROM general_ledger g WHERE g.ref_type = 'SALES_VOUCHER' AND g.ref_id = v.sales_voucher_id) ORDER BY v.posting_date DESC LIMIT 50`),
    'chứng từ bán chưa có bút toán.'),
  none('purchase-without-gl', 'Mua hàng', 'Chứng từ mua đã lưu nhưng chưa vào sổ cái', 'Có chứng từ mua nào có dòng hàng mà không có bút toán nào trong sổ cái không?',
    (db) => raw(db, `SELECT COALESCE(v.voucher_no, v.doc_no) AS "Số chứng từ", COALESCE(v.voucher_posting_date, v.posting_date)::text AS "Ngày" FROM purchase_voucher v WHERE v.is_posted AND EXISTS (SELECT 1 FROM purchase_voucher_line l WHERE l.purchase_voucher_id = v.purchase_voucher_id AND l.amount - l.discount_amount + l.vat_amount > 0) AND NOT EXISTS (SELECT 1 FROM general_ledger g WHERE g.ref_type = 'PURCHASE_VOUCHER' AND g.ref_id = v.purchase_voucher_id) ORDER BY v.posting_date DESC LIMIT 50`),
    'chứng từ mua chưa có bút toán.'),
  none('negative-lot', 'Kho', 'Lô hàng bị xuất quá số nhập (tồn âm)', 'Có lô nhập nào đã xuất nhiều hơn số lượng nhập không?',
    (db) => raw(db, `SELECT i.item_code AS "Mã hàng", COALESCE(r.lot_no, '') AS "Số lô", (r.main_quantity - COALESCE(SUM(a.quantity), 0))::text AS "Tồn" FROM stock_receipt_line r JOIN item i ON i.item_id = r.item_id LEFT JOIN stock_issue_allocation a ON a.stock_receipt_line_id = r.line_id GROUP BY r.line_id, i.item_code, r.lot_no, r.main_quantity HAVING r.main_quantity - COALESCE(SUM(a.quantity), 0) < -0.0001 LIMIT 50`),
    'lô bị tồn âm.'),
  none('issue-allocation', 'Kho', 'Dòng xuất kho phân bổ lô không đủ số lượng', 'Số lượng xuất trên từng dòng phiếu xuất có bằng tổng số lượng đã lấy từ các lô không (trừ dòng chờ hàng về)?',
    (db) => raw(db, `SELECT i.item_code AS "Mã hàng", il.main_quantity::text AS "Số lượng xuất", COALESCE((SELECT SUM(quantity) FROM stock_issue_allocation a WHERE a.stock_issue_line_id = il.line_id), 0)::text AS "Đã phân bổ lô" FROM stock_issue_line il JOIN item i ON i.item_id = il.item_id WHERE NOT il.is_waiting_stock AND ABS(il.main_quantity - COALESCE((SELECT SUM(quantity) FROM stock_issue_allocation a WHERE a.stock_issue_line_id = il.line_id), 0)) > 0.0001 LIMIT 50`),
    'dòng xuất kho chưa phân bổ đủ lô.'),
  none('gl-unknown-account', 'Sổ cái', 'Bút toán dùng tài khoản không có trong hệ thống tài khoản', 'Mọi tài khoản Nợ, Có trong sổ cái có nằm trong danh mục tài khoản không?',
    (db) => raw(db, `SELECT g.doc_no AS "Số chứng từ", g.debit_account AS "TK Nợ", g.credit_account AS "TK Có" FROM general_ledger g WHERE NOT EXISTS (SELECT 1 FROM account a WHERE a.account_no = g.debit_account) OR NOT EXISTS (SELECT 1 FROM account a WHERE a.account_no = g.credit_account) LIMIT 50`),
    'bút toán có tài khoản lạ.'),
  none('gl-amount', 'Sổ cái', 'Bút toán có số tiền bằng 0 hoặc âm', 'Có bút toán nào số tiền không dương không?',
    (db) => raw(db, `SELECT doc_no AS "Số chứng từ", debit_account AS "TK Nợ", credit_account AS "TK Có", amount::text AS "Số tiền" FROM general_ledger WHERE amount <= 0 LIMIT 50`),
    'bút toán số tiền không hợp lệ.', 'warn'),
  {
    id: 'opening-balanced', group: 'Số dư đầu kỳ', title: 'Số dư đầu kỳ cân Nợ = Có', question: 'Tổng số dư Nợ đầu kỳ (tài khoản, ngân hàng, công nợ) có bằng tổng số dư Có không?',
    run: async (db) => {
      const [r] = await raw(db, `SELECT COALESCE(SUM(debit), 0)::text AS d, COALESCE(SUM(credit), 0)::text AS c FROM opening_balance`);
      const d = Number(r.d);
      const c = Number(r.c);
      if (d === 0 && c === 0) return { status: 'info', summary: 'Chưa nhập số dư đầu kỳ.' };
      return Math.abs(d - c) < 1 ? { status: 'ok', summary: `Cân: Nợ = Có = ${money(d)}.` } : { status: 'fail', summary: `Lệch ${money(d - c)}: Nợ ${money(d)}, Có ${money(c)}.`, count: 1, sample: [{ Nợ: d, Có: c, 'Chênh lệch': d - c }] };
    },
  },
  none('future-vouchers', 'Dữ liệu', 'Chứng từ có ngày hạch toán ở tương lai', 'Có chứng từ nào ghi ngày chưa tới không (thường do gõ nhầm năm)?',
    (db) => raw(db, `SELECT 'Bán' AS "Loại", doc_no AS "Số chứng từ", posting_date::text AS "Ngày" FROM sales_voucher WHERE posting_date > CURRENT_DATE UNION ALL SELECT 'Mua', doc_no, posting_date::text FROM purchase_voucher WHERE posting_date > CURRENT_DATE UNION ALL SELECT 'Quỹ', doc_no, posting_date::text FROM cash_voucher WHERE posting_date > CURRENT_DATE LIMIT 50`),
    'chứng từ ngày ở tương lai.', 'warn'),
  {
    id: 'period', group: 'Hệ thống', title: 'Kỳ kế toán và khóa sổ', question: 'Ngày số dư đầu kỳ và ngày khóa sổ hiện tại là gì?',
    run: async (db) => {
      const rows = await raw(db, `SELECT setting_key, setting_value FROM app_setting WHERE setting_key IN ('opening_date', 'lock_date')`);
      const get = (k) => String(rows.find((r) => r.setting_key === k)?.setting_value ?? '').replace(/"/g, '') || 'chưa đặt';
      return { status: 'info', summary: `Đầu kỳ: ${get('opening_date')}. Khóa sổ đến: ${get('lock_date')}.` };
    },
  },
  {
    id: 'migrations', group: 'Hệ thống', title: 'Phiên bản CSDL', question: 'CSDL đã chạy tới migration nào?',
    run: async (db) => {
      const [r] = await raw(db, `SELECT COUNT(*)::text AS n, MAX(name) AS last FROM schema_migrations`);
      return { status: 'info', summary: `${r.n} migration, mới nhất: ${r.last}.` };
    },
  },
];

/** Chạy mọi phép đối soát; một phép lỗi không làm hỏng các phép khác. */
export async function runChecks(db) {
  const out = [];
  for (const check of CHECKS) {
    const started = performance.now();
    let outcome;
    try {
      outcome = await check.run(db);
    } catch (error) {
      outcome = { status: 'fail', summary: `Không chạy được phép kiểm tra: ${error.message}` };
    }
    out.push({ id: check.id, group: check.group, title: check.title, question: check.question, status: outcome.status, summary: outcome.summary, count: outcome.count ?? 0, sample: outcome.sample ?? [], ms: Math.round(performance.now() - started) });
  }
  return out;
}
