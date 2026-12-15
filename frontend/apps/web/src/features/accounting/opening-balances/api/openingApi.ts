import type { AccountObjectKind, BankOpeningRow, OpeningAmounts, OpeningCheck, OpeningOverview, PartnerOpeningRow } from '@foodland/shared';
import { http, query } from '@/shared/api/http';

interface OpeningApi {
  overview: () => Promise<OpeningOverview>;
  check: () => Promise<OpeningCheck>;
  bankEntries: (defaultAccountNo: string) => Promise<BankOpeningRow[]>;
  partnerEntries: (kind: AccountObjectKind, accountNo: string) => Promise<PartnerOpeningRow[]>;
  saveAccount: (accountNo: string, amounts: OpeningAmounts) => Promise<void>;
  saveBanks: (rows: BankOpeningRow[]) => Promise<void>;
  savePartners: (kind: AccountObjectKind, accountNo: string, rows: PartnerOpeningRow[]) => Promise<void>;
  savePartnerDetail: (row: PartnerOpeningRow) => Promise<PartnerOpeningRow>;
  removeAccount: (id: string) => Promise<void>;
  removeBank: (id: string) => Promise<void>;
  removePartner: (id: string) => Promise<void>;
}

export const openingApi: OpeningApi = {
      overview: () => http.get<OpeningOverview>('/opening/overview'),
      check: () => http.get<OpeningCheck>('/opening/check'),
      bankEntries: (defaultAccountNo) => http.get<BankOpeningRow[]>(`/opening/bank-entries${query({ accountNo: defaultAccountNo })}`),
      partnerEntries: (kind, accountNo) => http.get<PartnerOpeningRow[]>(`/opening/partner-entries${query({ kind, accountNo })}`),
      saveAccount: (accountNo, amounts) => http.put(`/opening/accounts/${accountNo}`, amounts),
      saveBanks: (rows) => http.put('/opening/banks', { rows }),
      savePartners: (kind, accountNo, rows) => http.put(`/opening/partners/${kind}/${accountNo}`, { rows }),
      savePartnerDetail: (row) => http.put<PartnerOpeningRow>(`/opening/partner-detail/${row.kind}/${row.accountNo}`, row),
      removeAccount: (id) => http.delete(`/opening/${id}`),
      removeBank: (id) => http.delete(`/opening/${id}`),
      removePartner: (id) => http.delete(`/opening/${id}`),
    };
