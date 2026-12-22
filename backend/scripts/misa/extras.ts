/** Phần còn lại: mục thu/chi, mã thống kê, biểu thuế, loại tiền và tỷ giá, ảnh vật tư, giá bán gần nhất theo khách. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql, type Transaction } from 'kysely';
import type { DB } from '@/db/schema';
import { chunks, day, money, note, num, read, text, uniqueCodes, type Row } from './source';

type Trx = Transaction<DB>;

/** Danh mục của MISA: cha trước con, mã không trùng trong cùng loại. */
async function catalog(trx: Trx, kindOf: (row: Row) => string, rows: Row[], attrs: (row: Row) => Record<string, unknown>) {
  const unique = uniqueCodes();
  const codeOf = new Map(rows.map((r) => [r.id as string, unique(text(r.code, 45))]));
  for (const r of [...rows].sort((a, b) => num(a.grade) - num(b.grade))) {
    const code = codeOf.get(r.id)!;
    await trx
      .insertInto('catalogEntry')
      .values({ kind: kindOf(r), code, name: text(r.name) || code, description: text(r.description, 500) || null, parentCode: (r.parentId && codeOf.get(r.parentId)) || null, isActive: !r.inactive, attrs: JSON.stringify(attrs(r)) })
      .onConflict((oc) => oc.columns(['kind', 'code']).doNothing())
      .execute();
  }
}

async function catalogs(trx: Trx) {
  await catalog(
    trx,
    (r) => (num(r.type) === 1 ? 'CASH_FLOW_PAYMENT' : 'CASH_FLOW_RECEIPT'),
    read(`SELECT BudgetItemID id, ParentID parentId, BudgetItemCode code, BudgetItemName name, BudgetItemType type, Grade grade, Description description, Inactive inactive FROM BudgetItem ORDER BY BudgetItemCode`),
    () => ({ recurring: false }),
  );
  await catalog(trx, () => 'STAT_CODE', read(`SELECT ListItemID id, ParentID parentId, ListItemCode code, ListItemName name, Grade grade, Description description, Inactive inactive FROM ListItem ORDER BY ListItemCode`), () => ({}));
  const tax = (r: Row) => ({ unit: text(r.unit, 50), rate: Math.max(num(r.rate), 0), provincePrice: Math.max(num(r.vatPrice), 0), ministryPrice: 0 });
  await catalog(
    trx,
    () => 'TAX_SPECIAL',
    read(`SELECT InventoryCategorySpecialTaxID id, ParentID parentId, InventoryCategorySpecialTaxCode code, InventoryCategorySpecialTaxName name, Unit unit, TaxRate rate, Grade grade, Inactive inactive FROM InventoryItemCategorySpecialTax ORDER BY SortMISACodeID`),
    tax,
  );
  await catalog(
    trx,
    () => 'TAX_RESOURCE',
    read(`SELECT ResourcesTaxTableID id, ParentID parentId, ResourcesTaxTableCode code, ResourcesTaxTableName name, Unit unit, TaxRate rate, VATPrice vatPrice, Grade grade, Inactive inactive FROM ResourcesTaxTable ORDER BY SortMISACodeID`),
    tax,
  );
}

/** Loại tiền MISA chưa có trong phần mềm (giữ trạng thái theo dõi như MISA) và bảng tỷ giá. */
async function currencies(trx: Trx) {
  const have = new Set((await trx.selectFrom('catalogEntry').select('code').where('kind', '=', 'CURRENCY').execute()).map((r) => r.code));
  const reading = { prefix: '', name: '', separator: '', subUnit: '', ratio: 100, suffix: '' };
  const attrs = JSON.stringify({ operator: '*', cashAccount: '', bankAccount: '', readingVi: reading, readingEn: reading, denominations: [] });
  for (const c of read(`SELECT CurrencyID code, CurrencyName name, Inactive inactive FROM CCY ORDER BY CurrencyID`)) {
    const code = text(c.code, 3).toUpperCase();
    if (!/^[A-Z]{3}$/.test(code) || have.has(code)) continue;
    have.add(code);
    await trx.insertInto('catalogEntry').values({ kind: 'CURRENCY', code, name: text(c.name) || code, isActive: !c.inactive, attrs }).execute();
  }
  const rates = new Map<string, { currencyCode: string; effectiveDate: string; buyRate: number; sellRate: number; note: string | null }>();
  for (const r of read(`SELECT CurrencyID code, CONVERT(char(10), ApplyDate, 23) date, BuyingExchangeRateTransfer buy, SellingExchangeRate sell, Description note FROM CCYDetailExchangeRate ORDER BY ApplyDate, UpdateDate`)) {
    const currencyCode = text(r.code, 3).toUpperCase();
    const buyRate = num(r.buy) || num(r.sell);
    const sellRate = num(r.sell) || num(r.buy);
    if (currencyCode === 'VND' || !have.has(currencyCode) || !(buyRate > 0) || !day(r.date)) continue;
    rates.set(`${currencyCode}|${r.date}`, { currencyCode, effectiveDate: day(r.date)!, buyRate, sellRate, note: text(r.note, 255) || null });
  }
  for (const part of chunks([...rates.values()])) await trx.insertInto('exchangeRate').values(part).onConflict((oc) => oc.doNothing()).execute();
}

