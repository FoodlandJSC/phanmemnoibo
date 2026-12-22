/**
 * Nạp MỘT LẦN dữ liệu từ CSDL MISA SME (đã attach vào SQL Server tạm) vào CSDL của phần mềm.
 * Không phải tích hợp MISA. Cách chạy: xem README.md cùng thư mục.
 *
 * Biến môi trường: MISA_TARGET_DATABASE_URL (bắt buộc, CSDL đã migrate và seed, chưa có vật tư, đối tượng),
 * MISA_CONTAINER (mặc định foodland-misa-tmp), MISA_DATABASE (mặc định misa).
 */
import { sql, type Transaction } from 'kysely';
import type { Actor } from '@/common/auth-context';
import { createDb } from '@/db/client';
import type { DB } from '@/db/schema';
import { AuditService } from '@/modules/audit/audit.service';
import { DebtsService } from '@/modules/ledger/debts.service';
import { offsetOldestFirst } from './offsets';
import { ItemsService, itemSchema, type ItemInput } from '@/modules/masterdata/items.service';
import { objectSchema, toColumns } from '@/modules/objects/objects.mapper';
import { OpeningService, type StockLineInput } from '@/modules/opening/opening.service';
import { importDocuments, SPLIT_NOTE } from './documents';
import { importExtras } from './extras';
import { importHistory } from './history';
import { chunks, day, groupBy, money, note, notes, num, rate, read, sides, text, type Row } from './source';

const target = process.env.MISA_TARGET_DATABASE_URL;
if (!target) throw new Error('Đặt MISA_TARGET_DATABASE_URL (CSDL đích).');

const NO_UNIT = 'Chưa khai báo';
const ROOT_DEPARTMENT = 'FL';

/** Danh mục dạng cây của MISA: cha trước con; trả về bảng id MISA -> mã. */
async function importTree(trx: Transaction<DB>, kind: string, rows: Row[], attrs: Record<string, unknown>, rootCode?: string) {
  const codeOf = new Map<string, string>();
  for (const r of rows) codeOf.set(r.id, rootCode && !r.parentId ? rootCode : text(r.code, 50));
  const sorted = [...rows].sort((a, b) => num(a.grade) - num(b.grade));
  for (const r of sorted) {
    const code = codeOf.get(r.id)!;
    if (rootCode && code === rootCode) continue;
    const parentCode = r.parentId ? (codeOf.get(r.parentId) ?? rootCode ?? null) : null;
    await trx
      .insertInto('catalogEntry')
      .values({ kind, code, name: text(r.name) || code, parentCode, isActive: !r.inactive, attrs: JSON.stringify(attrs) })
      .onConflict((oc) => oc.columns(['kind', 'code']).doNothing())
      .execute();
  }
  return codeOf;
}

/** ";/127/2/;/29/;" -> mã các nhóm. */
function groupCodes(list: unknown, byPath: Map<string, string>) {
  const codes: string[] = [];
  for (const path of String(list ?? '').split(';').map((p) => p.trim()).filter(Boolean)) {
    const code = byPath.get(path);
    if (code) codes.push(code);
    else note('Nhóm không tìm thấy (bỏ qua)');
  }
  return [...new Set(codes)];
}

/** Logo ngân hàng (base64 của ảnh gốc) thành data URL; quá lớn hoặc không nhận ra định dạng thì bỏ. */
function logo(base64: unknown) {
  const data = String(base64 ?? '');
  const type = ([['iVBOR', 'png'], ['/9j/', 'jpeg'], ['R0lG', 'gif'], ['Qk', 'bmp'], ['AAAB', 'x-icon']] as const).find(([head]) => data.startsWith(head))?.[1];
  if (data && (!type || data.length > 390_000)) note('Logo ngân hàng không nhận được (bỏ)');
  return type && data.length <= 390_000 ? `data:image/${type};base64,${data}` : '';
}

