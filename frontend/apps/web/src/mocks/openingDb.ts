import {
  openingMainQuantity,
  partnerOpeningBalance,
  uid,
  type AccountObjectKind,
  type BankOpeningRow,
  type OpeningAmounts,
  type OpeningCheck,
  type OpeningOverview,
  type OpeningStockLine,
  type PartnerOpening,
  type PartnerOpeningDetail,
  type PartnerOpeningInvoice,
  type PartnerOpeningRow,
  type StockLot,
} from '@foodland/shared';
import { accountObjectsDb } from './accountObjectsDb';
import { bankAccountsDb } from './bankAccountsDb';
import { cashStore } from './cashStore';
import { clone, delay } from './delay';
import { inventoryDb } from './inventoryDb';
import { itemsDb } from './itemsDb';
import { openingStore, partnerOpeningDocs } from './openingStore';

/** Mô phỏng backend của Nhập số dư ban đầu và tồn kho đầu kỳ. */
const hasAmount = (r: OpeningAmounts) => r.debit !== 0 || r.credit !== 0;

function assertAmounts(rows: OpeningAmounts[]) {
  if (rows.some((r) => !(r.debit >= 0) || !(r.credit >= 0))) throw new Error('Dư Nợ, Dư Có không được âm.');
}

const ROLE_FLAG = { customer: 'isCustomer', vendor: 'isVendor', employee: 'isEmployee' } as const;

async function bankRows(): Promise<BankOpeningRow[]> {
  const accounts = await bankAccountsDb.list();
  return openingStore.banks.map((b) => {
    const account = accounts.find((a) => a.id === b.bankAccountId);
    return { ...b, bankAccountNo: account?.accountNumber ?? '', bankName: account?.bankName ?? '' };
  });
}

/** Số đã thu, trả trừ vào số dư đầu kỳ này. */
const settledOf = (id: string) =>
  cashStore.vouchers
    .flatMap((v) => v.settlements)
    .filter((s) => s.docKind === 'opening' && s.docId === id)
    .reduce((sum, s) => sum + s.amount + s.discount, 0);

/** Khoản đã thu, trả không được lớn hơn số còn phải thu, trả của khoản đó sau khi sửa. */
function assertSettled(next: PartnerOpening[], before: PartnerOpening[]) {
  const owedAfter = new Map(next.flatMap(partnerOpeningDocs).map((d) => [d.id, d.owed]));
  for (const old of before) {
    if (old.kind === 'employee') continue;
    for (const doc of partnerOpeningDocs(old)) {
      const settled = settledOf(doc.id);
      if (settled > 0 && (owedAfter.get(doc.id) ?? 0) < settled) {
        const side = old.kind === 'vendor' ? 'trả' : 'thu';
        throw new Error(`Khoản ${doc.docNo} đã được ${side} ${settled.toLocaleString('vi-VN')}, không được xóa hoặc sửa nhỏ hơn số đó.`);
      }
    }
  }
}

const isKept = (r: PartnerOpening) => hasAmount(r) || r.details.length > 0 || r.invoices.length > 0;

/** Bỏ dòng chi tiết trống hoàn toàn. */
const filledDetail = (d: PartnerOpeningDetail) =>
  hasAmount(d) || Boolean(d.employeeId || d.departmentCode || d.purchaseOrder || d.salesOrder || d.purchaseContract || d.salesContract || d.loanNo);
const filledInvoice = (v: PartnerOpeningInvoice) => Boolean(v.docNo.trim() || v.amount || v.outstanding || v.prepaid);