/**
 * Ảnh vật tư: MISA lưu ảnh gốc (trung bình 500 KB) trong CSDL; thu nhỏ còn tối đa 480 điểm ảnh, JPEG.
 * Dùng `sips` có sẵn trên macOS; ảnh tạm nằm trong thư mục riêng và bị xóa ngay sau đó.
 */
async function images(trx: Trx, itemOf: Map<string, string>) {
  const ids = read(`SELECT InventoryItemID id FROM InventoryItem WHERE Image IS NOT NULL ORDER BY InventoryItemID`).map((r) => r.id as string);
  const dir = mkdtempSync(join(tmpdir(), 'misa-anh-'));
  try {
    const source = join(dir, 'goc');
    const small = join(dir, 'nho');
    mkdirSync(source);
    mkdirSync(small);
    let done = 0;
    for (const part of chunks(ids, 100)) {
      if (part.some((id) => !/^[0-9A-Fa-f-]{36}$/.test(id))) throw new Error('Mã vật tư MISA không hợp lệ.');
      const rows = read(`SELECT InventoryItemID id, Image image FROM InventoryItem WHERE InventoryItemID IN (${part.map((id) => `'${id}'`).join(',')})`);
      for (const r of rows) writeFileSync(join(source, `${r.id}`), Buffer.from(r.image as string, 'base64'));
      try {
        execFileSync('sips', ['-Z', '480', '-s', 'format', 'jpeg', '-s', 'formatOptions', '70', ...rows.map((r) => join(source, `${r.id}`)), '--out', small], { stdio: 'ignore' });
      } catch {
        // Một ảnh hỏng làm sips báo lỗi; các ảnh còn lại vẫn được xử lý, ảnh hỏng được đếm ở dưới.
      }
      for (const r of rows) {
        const itemId = itemOf.get(r.id);
        let data = '';
        try {
          data = `data:image/jpeg;base64,${readFileSync(join(small, `${r.id}`)).toString('base64')}`;
        } catch {
          data = '';
        }
        if (!itemId || !data || data.length > 400_000) {
          note('Ảnh vật tư không chuyển được (bỏ qua)');
          continue;
        }
        await trx.updateTable('item').set({ imageData: data }).where('itemId', '=', itemId).execute();
        done++;
      }
      rmSync(source, { recursive: true, force: true });
      rmSync(small, { recursive: true, force: true });
      mkdirSync(source);
      mkdirSync(small);
    }
    console.log(`  ${done}/${ids.length} ảnh`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Giá bán gần nhất của từng khách (đơn giá chưa thuế, như đơn giá trên chứng từ bán). Giá đã ghi từ chứng từ, báo giá thì giữ. */
async function customerPrices(trx: Trx, maps: { unitOf: Map<string, string>; itemOf: Map<string, string>; objectOf: Map<string, string> }, asOf: string) {
  const mainUnit = new Map((await trx.selectFrom('item').select(['itemId', 'mainUnit']).execute()).map((i) => [i.itemId, i.mainUnit]));
  const rows = new Map<string, { accountObjectId: string; itemId: string; unit: string; unitPrice: number; source: string; updatedAt: Date }>();
  const updatedAt = new Date(`${asOf}T00:00:00+07:00`);
  for (const p of read(`SELECT InventoryItemID itemId, AccountingObjectID objectId, UnitID unitId, UnitPrice price FROM HistoryRecentPrice WHERE UnitPrice > 0`)) {
    const itemId = maps.itemOf.get(p.itemId);
    const accountObjectId = maps.objectOf.get(p.objectId);
    if (!itemId || !accountObjectId) {
      note('Giá bán gần nhất không còn khách hoặc vật tư (bỏ qua)');
      continue;
    }
    const name = p.unitId ? maps.unitOf.get(p.unitId) : undefined;
    const unit = name && name !== mainUnit.get(itemId) ? name : '';
    rows.set(`${accountObjectId}|${itemId}|${unit}`, { accountObjectId, itemId, unit, unitPrice: money(num(p.price)), source: 'SALE', updatedAt });
  }
  for (const part of chunks([...rows.values()], 2000)) await trx.insertInto('customerPrice').values(part).onConflict((oc) => oc.doNothing()).execute();
}

type Entry = Row & { details?: Row[] };

async function setting(trx: Trx, key: string, change: (list: Entry[]) => void) {
  const row = await trx.selectFrom('appSetting').select('settingValue').where('settingKey', '=', key).executeTakeFirst();
  const list = (row?.settingValue ?? []) as Entry[];
  change(list);
  const settingValue = JSON.stringify(list);
  await trx.insertInto('appSetting').values({ settingKey: key, settingValue }).onConflict((oc) => oc.column('settingKey').doUpdateSet({ settingValue })).execute();
}

/** So tên không phân biệt hoa thường, loại gạch ngang và số dấu cách. */
const same = (value: unknown) => String(value ?? '').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim().toLocaleLowerCase('vi');
const nextId = (list: Row[], prefix: string) => `${prefix}-${Math.max(0, ...list.map((r) => Number(String(r.id).split('-').pop()) || 0)) + 1}`;

/** Tài khoản ngầm định (lấy giá trị MISA, giữ mục chỉ phần mềm có) và định khoản tự động (theo đúng danh sách MISA). */
async function accountLists(trx: Trx, account: (no: unknown) => string) {
  const defaults = read(`SELECT RefType type, RefTypeName name, ColumnCaption caption, DefaultValue value, FilterCondition filter FROM AccountDefault ORDER BY RefType, SortOrder`);
  await setting(trx, 'list:default-accounts', (list) => {
    for (const r of defaults) {
      if (!text(r.name) || !text(r.caption)) continue;
      let entry = list.find((e) => same(e.name) === same(r.name));
      if (!entry) list.push((entry = { id: nextId(list, 'da'), name: text(r.name), details: [] }));
      const details = (entry.details ??= []);
      const filterAccounts = [...new Set(String(r.filter ?? '').split(';').map((no) => account(no)).filter(Boolean))];
      const defaultAccount = account(r.value);
      if (defaultAccount && filterAccounts.length && !filterAccounts.includes(defaultAccount)) filterAccounts.push(defaultAccount);
      const detail = details.find((d) => same(d.column) === same(r.caption));
      if (detail) Object.assign(detail, { filterAccounts, defaultAccount });
      else details.push({ id: `${entry.id}-d${details.length + 1}`, column: text(r.caption), filterAccounts, defaultAccount });
    }
  });

  const postings = read(`SELECT AutoBusinessName name, VoucherType type, DebitAccount debit, CreditAccount credit FROM AutoBusiness ORDER BY VoucherType, AutoBusinessName`);
  await setting(trx, 'list:auto-postings', (list) => {
    // Loại chứng từ của MISA là số; suy ra từ các định khoản trùng tên đã có trong phần mềm.
    const votes = new Map<number, Map<string, number>>();
    for (const p of postings) {
      for (const e of list.filter((x) => same(x.name) === same(p.name))) {
        const count = votes.get(num(p.type)) ?? new Map<string, number>();
        votes.set(num(p.type), count.set(e.docType, (count.get(e.docType) ?? 0) + 1));
      }
    }
    const docTypeOf = (type: number) => [...(votes.get(type) ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0];
    // Thay cả danh sách bằng của MISA: gộp với mục dựng sẵn thì trùng vì tên viết hơi khác.
    const rows = postings.flatMap((p) => {
      const docType = docTypeOf(num(p.type));
      if (!docType) return (note('Định khoản tự động không xác định được loại chứng từ (bỏ)'), []);
      return [{ docType, name: text(p.name), debitAccount: account(p.debit), creditAccount: account(p.credit) }];
    });
    list.splice(0, list.length, ...rows.map((r, i) => ({ id: `ap-${i + 1}`, ...r })));
  });
}

export async function importExtras(trx: Trx, maps: { unitOf: Map<string, string>; itemOf: Map<string, string>; objectOf: Map<string, string>; account: (no: unknown) => string }, asOf: string) {
  console.log('Đọc tài khoản ngầm định, định khoản tự động...');
  await accountLists(trx, maps.account);
  console.log('Đọc mục thu/chi, mã thống kê, biểu thuế...');
  await catalogs(trx);
  console.log('Đọc loại tiền, tỷ giá...');
  await currencies(trx);
  console.log('Đọc ảnh vật tư...');
  await images(trx, maps.itemOf);
  console.log('Đọc giá bán gần nhất theo khách...');
  await customerPrices(trx, maps, asOf);
  await sql`ANALYZE item`.execute(trx);
  await sql`ANALYZE customer_price`.execute(trx);
}