async function run(trx: Transaction<DB>) {
  const existing = await sql<{ n: string }>`SELECT ((SELECT COUNT(*) FROM item) + (SELECT COUNT(*) FROM account_object) + (SELECT COUNT(*) FROM opening_balance))::text AS n`.execute(trx.withoutPlugins());
  if (Number(existing.rows[0]!.n) > 0) throw new Error('CSDL đích đã có vật tư, đối tượng hoặc số dư. Chỉ nạp vào CSDL trống.');

  const user = await trx.selectFrom('appUser').select(['userId', 'userCode', 'email', 'fullName', 'roleCode']).where('roleCode', '=', 'ADMIN').executeTakeFirstOrThrow();
  const actor = { user: { id: user.userId, userCode: user.userCode, email: user.email, fullName: user.fullName, roleCode: user.roleCode }, ip: '127.0.0.1', computer: 'nap-du-lieu-misa', os: '', sessionId: '' } as unknown as Actor;

  /* ---------- Hệ thống tài khoản: thêm tài khoản MISA đang dùng mà phần mềm chưa có ---------- */
  // Cả hệ thống tài khoản theo MISA: tên (Việt, Anh, Trung, Hàn), tính chất, theo dõi chi tiết, ngừng theo dõi.
  const misaAccounts = read(`SELECT a.AccountNumber no, a.AccountName name, p.AccountNumber parent, a.AccountNameEnglish en, a.AccountNameChinese zh, a.AccountNameKorean ko, a.Description description,
      a.AccountCategoryKind category, a.Inactive inactive, a.IsPostableInForeignCurrency fx, a.DetailByBankAccount bank, a.DetailByAccountObject byObject, a.AccountObjectType objectType,
      a.DetailByListItem byStat, a.DetailByDepartment byDepartment, a.DetailByOrder byOrder, a.DetailByExpenseItem byExpense, a.DetailByContract byContract, a.DetailByPUContract byPuContract
    FROM Account a LEFT JOIN Account p ON p.AccountID = a.ParentID`);
  const misaAccount = new Map(misaAccounts.map((a) => [text(a.no, 20), a]));
  const existingAccounts = new Map((await trx.selectFrom('account').select(['accountNo', 'profile']).execute()).map((r) => [r.accountNo, r.profile as Row]));
  const accounts = new Set(existingAccounts.keys());
  const flag = (on: unknown) => (on ? 'warn' : null);
  // Cha có số ngắn hơn con nên xếp theo độ dài là cha vào trước.
  for (const no of [...misaAccount.keys()].sort((a, b) => a.length - b.length || a.localeCompare(b))) {
    const a = misaAccount.get(no)!;
    const before = existingAccounts.get(no);
    const profile = {
      nameEn: text(a.en) || (before?.nameEn ?? ''), nameZh: text(a.zh) || (before?.nameZh ?? ''), nameKo: text(a.ko) || (before?.nameKo ?? ''),
      // MISA: 0 = dư Nợ, 1 = dư Có, 2 = lưỡng tính.
      nature: ['debit', 'credit', 'both'][num(a.category)] ?? 'none',
      foreignCurrency: !!a.fx, trackBankAccount: !!a.bank, trackObject: !!a.byObject, objectKind: ['vendor', 'customer', 'employee'][num(a.objectType)] ?? 'customer',
      tracking: { statCode: flag(a.byStat), department: flag(a.byDepartment), salesOrder: flag(a.byOrder), expenseItem: flag(a.byExpense), salesContract: flag(a.byContract), purchaseContract: flag(a.byPuContract) },
    };
    const parentNo = text(a.parent, 20);
    const values = { accountName: text(a.name) || no, parentNo: accounts.has(parentNo) ? parentNo : null, description: text(a.description, 500) || null, isActive: !a.inactive, profile: JSON.stringify(profile) };
    if (before) await trx.updateTable('account').set(values).where('accountNo', '=', no).execute();
    else {
      await trx.insertInto('account').values({ accountNo: no, ...values }).execute();
      accounts.add(no);
      note('Tài khoản thêm mới từ MISA');
    }
  }
  const account = (no: unknown) => (accounts.has(text(no, 20)) ? text(no, 20) : '');

  /* ---------- Đơn vị tính, nhóm, điều khoản, cơ cấu tổ chức, ngân hàng ---------- */
  const units = read(`SELECT UnitID id, UnitName name, Description description, Inactive inactive FROM Unit`);
  const unitOf = new Map<string, string>();
  const unitByLower = new Map<string, string>();
  for (const u of units) {
    const name = text(u.name, 50);
    const known = unitByLower.get(name.toLocaleLowerCase('vi'));
    unitOf.set(u.id, known ?? name);
    if (known) continue;
    unitByLower.set(name.toLocaleLowerCase('vi'), name);
    await trx.insertInto('catalogEntry').values({ kind: 'UNIT', code: name, name, description: text(u.description, 500) || null, isActive: !u.inactive, attrs: '{}' }).onConflict((oc) => oc.columns(['kind', 'code']).doNothing()).execute();
  }

  const categories = read(`SELECT InventoryCategoryID id, ParentID parentId, MISACodeID path, InventoryCategoryCode code, InventoryCategoryName name, Grade grade, Inactive inactive FROM InventoryItemCategory`);
  const categoryOf = await importTree(trx, 'ITEM_CATEGORY', categories, {});
  const categoryByPath = new Map(categories.map((c) => [String(c.path), categoryOf.get(c.id)!]));

  const groups = read(`SELECT AccountObjectGroupID id, ParentID parentId, MISACodeID path, AccountObjectGroupCode code, AccountObjectGroupName name, Grade grade, Inactive inactive FROM AccountObjectGroup`);
  const groupOf = await importTree(trx, 'PARTNER_GROUP', groups, {});
  const groupByPath = new Map(groups.map((g) => [String(g.path), groupOf.get(g.id)!]));
  // Bảng liên kết của MISA có vài thành viên không có trong cột danh sách nhóm: lấy cả hai.
  const groupsOfObject = groupBy(read(`SELECT AccountObjectID id, AccountObjectGroupID groupId FROM AccountObjectBelongToGroup`), (r) => r.id as string);
  const categoriesOfItem = groupBy(read(`SELECT InventoryItemID id, InventoryCategoryID groupId FROM InventoryItemBelongToCategory`), (r) => r.id as string);
  const member = (listed: string[], links: Row[] | undefined, codeOf: Map<string, string>) => [...new Set([...listed, ...(links ?? []).flatMap((l) => codeOf.get(l.groupId) ?? [])])];

  const departments = read(`SELECT OrganizationUnitID id, ParentID parentId, OrganizationUnitCode code, OrganizationUnitName name, Grade grade, Inactive inactive FROM OrganizationUnit`);
  const departmentOf = await importTree(trx, 'DEPARTMENT', departments, { level: '', salaryExpenseAccount: '' }, ROOT_DEPARTMENT);

  const termOf = new Map<string, string>();
  for (const t of read(`SELECT PaymentTermID id, PaymentTermCode code, PaymentTermName name, DueTime due, DiscountTime discountDays, DiscountPercent rate, Inactive inactive FROM PaymentTerm`)) {
    const code = text(t.code, 50);
    termOf.set(t.id, code);
    await trx.insertInto('catalogEntry').values({ kind: 'PAYMENT_TERM', code, name: text(t.name), isActive: !t.inactive, attrs: JSON.stringify({ creditDays: num(t.due), discountDays: num(t.discountDays), discountRate: num(t.rate) }) }).onConflict((oc) => oc.columns(['kind', 'code']).doNothing()).execute();
  }

  const banks = new Map<string, { code: string; name: string }>();
  for (const b of read(`SELECT BankID id, BankCode code, BankName name, BankNameEnglish nameEn, Address address, Inactive inactive, Icon icon FROM Bank`)) {
    const code = text(b.code, 50);
    banks.set(b.id, { code, name: text(b.name) || code });
    await trx.insertInto('catalogEntry').values({ kind: 'BANK', code, name: text(b.name) || code, isActive: !b.inactive, attrs: JSON.stringify({ nameEn: text(b.nameEn), headOfficeAddress: text(b.address, 500), logo: logo(b.icon) }) }).onConflict((oc) => oc.columns(['kind', 'code']).doNothing()).execute();
  }

  /* ---------- Kho ---------- */
  const warehouseOf = new Map<string, { id: string; code: string }>();
  for (const s of read(`SELECT StockID id, StockCode code, StockName name, InventoryAccount account, Inactive inactive FROM Stock`)) {
    const code = text(s.code, 50);
    const row = await trx.insertInto('warehouse').values({ warehouseCode: code, warehouseName: text(s.name) || code, inventoryAccount: account(s.account) || null, isActive: !s.inactive }).returning('warehouseId').executeTakeFirstOrThrow();
    warehouseOf.set(s.id, { id: row.warehouseId, code });
  }

  /* ---------- Vật tư, hàng hóa ---------- */
  console.log('Đọc vật tư...');
  const conversions = read(`SELECT InventoryItemID itemId, UnitID unitId, ConvertRate rate, ExchangeRateOperator op, SalePrice1 p1, SalePrice2 p2, SalePrice3 p3, FixedSalePrice pf FROM InventoryItemUnitConvert ORDER BY InventoryItemID, SortOrder`);
  const conversionsOf = groupBy(conversions, (c) => c.itemId as string);
  const items = read(`SELECT InventoryItemID id, InventoryItemCode code, InventoryItemName name, InventoryItemType type, InventoryItemCategoryList cats, Description description, UnitID unitId,
      GuarantyPeriod warranty, MinimumStock minStock, InventoryItemSource origin, DefaultStockID stockId, InventoryAccount inventoryAccount, SaleAccount saleAccount, DiscountAccount discountAccount,
      SaleOffAccount allowanceAccount, ReturnAccount returnAccount, PurchaseDiscountRate discountRate, FixedUnitPrice purchasePrice, SalePrice1 p1, SalePrice2 p2, SalePrice3 p3, FixedSalePrice pf,
      IsUnitPriceAfterTax afterTax, TaxRate tax, ImportTaxRate importTax, ExportTaxRate exportTax, PurchaseDescription purchaseDescription, SaleDescription saleDescription, Inactive inactive,
      Specificity features, COGSAccount cogsAccount, IsSaleDiscount hasDiscount, IsFollowSerialNumber trackSpec
    FROM InventoryItem ORDER BY InventoryItemCode`);
  const specsOf = groupBy(read(`SELECT InventoryItemID itemId, SerialTypeName name, DisplayName label, Selected selected, AllowDuplicate duplicate FROM InventoryItemDetailSerialType ORDER BY InventoryItemID, SortOrder`), (r) => r.itemId as string);
  const tiersOf = groupBy(read(`SELECT InventoryItemID itemId, FromQuantity fromQuantity, ToQuantity toQuantity, DiscountRate rate FROM InventoryItemDetailDiscount ORDER BY InventoryItemID, SortOrder`), (r) => r.itemId as string);
  const itemType: Record<number, ItemInput['type']> = { 0: 'goods', 1: 'product', 2: 'service', 3: 'description' };
  const price = (v: unknown) => Math.max(num(v), 0);
  const itemOf = new Map<string, string>();
  const itemsService = new ItemsService(trx, new AuditService(trx));
  if (items.some((i) => !i.unitId)) await trx.insertInto('catalogEntry').values({ kind: 'UNIT', code: NO_UNIT, name: NO_UNIT, description: 'Vật tư trên MISA chưa có đơn vị tính', attrs: '{}' }).onConflict((oc) => oc.columns(['kind', 'code']).doNothing()).execute();
  let done = 0;
  for (const i of items) {
    const unit = (i.unitId && unitOf.get(i.unitId)) || NO_UNIT;
    if (unit === NO_UNIT) note('Vật tư chưa có đơn vị tính');
    const seen = new Set([unit]);
    const unitConversions = (conversionsOf.get(i.id) ?? []).flatMap((c) => {
      const other = unitOf.get(c.unitId);
      if (!other || seen.has(other) || !(num(c.rate) > 0)) return (note('Đơn vị quy đổi không hợp lệ (bỏ qua)'), []);
      seen.add(other);
      return [{ unit: other, rate: num(c.rate), operator: c.op === '/' ? '/' : '*', salePrice1: price(c.p1), salePrice2: price(c.p2), salePrice3: price(c.p3), fixedSalePrice: price(c.pf) }];
    });
    const input = itemSchema.parse({
      code: text(i.code, 50), name: text(i.name), type: itemType[num(i.type)] ?? 'goods', categoryCodes: member(groupCodes(i.cats, categoryByPath), categoriesOfItem.get(i.id), categoryOf), description: text(i.description, 1000), unit,
      warrantyPeriod: text(i.warranty, 100), minStock: price(i.minStock), origin: text(i.origin), purchaseDescription: text(i.purchaseDescription, 500), saleDescription: text(i.saleDescription, 500),
      warehouseCode: (i.stockId && warehouseOf.get(i.stockId)?.code) || null, inventoryAccount: account(i.inventoryAccount), revenueAccount: account(i.saleAccount), discountAccount: account(i.discountAccount),
      allowanceAccount: account(i.allowanceAccount), returnAccount: account(i.returnAccount), purchaseDiscountRate: rate(i.discountRate), purchasePrice: price(i.purchasePrice),
      salePrice1: price(i.p1), salePrice2: price(i.p2), salePrice3: price(i.p3), fixedSalePrice: price(i.pf), priceIncludesTax: !!i.afterTax,
      // MISA: -1 = không chịu thuế, trống = chưa khai; phần mềm để trống cả hai.
      vatRate: i.tax === undefined || num(i.tax) < 0 ? null : num(i.tax),
      importTaxRate: rate(i.importTax), exportTaxRate: rate(i.exportTax), unitConversions, isActive: !i.inactive,
      features: text(i.features, 2000), trackSpec: !!i.trackSpec,
      specCodes: (specsOf.get(i.id) ?? []).slice(0, 5).map((s, index) => ({ index: index + 1, enabled: !!s.selected, label: s.selected ? text(s.label || s.name, 100) : '', allowDuplicate: !!s.duplicate })),
      hasDiscount: !!i.hasDiscount,
      discountTiers: (tiersOf.get(i.id) ?? []).map((t) => ({ fromQuantity: num(t.fromQuantity) || null, toQuantity: num(t.toQuantity) || null, rate: rate(t.rate) })),
    });
    await itemsService.write(trx, input, null);
    if (++done % 2000 === 0) console.log(`  ${done}/${items.length}`);
  }
  const itemIds = new Map((await trx.selectFrom('item').select(['itemId', 'itemCode']).execute()).map((r) => [r.itemCode, r.itemId]));
  for (const i of items) itemOf.set(i.id, itemIds.get(text(i.code, 50))!);
  // Tài khoản giá vốn không có ô trên form, ghi thẳng vào cột.
  for (const [no, group] of groupBy(items.filter((i) => account(i.cogsAccount)), (i) => account(i.cogsAccount))) {
    for (const part of chunks(group.map((i) => itemOf.get(i.id)!))) await trx.updateTable('item').set({ cogsAccount: no }).where('itemId', 'in', part).execute();
  }

  /* ---------- Khách hàng, nhà cung cấp, nhân viên ---------- */
  console.log('Đọc đối tượng...');
  const bankRows = read(`SELECT AccountObjectID id, BankAccount number, BankName bankName, BankBranchName branch, ProvinceOrCity province FROM AccountObjectBankAccount ORDER BY AccountObjectID, SortOrder`);
  const banksOfObject = groupBy(bankRows, (r) => r.id as string);
  const shipping = read(`SELECT AccountObjectID id, ShippingAddress address FROM AccountObjectShippingAddress ORDER BY AccountObjectID, SortOrder`);
  const shippingOf = groupBy(shipping, (r) => r.id as string);
  // Lương, CCCD, ngày sinh: phần mềm chỉ cho một số vai trò xem (PERSONAL_FIELDS).
  const objects = read(`SELECT AccountObjectID id, AccountObjectCode code, AccountObjectName name, IsCustomer customer, IsVendor vendor, IsEmployee employee, AccountObjectType type, Inactive inactive,
      OrganizationUnitID unitId, AccountObjectGroupList groups, Address address, CompanyTaxCode taxCode, Tel tel, Mobile mobile, Fax fax, EmailAddress email, Website website, Description description,
      PaymentTermID termId, DueTime due, MaximizeDebtAmount maxDebt, Prefix prefix, ContactName contactName, ContactTitle contactTitle, ContactMobile contactMobile, OtherContactMobile contactOtherMobile,
      ContactFixedTel contactLandline, ContactEmail contactEmail, ContactAddress contactAddress, Country country, ProvinceOrCity province, WardOrCommune ward, LegalRepresentative legal,
      EInvoiceContactName invName, EInvoiceContactMobile invPhone, EInvoiceContactAddress invAddress, EInvoiceContactEmail invEmail, BankAccount bankNumber, BankName bankName, CreatedDate created,
      EmployeeID employeeId, Gender gender, BirthDate birthDate, IdentificationNumber idCardNo, IssueDate idIssueDate, IssueBy idIssuePlace,
      AgreementSalary agreedSalary, SalaryCoefficient salaryCoefficient, InsuranceSalary insuranceSalary, NumberOfDependent dependents
    FROM AccountObject ORDER BY AccountObjectCode`);
  // MISA phân biệt mã chỉ khác dấu cách thừa; phần mềm bỏ dấu cách nên mã trùng được thêm đuôi -2.
  const objectCodeOf = new Map<string, string>();
  const takenCodes = new Set<string>();
  const exactFirst = [...objects].sort((a, b) => Number(a.code !== String(a.code).trim()) - Number(b.code !== String(b.code).trim()));
  for (const o of exactFirst) {
    const base = text(o.code, 45);
    let code = base;
    for (let n = 2; takenCodes.has(code.toLocaleLowerCase('vi')); n++) code = `${base}-${n}`;
    if (code !== base) note('Đối tượng trùng mã sau khi bỏ dấu cách (thêm đuôi)');
    takenCodes.add(code.toLocaleLowerCase('vi'));
    objectCodeOf.set(o.id, code);
  }
  const takenIdCards = new Set<string>();
  const idCardOf = (value: unknown) => {
    const id = text(value, 20);
    if (!id) return '';
    if (takenIdCards.has(id)) return (note('CCCD trùng (chỉ giữ ở hồ sơ đầu tiên)'), '');
    takenIdCards.add(id);
    return id;
  };
  const rows = objects.map((o) => {
    const partner = !!o.customer || !!o.vendor;
    const own = banksOfObject.get(o.id) ?? (o.bankNumber ? [{ number: o.bankNumber, bankName: o.bankName }] : []);
    const departmentCode = o.employee ? (o.unitId ? (departmentOf.get(o.unitId) ?? '') : '') : '';
    const code = objectCodeOf.get(o.id)!;
    const base = { code, name: text(o.name) || code, isCustomer: !!o.customer, isVendor: !!o.vendor, isEmployee: !!o.employee, isOrganization: num(o.type) === 0, isActive: !o.inactive, departmentCode };
    const business = !partner
      ? {}
      : {
          address: text(o.address, 500), taxCode: text(o.taxCode, 20), phone: text(o.tel || o.mobile, 50), fax: text(o.fax, 50), email: text(o.email), website: text(o.website), description: text(o.description, 1000),
          groupCodes: member(groupCodes(o.groups, groupByPath), groupsOfObject.get(o.id), groupOf), paymentTerm: (o.termId && termOf.get(o.termId)) || null, creditDays: num(o.due) > 0 ? Math.min(Math.round(num(o.due)), 3650) : null, maxDebtAmount: Math.max(num(o.maxDebt), 0),
          contactSalutation: text(o.prefix, 50), contactName: text(o.contactName), contactTitle: text(o.contactTitle), contactMobile: text(o.contactMobile, 50), contactOtherMobile: text(o.contactOtherMobile, 50),
          contactLandline: text(o.contactLandline, 50), contactEmail: text(o.contactEmail), contactAddress: text(o.contactAddress, 500), country: text(o.country, 100), province: text(o.province, 100), ward: text(o.ward, 100),
          legalRepresentative: text(o.legal), invoiceRecipientName: text(o.invName), invoiceRecipientPhone: text(o.invPhone, 50), invoiceRecipientAddress: text(o.invAddress, 500), invoiceRecipientEmail: text(o.invEmail),
          bankAccounts: own.map((b) => ({ accountNumber: text(b.number, 50), bankName: text(b.bankName), branch: text(b.branch), province: text(b.province, 100) })),
          deliveryPlaces: (shippingOf.get(o.id) ?? []).map((d) => ({ address: text(d.address, 500) })).filter((d) => d.address),
        };
    const bankAccounts = own.map((b) => ({ accountNumber: text(b.number, 50), bankName: text(b.bankName), branch: text(b.branch), province: text(b.province, 100) }));
    // Với cá nhân và nhân viên, "phone" là ĐT di động, "landline" là điện thoại cố định.
    const mobile = text(o.mobile, 50);
    const tel = text(o.tel, 50);
    const person =
      !o.employee && base.isOrganization
        ? {}
        : {
            phone: mobile || tel, landline: mobile ? tel : '', salutation: text(o.prefix, 50),
            // MISA: 0 = Nam, 1 = Nữ.
            gender: num(o.gender) === 1 ? 'female' : 'male',
            birthDate: day(o.birthDate), idCardNo: idCardOf(o.idCardNo), idIssueDate: day(o.idIssueDate), idIssuePlace: text(o.idIssuePlace),
          };
    const staff = !o.employee
      ? {}
      : {
          address: text(o.address, 500), email: text(o.email), description: text(o.description, 1000), bankAccounts, jobTitle: text(o.contactTitle, 100),
          agreedSalary: Math.max(num(o.agreedSalary), 0), salaryCoefficient: Math.max(num(o.salaryCoefficient), 0), insuranceSalary: Math.max(num(o.insuranceSalary), 0),
          dependentCount: Math.min(Math.max(Math.round(num(o.dependents)), 0), 100),
        };
    const columns = toColumns(objectSchema.parse({ ...base, ...business, ...person, ...staff }));
    return { ...columns, profile: JSON.stringify(columns.profile), createdDate: o.created ? String(o.created).slice(0, 10) : undefined };
  });
  for (const part of chunks(rows)) await trx.insertInto('accountObject').values(part).execute();
  const objectIds = new Map((await trx.selectFrom('accountObject').select(['accountObjectId', 'objectCode']).execute()).map((r) => [r.objectCode, r.accountObjectId]));
  const objectOf = new Map(objects.map((o) => [o.id as string, objectIds.get(objectCodeOf.get(o.id)!)!]));

  // Nhân viên phụ trách: MISA có một ô chung; phần mềm tách NV bán hàng (khách) và NV mua hàng (nhà cung cấp).
  const employeeIds = new Set(objects.filter((o) => o.employee).map((o) => o.id as string));
  const inCharge = objects.filter((o) => o.employeeId && employeeIds.has(o.employeeId) && (o.customer || o.vendor));
  for (const group of groupBy(inCharge, (o) => `${o.employeeId}|${!!o.customer}|${!!o.vendor}`).values()) {
    const first = group[0]!;
    const employeeId = objectOf.get(first.employeeId)!;
    const set = { ...(first.customer ? { salesPersonId: employeeId } : {}), ...(first.vendor ? { buyerId: employeeId } : {}) };
    for (const part of chunks(group.map((o) => objectOf.get(o.id)!))) await trx.updateTable('accountObject').set(set).where('accountObjectId', 'in', part).execute();
  }

  /* ---------- Tài khoản ngân hàng của công ty ---------- */
  const fundOf = new Map<string, string>();
  for (const b of read(`SELECT BankAccountID id, BankAccountNumber number, BankID bankId, BankName branch, Address address, Description description, AccountHolder holder, ProvinceOrCity province, Inactive inactive FROM BankAccount`)) {
    const number = text(b.number, 50);
    const bank = banks.get(b.bankId);
    const bankName = bank?.name ?? text(b.branch);
    const row = await trx
      .insertInto('fundAccount')
      .values({
        fundType: 'BANK', fundCode: `BANK-${number}`.slice(0, 50), fundName: `${bankName} - ${number}`.slice(0, 255), accountNo: '1121', bankAccountNumber: number, bankName, bankBranch: text(b.branch) || null, isActive: !b.inactive,
        profile: JSON.stringify({ bankId: bank?.code ?? '', province: text(b.province, 100), branchAddress: text(b.address, 500), holder: text(b.holder), defaultFor: '', description: text(b.description, 500) }),
      })
      .returning('fundId')
      .executeTakeFirstOrThrow();
    fundOf.set(b.id, row.fundId);
  }

  /* ---------- Số dư đầu kỳ: tiền mặt, tiền gửi, công nợ 131, 331 ---------- */
  const openingDate = read(`SELECT CONVERT(char(10), MAX(PostedDate), 23) d FROM OpeningAccountEntry`)[0]!.d as string;
  await trx.insertInto('appSetting').values({ settingKey: 'opening_date', settingValue: JSON.stringify(openingDate) }).onConflict((oc) => oc.column('settingKey').doUpdateSet({ settingValue: JSON.stringify(openingDate) })).execute();

  const entries = read(`SELECT RefID id, AccountNumber no, AccountObjectID objectId, BankAccountID bankId, DebitAmount debit, CreditAmount credit FROM OpeningAccountEntry`);
  const invoiceRows = read(`SELECT RefID id, CONVERT(char(10), InvDate, 23) date, InvNo no, CONVERT(char(10), DueDate, 23) due, InvoiceAmount total, Amount owed, PayAmount paid, EmployeeID employeeId
    FROM OpeningAccountEntryDetailInvoice ORDER BY RefID, InvDate, InvNo`);
  const invoicesOf = groupBy(invoiceRows, (r) => r.id as string);
  // Chi tiết công nợ gộp theo nhân viên, đơn vị, đơn mua, đơn bán (số đơn điền sau khi nạp đơn).
  const detailRows = read(`SELECT RefID id, EmployeeID employeeId, OrganizationUnitID unitId, PUOrderRefID poId, OrderID soId, SUM(DebitAmount) debit, SUM(CreditAmount) credit FROM OpeningAccountEntryDetail GROUP BY RefID, EmployeeID, OrganizationUnitID, PUOrderRefID, OrderID`);
  const detailsOf = groupBy(detailRows, (r) => r.id as string);

  const plain = new Map<string, { debit: number; credit: number }>();
  const bankBalance = new Map<string, { fundId: string; accountNo: string; debit: number; credit: number }>();
  const partners = new Map<string, Row>();
  let invoiceNo = 0;
  let detailNo = 0;
  for (const e of entries) {
    const no = String(e.no);
    if (!account(no)) throw new Error(`Số dư ${no}: tài khoản không có trong hệ thống tài khoản.`);
    if (no.startsWith('112') && e.bankId) {
      const fundId = fundOf.get(e.bankId);
      if (!fundId) throw new Error(`Số dư ${no}: không tìm thấy tài khoản ngân hàng.`);
      const key = `${fundId}|${no}`;
      const sum = bankBalance.get(key) ?? { fundId, accountNo: no, debit: 0, credit: 0 };
      bankBalance.set(key, { ...sum, debit: sum.debit + num(e.debit), credit: sum.credit + num(e.credit) });
    } else if (!e.objectId) {
      const sum = plain.get(no) ?? { debit: 0, credit: 0 };
      plain.set(no, { debit: sum.debit + num(e.debit), credit: sum.credit + num(e.credit) });
    } else {
      const objectId = objectOf.get(e.objectId);
      if (!objectId) throw new Error(`Số dư ${no}: không tìm thấy đối tượng.`);
      const kind = ['VENDOR', 'CUSTOMER', 'EMPLOYEE'][num(misaAccount.get(no)?.objectType)] ?? 'CUSTOMER';
      const invoices = (invoicesOf.get(e.id) ?? []).map((v) => ({
        // Mã khoản phải khác nhau trên toàn bộ số dư (phiếu thu, chi tham chiếu theo mã này).
        id: `i-misa-${++invoiceNo}`,
        date: v.date ?? '',
        docNo: text(v.no, 50),
        dueDate: v.due ?? null,
        amount: money(Math.max(num(v.total), 0)),
        outstanding: money(Math.max(num(v.owed), 0) + Math.max(-num(v.paid), 0)),
        prepaid: money(Math.max(num(v.paid), 0) + Math.max(-num(v.owed), 0)),
        employeeId: (v.employeeId && objectOf.get(v.employeeId)) || null,
      }));
      let details = (detailsOf.get(e.id) ?? []).map((d) => ({
        id: `d-misa-${++detailNo}`, employeeId: (d.employeeId && objectOf.get(d.employeeId)) || null, departmentCode: (d.unitId && departmentOf.get(d.unitId)) || '',
        purchaseOrder: (d.poId as string) ?? '', salesOrder: (d.soId as string) ?? '', purchaseContract: '', salesContract: '', loanNo: '', ...sides(num(d.debit), num(d.credit)),
      }));
      if (!details.some((d) => d.employeeId || d.departmentCode || d.purchaseOrder || d.salesOrder)) details = [];
      const amounts = sides(num(e.debit), num(e.credit));
      // Công nợ đã trả hết (Nợ = Có) vẫn giữ chi tiết theo đơn hàng.
      if (!amounts.debit && !amounts.credit && !invoices.length && !details.length) continue;
      partners.set(`${no}|${objectId}`, { kind, accountNo: no, accountObjectId: objectId, ...amounts, details, invoices: JSON.stringify(invoices) });
    }
  }
  for (const [accountNo, sum] of plain) {
    const amounts = sides(sum.debit, sum.credit);
    if (amounts.debit || amounts.credit) await trx.insertInto('openingBalance').values({ kind: 'ACCOUNT', accountNo, ...amounts }).execute();
  }
  for (const b of bankBalance.values()) {
    const amounts = sides(b.debit, b.credit);
    if (amounts.debit || amounts.credit) await trx.insertInto('openingBalance').values({ kind: 'BANK', accountNo: b.accountNo, fundId: b.fundId, ...amounts }).execute();
  }

  /* ---------- Tồn kho đầu kỳ theo lô ---------- */
  console.log('Đọc tồn kho đầu kỳ...');
  const stock = read(`SELECT InventoryItemID itemId, StockID stockId, CONVERT(char(10), PostedDate, 23) date, RefNo refNo, MainQuantity quantity, Amount value, LotNo lotNo, CONVERT(char(10), ExpiryDate, 23) expiry
    FROM OpeningInventoryEntry ORDER BY PostedDate, RefNo, SortOrder`);
  const lines: StockLineInput[] = [];
  const tracked = new Set<string>();
  for (const group of groupBy(stock, (r) => `${r.itemId}|${r.stockId}`).values()) {
    const quantity = group.reduce((s, r) => s + num(r.quantity), 0);
    const value = money(group.reduce((s, r) => s + num(r.value), 0));
    if (quantity <= 0.00005) {
      if (value) {
        note('Mã đã hết hàng còn giá trị lẻ (bỏ): số mã');
        note('Mã đã hết hàng còn giá trị lẻ (bỏ): số tiền', value);
      }
      continue;
    }
    // Trừ số âm vào lô hết hạn sớm nhất trước.
    const lots: Row[] = group.filter((r) => num(r.quantity) > 0).map((r) => ({ ...r, left: num(r.quantity), cost: num(r.value) / num(r.quantity) }));
    let negative = -group.filter((r) => num(r.quantity) < 0).reduce((s, r) => s + num(r.quantity), 0);
    for (const lot of [...lots].sort((a, b) => String(a.expiry ?? '9999').localeCompare(String(b.expiry ?? '9999')) || String(a.date).localeCompare(String(b.date)))) {
      const take = Math.min(lot.left, negative);
      lot.left -= take;
      negative -= take;
    }
    const kept = lots.filter((l) => l.left > 0.00005);
    const weights = kept.map((l) => l.left * Math.max(l.cost, 0));
    const totalWeight = weights.reduce((s, w) => s + w, 0);
    let rest = value;
    kept.forEach((lot, index) => {
      const share = index === kept.length - 1 ? money(rest) : money(value * (totalWeight ? weights[index]! / totalWeight : lot.left / quantity));
      rest -= share;
      const itemId = itemOf.get(lot.itemId)!;
      const warehouse = warehouseOf.get(lot.stockId)!;
      if (lot.lotNo || lot.expiry) tracked.add(itemId);
      if (share < 0) note('Lô có giá trị âm');
      lines.push({ id: '', receiptDate: lot.date, receiptNo: text(lot.refNo, 45), itemId, warehouseCode: warehouse.code, unit: '', quantity: Math.round(lot.left * 10000) / 10000, value: share, vatAmount: 0, lotNo: text(lot.lotNo, 100), expiryDate: lot.expiry ?? null });
    });
  }
  const mainUnit = new Map((await trx.selectFrom('item').select(['itemId', 'mainUnit']).execute()).map((r) => [r.itemId, r.mainUnit]));
  for (const line of lines) line.unit = mainUnit.get(line.itemId)!;
  const opening = new OpeningService(trx, new AuditService(trx));
  await opening.saveStockIn(trx, lines, '0', actor);
  await trx.updateTable('stockReceipt').set({ extra: '{}' }).where('receiptType', '=', 0).execute();
  for (const part of chunks([...tracked])) await trx.updateTable('item').set({ trackLot: true }).where('itemId', 'in', part).execute();

  const orders = await importHistory(trx, { unitOf, itemOf, objectOf, warehouseOf, departmentOf, termOf, account }, actor);
  const { purchaseOrderNo, salesOrderNo } = orders;
  for (const part of chunks([...partners.values()], 200)) {
    const resolved = part.map((p) => ({
      ...p,
      details: JSON.stringify((p.details as Row[]).map((d) => ({ ...d, purchaseOrder: purchaseOrderNo.get(d.purchaseOrder) ?? '', salesOrder: salesOrderNo.get(d.salesOrder) ?? '' }))),
    }));
    await trx.insertInto('openingBalance').values(resolved as never).execute();
  }
  await importDocuments(trx, { unitOf, itemOf, objectOf, warehouseOf, departmentOf, termOf, account, fundOf, ...orders }, actor, openingDate);
  await importExtras(trx, { unitOf, itemOf, objectOf, account }, openingDate);

  return { openingDate, userId: actor.user.id };
}

