import type { DebtKind, ID, ISODate, OffsetPreview } from '@foodland/shared';
import { collectionDriveDb } from '@/mocks/collectionDriveDb';
import { offsetDb, type AmountOf } from '@/mocks/offsetDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thay bằng lời gọi HTTP cùng chữ ký. */
export const offsetApi = {
  candidates: (kind: DebtKind, partnerId: ID, asOf: ISODate) =>
    offsetDb.candidates(kind, partnerId, asOf),
  partners: (kind: DebtKind, asOf: ISODate) => offsetDb.partners(kind, asOf),
  create: (kind: DebtKind, partnerId: ID, date: ISODate, payments: AmountOf[], debts: AmountOf[]) =>
    offsetDb.create(kind, partnerId, date, payments, debts),
  preview: (kind: DebtKind, partnerIds: ID[], date: ISODate) =>
    offsetDb.preview(kind, partnerIds, date),
  commit: (kind: DebtKind, date: ISODate, previews: OffsetPreview[]) =>
    offsetDb.commit(kind, date, previews),
  lines: (kind: DebtKind, partnerId: ID) => offsetDb.lines(kind, partnerId),
  remove: (kind: DebtKind, lineIds: ID[]) => offsetDb.remove(kind, lineIds),
  nettingPartners: (asOf: ISODate) => offsetDb.nettingPartners(asOf),
  nettingDocs: (partnerId: ID, asOf: ISODate) => offsetDb.nettingDocs(partnerId, asOf),
  netting: offsetDb.netting.bind(offsetDb),
  totalReceivable: (asOf: ISODate) => collectionDriveDb.totalReceivable(asOf),
  createDrive: collectionDriveDb.create.bind(collectionDriveDb),
};