export const openingDb = {
  async overview(): Promise<OpeningOverview> {
    await delay(80);
    const objects = await accountObjectsDb.list();
    const partners = openingStore.partners
      .map((p): PartnerOpeningRow => {
        const object = objects.find((o) => o.id === p.partnerId);
        return { ...p, code: object?.code ?? '', name: object?.name ?? '' };
      })
      .sort((a, b) => a.accountNo.localeCompare(b.accountNo) || a.code.localeCompare(b.code));
    const banks = (await bankRows()).sort((a, b) => a.bankAccountNo.localeCompare(b.bankAccountNo) || a.accountNo.localeCompare(b.accountNo));
    return clone({ accounts: openingStore.accounts, banks, partners });
  },

  /** Dòng của hộp nhập số dư ngân hàng: số dư đã có, thêm một dòng trống cho mỗi tài khoản đang theo dõi chưa có. */
  async bankEntries(defaultAccountNo: string): Promise<BankOpeningRow[]> {
    await delay(80);
    const rows = await bankRows();
    const blanks = (await bankAccountsDb.list())
      .filter((a) => a.isActive && !rows.some((r) => r.bankAccountId === a.id))
      .map((a): BankOpeningRow => ({ id: `ob-${uid()}`, bankAccountId: a.id, accountNo: defaultAccountNo, bankAccountNo: a.accountNumber, bankName: a.bankName, debit: 0, credit: 0 }));
    return clone([...rows, ...blanks].sort((a, b) => a.bankAccountNo.localeCompare(b.bankAccountNo)));
  },

  /** Mọi đối tượng đúng vai trò, kèm số dư đã có ở tài khoản đang chọn. */
  async partnerEntries(kind: AccountObjectKind, accountNo: string): Promise<PartnerOpeningRow[]> {
    await delay(80);
    const objects = await accountObjectsDb.list();
    const current = openingStore.partners.filter((p) => p.kind === kind && p.accountNo === accountNo);
    return objects
      .filter((o) => (o[ROLE_FLAG[kind]] && o.isActive) || current.some((p) => p.partnerId === o.id))
      .map((o): PartnerOpeningRow => {
        const own = current.find((p) => p.partnerId === o.id);
        return {
          id: own?.id ?? `op-${uid()}`,
          kind,
          accountNo,
          partnerId: o.id,
          code: o.code,
          name: o.name,
          debit: own?.debit ?? 0,
          credit: own?.credit ?? 0,
          details: clone(own?.details ?? []),
          invoices: clone(own?.invoices ?? []),
        };
      })
      .sort((a, b) => a.code.localeCompare(b.code));
  },

  async saveAccount(accountNo: string, amounts: OpeningAmounts): Promise<void> {
    await delay();
    assertAmounts([amounts]);
    const id = openingStore.accounts.find((a) => a.accountNo === accountNo)?.id ?? `oa-${uid()}`;
    openingStore.accounts = openingStore.accounts.filter((a) => a.accountNo !== accountNo);
    if (hasAmount(amounts)) openingStore.accounts.push({ id, accountNo, debit: amounts.debit, credit: amounts.credit });
  },

  async saveBanks(rows: BankOpeningRow[]): Promise<void> {
    await delay();
    assertAmounts(rows);
    const kept = rows.filter(hasAmount);
    const keys = new Set(kept.map((r) => `${r.bankAccountId}|${r.accountNo}`));
    if (keys.size !== kept.length) throw new Error('Một tài khoản ngân hàng chỉ có một dòng cho mỗi số tài khoản.');
    openingStore.banks = kept.map(({ id, bankAccountId, accountNo, debit, credit }) => ({ id, bankAccountId, accountNo, debit, credit }));
  },

  async savePartners(kind: AccountObjectKind, accountNo: string, rows: PartnerOpeningRow[]): Promise<void> {
    await delay();
    assertAmounts(rows);
    const mine = (p: PartnerOpening) => p.kind === kind && p.accountNo === accountNo;
    const next = rows
      .map(({ id, partnerId, debit, credit, details, invoices }): PartnerOpening => ({ id, kind, accountNo, partnerId, debit, credit, details, invoices }))
      .filter(isKept);
    assertSettled(next, openingStore.partners.filter(mine));
    openingStore.partners = [...openingStore.partners.filter((p) => !mine(p)), ...next];
  },

  /** Cất chi tiết công nợ của một đối tượng; số dư của đối tượng tính lại theo chi tiết. */
  async savePartnerDetail(row: PartnerOpeningRow): Promise<PartnerOpeningRow> {
    await delay();
    const details = row.details.filter(filledDetail);
    const invoices = row.invoices.filter(filledInvoice).map((v) => ({ ...v, docNo: v.docNo.trim() }));
    assertAmounts(details);
    invoices.forEach((v, i) => {
      if (!v.docNo) throw new Error(`Dòng hóa đơn ${i + 1}: chưa nhập số hóa đơn/chứng từ.`);
      if (!(v.amount >= 0) || !(v.outstanding >= 0) || !(v.prepaid >= 0)) throw new Error(`Hóa đơn ${v.docNo}: số tiền không được âm.`);
    });
    const old = openingStore.partners.find((p) => p.id === row.id);
    const hadDetail = Boolean(old && (old.details.length > 0 || old.invoices.length > 0));
    // Bỏ hết chi tiết thì số dư về 0; chưa từng có chi tiết thì giữ số đã gõ.
    const balance = partnerOpeningBalance(row.kind, details, invoices) ?? (hadDetail ? { debit: 0, credit: 0 } : { debit: row.debit, credit: row.credit });
    const next: PartnerOpening = { id: row.id, kind: row.kind, accountNo: row.accountNo, partnerId: row.partnerId, ...balance, details, invoices };
    if (old) assertSettled([next], [old]);
    openingStore.partners = [...openingStore.partners.filter((p) => p.id !== row.id), ...(isKept(next) ? [next] : [])];
    return clone({ ...row, ...next });
  },

  async removeAccount(id: string): Promise<void> {
    await delay();
    openingStore.accounts = openingStore.accounts.filter((r) => r.id !== id);
  },
  async removeBank(id: string): Promise<void> {
    await delay();
    openingStore.banks = openingStore.banks.filter((r) => r.id !== id);
  },
  async removePartner(id: string): Promise<void> {
    await delay();
    const row = openingStore.partners.find((r) => r.id === id);
    if (!row) return;
    assertSettled([], [row]);
    openingStore.partners = openingStore.partners.filter((r) => r.id !== id);
  },

  /**
   * Kiểm tra công nợ theo hóa đơn và tồn kho VTHH. Công nợ: đối tượng có số dư mà chưa nhập chi tiết hóa đơn (không theo dõi
   * được tuổi nợ), hoặc tổng hóa đơn khác số dư. Tồn kho: giá trị tồn đầu kỳ của các mặt hàng so với số dư tài khoản kho
   * (nhóm 15x). `[GIẢ ĐỊNH]` MISA không cho ảnh kết quả nên đặt theo cách hiểu này.
   */
  async check(): Promise<OpeningCheck> {
    await delay(80);
    const objects = await accountObjectsDb.list();
    const debts = openingStore.partners
      .filter((p) => p.kind !== 'employee')
      .flatMap((p) => {
        const object = objects.find((o) => o.id === p.partnerId);
        const balance = p.kind === 'vendor' ? p.credit - p.debit : p.debit - p.credit;
        const invoiceTotal = p.invoices.reduce((sum, v) => sum + v.outstanding - v.prepaid, 0);
        const reason = p.invoices.length === 0 ? (balance !== 0 ? 'Chưa nhập chi tiết theo hóa đơn' : '') : invoiceTotal !== balance ? 'Tổng hóa đơn khác số dư' : '';
        return reason ? [{ kind: p.kind, accountNo: p.accountNo, code: object?.code ?? '', name: object?.name ?? '', balance, invoiceTotal, reason }] : [];
      })
      .sort((a, b) => a.accountNo.localeCompare(b.accountNo) || a.code.localeCompare(b.code));

    const items = await itemsDb.list();
    const stockBy = new Map<string, number>();
    for (const lot of inventoryDb.openingLots()) {
      const account = items.find((i) => i.id === lot.itemId)?.inventoryAccount || '1561';
      stockBy.set(account, (stockBy.get(account) ?? 0) + (lot.opening?.value ?? 0));
    }
    const ledgerBy = new Map<string, number>();
    for (const a of openingStore.accounts) if (a.accountNo.startsWith('15')) ledgerBy.set(a.accountNo, (ledgerBy.get(a.accountNo) ?? 0) + a.debit - a.credit);
    const stock = [...new Set([...stockBy.keys(), ...ledgerBy.keys()])]
      .sort()
      .map((accountNo) => ({ accountNo, ledger: ledgerBy.get(accountNo) ?? 0, stock: Math.round(stockBy.get(accountNo) ?? 0) }))
      .filter((r) => r.ledger !== r.stock);
    return clone({ debts, stock });
  },

  async stockLines(): Promise<OpeningStockLine[]> {
    await delay(80);
    const items = await itemsDb.list();
    return clone(
      inventoryDb
        .openingLots()
        .map((lot): OpeningStockLine => {
          const item = items.find((i) => i.id === lot.itemId);
          const entry = lot.opening!;
          return {
            id: lot.id,
            receiptDate: lot.receiptDate,
            receiptNo: lot.receiptNo,
            itemId: lot.itemId,
            itemCode: item?.code ?? '',
            itemName: item?.name ?? '',
            warehouseCode: lot.warehouseCode,
            unit: entry.unit,
            quantity: entry.quantity,
            unitPrice: entry.quantity ? entry.value / entry.quantity : 0,
            value: entry.value,
            lotNo: lot.lotNo ?? '',
            expiryDate: lot.expiryDate,
            rate: entry.rate,
            operator: entry.operator,
            performerId: entry.performerId,
          };
        })
        .sort((a, b) => a.receiptDate.localeCompare(b.receiptDate) || a.itemCode.localeCompare(b.itemCode)),
    );
  },

  /**
   * Lưu toàn bộ tồn đầu kỳ; lô đã xuất thì không được xóa, đổi hàng, đổi kho hay giảm dưới số đã xuất.
   * Số lượng, giá trị được âm hoặc bằng 0 như dữ liệu MISA. Dòng mới ghi tên `performerId`, dòng cũ giữ người đã thêm.
   */
  async saveStock(lines: OpeningStockLine[], performerId: string): Promise<void> {
    await delay();
    if (!performerId) throw new Error('Chọn người thực hiện.');
    const before = new Map(inventoryDb.openingLots().map((lot) => [lot.id, lot]));
    lines.forEach((line, i) => {
      const at = `Dòng ${i + 1}${line.itemCode ? ` (${line.itemCode})` : ''}`;
      if (!line.itemId) throw new Error(`${at}: chưa chọn mã hàng.`);
      if (!line.warehouseCode) throw new Error(`${at}: chưa chọn kho.`);
      if (!line.receiptDate) throw new Error(`${at}: chưa nhập ngày nhập kho.`);
      if (!Number.isFinite(line.quantity) || !Number.isFinite(line.value)) throw new Error(`${at}: số lượng, giá trị tồn không hợp lệ.`);
    });
    for (const old of inventoryDb.openingLots()) {
      const issued = inventoryDb.issuedOf(old.id);
      if (issued === 0) continue;
      const line = lines.find((l) => l.id === old.id);
      if (!line || line.itemId !== old.itemId || line.warehouseCode !== old.warehouseCode || openingMainQuantity(line) < issued) {
        throw new Error(`Lô tồn đầu kỳ đã xuất ${issued}, không được xóa, đổi mã hàng, đổi kho hay giảm dưới số đã xuất.`);
      }
    }
    inventoryDb.setOpeningLots(
      lines.map((line): StockLot => {
        const quantity = openingMainQuantity(line);
        return {
          id: line.id,
          itemId: line.itemId!,
          receiptNo: line.receiptNo.trim() || 'OPN',
          description: 'Tồn đầu kỳ',
          receiptDate: line.receiptDate,
          warehouseCode: line.warehouseCode,
          lotNo: line.lotNo.trim() || undefined,
          expiryDate: line.expiryDate,
          quantity,
          unitCost: quantity ? line.value / quantity : 0,
          opening: {
            unit: line.unit,
            quantity: line.quantity,
            rate: line.rate,
            operator: line.operator,
            value: line.value,
            performerId: before.get(line.id)?.opening?.performerId ?? performerId,
          },
        };
      }),
    );
  },
};
