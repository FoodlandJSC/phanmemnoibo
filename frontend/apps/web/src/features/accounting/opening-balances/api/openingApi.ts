import type { AccountObjectKind, BankOpeningRow, OpeningAmounts, PartnerOpeningRow } from '@foodland/shared';
import { openingDb } from '@/mocks/openingDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const openingApi = {
  overview: () => openingDb.overview(),
  check: () => openingDb.check(),
  bankEntries: (defaultAccountNo: string) => openingDb.bankEntries(defaultAccountNo),
  partnerEntries: (kind: AccountObjectKind, accountNo: string) => openingDb.partnerEntries(kind, accountNo),
  saveAccount: (accountNo: string, amounts: OpeningAmounts) => openingDb.saveAccount(accountNo, amounts),
  saveBanks: (rows: BankOpeningRow[]) => openingDb.saveBanks(rows),
  savePartners: (kind: AccountObjectKind, accountNo: string, rows: PartnerOpeningRow[]) => openingDb.savePartners(kind, accountNo, rows),
  savePartnerDetail: (row: PartnerOpeningRow) => openingDb.savePartnerDetail(row),
  removeAccount: (id: string) => openingDb.removeAccount(id),
  removeBank: (id: string) => openingDb.removeBank(id),
  removePartner: (id: string) => openingDb.removePartner(id),
};