/** Đối chiếu số đã nạp với số trên MISA. */
async function verify(db: Transaction<DB>) {
  const one = async (query: ReturnType<typeof sql>) => Number(((await query.execute(db.withoutPlugins())).rows[0] as Row).n);
  const misa = (query: string) => money(num(read(`SELECT ${query}`)[0]?.n));
  // Cột thứ tư = true: phần mềm được phép nhiều hơn MISA.
  const checks: [string, number, number, boolean?][] = [
    ['Vật tư, hàng hóa', misa('COUNT(*) n FROM InventoryItem'), await one(sql`SELECT COUNT(*) n FROM item`)],
    ['Khách hàng', misa('COUNT(*) n FROM AccountObject WHERE IsCustomer = 1'), await one(sql`SELECT COUNT(*) n FROM account_object WHERE is_customer`)],
    ['Nhà cung cấp', misa('COUNT(*) n FROM AccountObject WHERE IsVendor = 1'), await one(sql`SELECT COUNT(*) n FROM account_object WHERE is_vendor`)],
    ['Nhân viên', misa('COUNT(*) n FROM AccountObject WHERE IsEmployee = 1'), await one(sql`SELECT COUNT(*) n FROM account_object WHERE is_employee`)],
    ['Kho', misa('COUNT(*) n FROM Stock'), await one(sql`SELECT COUNT(*) n FROM warehouse`)],
    ['Tồn đầu kỳ: số lượng', misa('SUM(q) n FROM (SELECT SUM(MainQuantity) q FROM OpeningInventoryEntry GROUP BY InventoryItemID, StockID HAVING SUM(MainQuantity) > 0) x'), await one(sql`SELECT COALESCE(SUM(l.main_quantity), 0) n FROM stock_receipt_line l JOIN stock_receipt r ON r.stock_receipt_id = l.stock_receipt_id WHERE r.receipt_type = 0`)],
    ['Tồn đầu kỳ: giá trị', misa('SUM(a) n FROM (SELECT SUM(Amount) a FROM OpeningInventoryEntry GROUP BY InventoryItemID, StockID HAVING SUM(MainQuantity) > 0) x'), await one(sql`SELECT COALESCE(SUM(l.amount), 0) n FROM stock_receipt_line l JOIN stock_receipt r ON r.stock_receipt_id = l.stock_receipt_id WHERE r.receipt_type = 0`)],
    ['Phải thu (Nợ - Có 131)', misa("SUM(DebitAmount - CreditAmount) n FROM OpeningAccountEntry WHERE AccountNumber = '131'"), await one(sql`SELECT SUM(debit - credit) n FROM opening_balance WHERE account_no = '131'`)],
    ['Phải trả (Có - Nợ 331)', misa("SUM(CreditAmount - DebitAmount) n FROM OpeningAccountEntry WHERE AccountNumber = '331'"), await one(sql`SELECT SUM(credit - debit) n FROM opening_balance WHERE account_no = '331'`)],
    ['Tiền mặt', misa("SUM(DebitAmount - CreditAmount) n FROM OpeningAccountEntry WHERE AccountNumber LIKE '111%'"), await one(sql`SELECT SUM(debit - credit) n FROM opening_balance WHERE account_no LIKE '111%'`)],
    ['Số dư mọi tài khoản (Nợ - Có)', misa('SUM(DebitAmount - CreditAmount) n FROM OpeningAccountEntry'), await one(sql`SELECT SUM(debit - credit) n FROM opening_balance`)],
    ['Đơn mua hàng', misa('COUNT(*) n FROM PUOrder'), await one(sql`SELECT COUNT(*) n FROM purchase_order`)],
    ['Đơn mua hoàn thành', misa('COUNT(*) n FROM PUOrder WHERE Status = 2'), await one(sql`SELECT COUNT(*) n FROM purchase_order WHERE status = 2`)],
    ['Dòng đơn mua (có số lượng)', misa('COUNT(*) n FROM PUOrderDetail WHERE Quantity > 0'), await one(sql`SELECT COUNT(*) n FROM purchase_order_line`)],
    ['Số đã nhận trên đơn mua', misa('SUM(QuantityReceipt) n FROM PUOrderDetail WHERE Quantity > 0 AND QuantityReceipt > 0'), await one(sql`SELECT (SELECT SUM(received_before) FROM purchase_order_line) + COALESCE((SELECT SUM(quantity) FROM purchase_voucher_line WHERE purchase_order_line_id IS NOT NULL), 0) AS n`)],
    ['Số đã giao trên đơn bán', misa('SUM(q) n FROM (SELECT CASE WHEN ISNULL(QuantityDeliveredSA, 0) > ISNULL(QuantityDeliveredIN, 0) THEN QuantityDeliveredSA ELSE QuantityDeliveredIN END q FROM SAOrderDetail WHERE Quantity > 0) x WHERE q > 0'), await one(sql`SELECT (SELECT SUM(delivered_before) FROM sales_order_line) + COALESCE((SELECT SUM(quantity) FROM sales_voucher_line WHERE sales_order_line_id IS NOT NULL), 0) AS n`)],
    ['Giá trị đơn bán đã xuất hóa đơn', misa('SUM(LastYearInvoiceAmount) n FROM SAOrder WHERE LastYearInvoiceAmount > 0'), await one(sql`SELECT SUM(invoiced_before) n FROM sales_order`)],
    ['Vật tư có đơn giá mua gần nhất', misa("COUNT(DISTINCT p.InventoryItemID) n FROM InventoryItemPurchaseUnitPrice p JOIN InventoryItem i ON i.InventoryItemID = p.InventoryItemID WHERE p.UnitPrice > 0 AND p.CurrencyID = 'VND' AND (p.UnitID IS NULL OR p.UnitID = i.UnitID)"), await one(sql`SELECT COUNT(*) n FROM item_price WHERE price_kind = 'PURCHASE_LAST'`)],
    ['Dòng chứng từ bán có phòng ban', misa('COUNT(*) n FROM SAVoucherDetail WHERE OrganizationUnitID IS NOT NULL'), await one(sql`SELECT COUNT(*) n FROM sales_voucher_line WHERE department IS NOT NULL`)],
    ['Đơn đặt hàng', misa('COUNT(*) n FROM SAOrder'), await one(sql`SELECT COUNT(*) n FROM sales_order`)],
    ['Dòng đơn bán (có số lượng)', misa('COUNT(*) n FROM SAOrderDetail WHERE Quantity > 0'), await one(sql`SELECT COUNT(*) n FROM sales_order_line`)],
    ['Báo giá', misa('COUNT(*) n FROM SAQuote'), await one(sql`SELECT COUNT(*) n FROM quotation`)],
    ['Chứng từ bán hàng', misa('COUNT(*) n FROM SAVoucher'), await one(sql`SELECT COUNT(*) n FROM sales_voucher`)],
    ['Tiền phải thu từ chứng từ bán', misa('SUM(TotalSaleAmount - TotalDiscountAmount + TotalVATAmount) n FROM SAVoucher'), await one(sql`SELECT SUM(total_payment) n FROM sales_voucher`)],
    ['Công cụ dụng cụ', misa('COUNT(*) n FROM SUIncrement'), await one(sql`SELECT COUNT(*) n FROM tool`)],
    ['Giá trị công cụ dụng cụ', misa('SUM(Amount) n FROM SUIncrement'), await one(sql`SELECT SUM(amount) n FROM tool`)],
    ['Nhân viên phụ trách khách hàng', misa('COUNT(*) n FROM AccountObject o JOIN AccountObject e ON e.AccountObjectID = o.EmployeeID AND e.IsEmployee = 1 WHERE o.IsCustomer = 1'), await one(sql`SELECT COUNT(*) n FROM account_object WHERE is_customer AND sales_person_id IS NOT NULL`)],
    ['Ảnh vật tư', misa('COUNT(*) n FROM InventoryItem WHERE Image IS NOT NULL'), await one(sql`SELECT COUNT(*) n FROM item WHERE image_data IS NOT NULL`)],
    ['Mục thu, chi', misa('COUNT(*) n FROM BudgetItem'), await one(sql`SELECT COUNT(*) n FROM catalog_entry WHERE kind LIKE 'CASH_FLOW%'`)],
    ['Mã thống kê', misa('COUNT(*) n FROM ListItem'), await one(sql`SELECT COUNT(*) n FROM catalog_entry WHERE kind = 'STAT_CODE'`)],
    ['Biểu thuế tiêu thụ đặc biệt', misa('COUNT(*) n FROM InventoryItemCategorySpecialTax'), await one(sql`SELECT COUNT(*) n FROM catalog_entry WHERE kind = 'TAX_SPECIAL'`)],
    ['Biểu thuế tài nguyên', misa('COUNT(*) n FROM ResourcesTaxTable'), await one(sql`SELECT COUNT(*) n FROM catalog_entry WHERE kind = 'TAX_RESOURCE'`)],
    ['Loại tiền', misa('COUNT(*) n FROM CCY'), await one(sql`SELECT COUNT(*) n FROM catalog_entry WHERE kind = 'CURRENCY'`)],
    ['Giá bán gần nhất theo khách (cặp khách, vật tư; thêm cả giá từ chứng từ, báo giá)', misa('COUNT(*) n FROM (SELECT DISTINCT AccountingObjectID, InventoryItemID FROM HistoryRecentPrice h WHERE UnitPrice > 0 AND EXISTS (SELECT 1 FROM AccountObject o WHERE o.AccountObjectID = h.AccountingObjectID) AND EXISTS (SELECT 1 FROM InventoryItem i WHERE i.InventoryItemID = h.InventoryItemID)) x'), await one(sql`SELECT COUNT(*) n FROM (SELECT DISTINCT account_object_id, item_id FROM customer_price) x`), true],
    ['Tài khoản kế toán', misa('COUNT(*) n FROM Account'), await one(sql`SELECT COUNT(*) n FROM account`), true],
    ['Thành viên nhóm khách hàng, nhà cung cấp', misa('COUNT(*) n FROM AccountObjectBelongToGroup'), await one(sql`SELECT SUM(cardinality(group_codes)) n FROM account_object`), true],
    ['Thành viên nhóm vật tư', misa('COUNT(*) n FROM InventoryItemBelongToCategory'), await one(sql`SELECT SUM(cardinality(category_codes)) n FROM item`), true],
    ['Chi tiết công nợ gắn đơn mua', misa('COUNT(DISTINCT PUOrderRefID) n FROM OpeningAccountEntryDetail'), await one(sql`SELECT COUNT(DISTINCT d->>'purchaseOrder') n FROM opening_balance, jsonb_array_elements(details) d WHERE d->>'purchaseOrder' <> ''`)],
    ['Logo ngân hàng', misa('COUNT(*) n FROM Bank WHERE Icon IS NOT NULL'), await one(sql`SELECT COUNT(*) n FROM catalog_entry WHERE kind = 'BANK' AND attrs->>'logo' <> ''`)],
    ['Loại chứng từ có tài khoản ngầm định', misa('COUNT(DISTINCT RefTypeName) n FROM AccountDefault'), await one(sql`SELECT jsonb_array_length(setting_value::jsonb) n FROM app_setting WHERE setting_key = 'list:default-accounts'`), true],
    ['Định khoản tự động', misa('COUNT(*) n FROM AutoBusiness'), await one(sql`SELECT jsonb_array_length(setting_value::jsonb) n FROM app_setting WHERE setting_key = 'list:auto-postings'`)],
    ['Tiền gửi ngân hàng', misa("SUM(DebitAmount - CreditAmount) n FROM OpeningAccountEntry WHERE AccountNumber LIKE '112%'"), await one(sql`SELECT SUM(debit - credit) n FROM opening_balance WHERE kind = 'BANK'`)],
  ];
  const since = `PostedDate > (SELECT MAX(PostedDate) FROM OpeningAccountEntry)`;
  const documents: [string, string, string][] = [
    ['Chứng từ mua hàng', 'PUVoucher', 'purchase_voucher'],
    ['Hàng bán bị trả lại', 'SAReturn', 'sales_return'],
    ['Hàng mua trả lại', 'PUReturn', 'purchase_return'],
    ['Kiểm kê kho', 'INAudit', "stocktake WHERE kind = 'STOCK'"],
    ['Phiếu thu tiền mặt', 'CAReceipt', "cash_voucher WHERE doc_type = 'CASH_RECEIPT'"],
    ['Phiếu chi tiền mặt', 'CAPayment', "cash_voucher WHERE doc_type = 'CASH_PAYMENT'"],
    ['Thu tiền gửi', 'BADeposit', "cash_voucher WHERE doc_type = 'BANK_RECEIPT'"],
    ['Chi tiền gửi', 'BAWithDraw', "cash_voucher WHERE doc_type = 'BANK_PAYMENT'"],
    ['Chuyển tiền nội bộ', 'BAInternalTransfer', "cash_voucher WHERE doc_type = 'INTERNAL_TRANSFER'"],
  ];
  for (const [label, from, to] of documents) checks.push([label, misa(`COUNT(*) n FROM ${from}`), await one(sql`SELECT COUNT(*) n FROM ${sql.raw(to)}`)]);
  checks.push(
    ['Tiền hàng mua (chứng từ mua)', misa('SUM(Amount) n FROM PUVoucherDetail'), await one(sql`SELECT SUM(total_amount) n FROM purchase_voucher`)],
    ['Phiếu nhập kho (không kể đầu kỳ)', misa(`COUNT(DISTINCT RefID) n FROM InventoryLedger WHERE ${since} AND RefType <> 611 AND MainInwardQuantity > 0`), await one(sql`SELECT COUNT(*) n FROM stock_receipt WHERE receipt_type <> 0`)],
    ['Phiếu xuất kho', misa(`COUNT(DISTINCT RefID) n FROM InventoryLedger WHERE ${since} AND RefType <> 611 AND MainOutwardQuantity > 0`), await one(sql`SELECT COUNT(*) n FROM stock_issue`)],
    ['Kho: số lượng nhập trong kỳ', misa(`SUM(MainInwardQuantity) n FROM InventoryLedger WHERE ${since} AND RefType <> 611`), await one(sql`SELECT SUM(in_quantity) n FROM v_inventory_ledger WHERE NOT is_opening`)],
    ['Kho: số lượng xuất trong kỳ', misa(`SUM(MainOutwardQuantity) n FROM InventoryLedger WHERE ${since} AND RefType <> 611`), await one(sql`SELECT SUM(out_quantity) n FROM v_inventory_ledger`)],
    ['Kho: giá trị nhập trong kỳ', misa(`SUM(InwardAmount) n FROM InventoryLedger WHERE ${since} AND RefType <> 611 AND MainInwardQuantity > 0`), await one(sql`SELECT SUM(in_amount) n FROM v_inventory_ledger WHERE NOT is_opening`)],
    ['Kho: giá trị xuất trong kỳ (giá vốn)', misa(`SUM(OutwardAmount) n FROM InventoryLedger WHERE ${since} AND RefType <> 611 AND MainOutwardQuantity > 0`), await one(sql`SELECT SUM(out_amount) n FROM v_inventory_ledger`)],
    ['Sổ cái: tổng phát sinh', misa(`SUM(DebitAmount) n FROM GeneralLedger WHERE ${since} AND RefType NOT BETWEEN 600 AND 699`), await one(sql`SELECT SUM(amount) - ${notes[SPLIT_NOTE] ?? 0} AS n FROM general_ledger`)],
  );

  // Số dư cuối cùng theo tài khoản: đầu kỳ + phát sinh.
  const misaBalance = new Map(read(`SELECT no, SUM(a) a FROM (SELECT AccountNumber no, DebitAmount - CreditAmount a FROM OpeningAccountEntry
      UNION ALL SELECT AccountNumber, DebitAmount - CreditAmount FROM GeneralLedger WHERE ${since} AND RefType NOT BETWEEN 600 AND 699) x GROUP BY no`).map((r) => [String(r.no), money(num(r.a))]));
  const ours = (await sql<{ no: string; a: string }>`SELECT no, SUM(a)::text AS a FROM (
      SELECT account_no AS no, debit - credit AS a FROM opening_balance UNION ALL SELECT debit_account, amount FROM general_ledger UNION ALL SELECT credit_account, -amount FROM general_ledger) x GROUP BY no`.execute(db.withoutPlugins())).rows;
  const ourBalance = new Map(ours.map((r) => [r.no, money(Number(r.a))]));
  const wrong = [...new Set([...misaBalance.keys(), ...ourBalance.keys()])].filter((no) => Math.abs((misaBalance.get(no) ?? 0) - (ourBalance.get(no) ?? 0)) >= 1);
  checks.push(['Số tài khoản lệch số dư (đầu kỳ + phát sinh)', 0, wrong.length]);
  for (const no of wrong.slice(0, 15)) console.log(`  lệch TK ${no}: MISA ${misaBalance.get(no) ?? 0} | ${ourBalance.get(no) ?? 0}`);

  // Màn Công nợ tính từ chứng từ, không từ sổ cái: tổng phải bằng số dư 131, 331 của MISA.
  const debts = new DebtsService(db as never);
  const debtTotal = async (kind: 'receivable' | 'payable') => money((await debts.list(kind, '2099-12-31')).reduce((s, r) => s + r.balance, 0));
  checks.push(
    ['Màn Công nợ: khách còn phải trả', money([...misaBalance].filter(([no]) => no.startsWith('131')).reduce((s, [, a]) => s + a, 0)), await debtTotal('receivable')],
    ['Màn Công nợ: còn phải trả nhà cung cấp', money(-[...misaBalance].filter(([no]) => no.startsWith('331')).reduce((s, [, a]) => s + a, 0)), await debtTotal('payable')],
  );

  console.log('\nĐối chiếu (MISA | đã nạp):');
  for (const [label, expected, got, atLeast] of checks) console.log(`  ${Math.abs(expected - got) < 1 || (atLeast && got > expected) ? 'khớp ' : 'LỆCH '} ${label}: ${expected.toLocaleString('vi-VN')} | ${got.toLocaleString('vi-VN')}`);
}

const db = createDb(target);
try {
  const userId = await db.transaction().execute(async (trx) => {
    const { openingDate, userId } = await run(trx);
    await verify(trx);
    console.log(`\nNgày số dư đầu kỳ: ${openingDate}`);
    console.log('Ghi chú:', notes);
    return userId;
  });
  console.log('Đối trừ công nợ theo chứng từ cũ nhất:', await offsetOldestFirst(db, userId, '2099-12-31'));
  console.log('Đã nạp xong.');
} finally {
  await db.destroy();
}
