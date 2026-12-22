import { z } from 'zod';
import type { Selectable } from 'kysely';
import type { AccountObject as AccountObjectRow } from '@/db/schema';

export type ObjectRow = Selectable<AccountObjectRow>;

const text = (max = 255) => z.string().trim().max(max, `Tối đa ${max} ký tự.`).default('');
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không đúng định dạng.')
  .nullable()
  .default(null);
const amount = (label: string) => z.number({ error: `${label} phải là số.` }).min(0, `${label} không được âm.`).max(1e15).default(0);

/** Dữ liệu FE gửi lên khi thêm, sửa đối tượng (khớp AccountObjectInput trong shared/catalog.ts). */
export const objectSchema = z.object({
  code: z.string().trim().min(1, 'Nhập mã.').max(50, 'Mã tối đa 50 ký tự.'),
  name: z.string().trim().min(1, 'Nhập tên.').max(255, 'Tên tối đa 255 ký tự.'),
  isOrganization: z.boolean().default(true),
  isCustomer: z.boolean().default(false),
  isVendor: z.boolean().default(false),
  isEmployee: z.boolean().default(false),
  isActive: z.boolean().default(true),
  address: text(500),
  taxCode: text(20),
  phone: text(50),
  description: text(1000),
  groupCodes: z.array(z.string().trim().min(1).max(50)).default([]),
  fax: text(50),
  email: text(255),
  website: text(255),
  paymentTerm: z.string().trim().max(50).nullable().default(null),
  creditDays: z.number().int('Số ngày được nợ phải là số nguyên.').min(0).max(3650).nullable().default(null),
  maxDebtAmount: amount('Số nợ tối đa'),
  buyerId: z.string().regex(/^\d+$/).nullable().default(null),
  salesPersonId: z.string().regex(/^\d+$/).nullable().default(null),
  salutation: text(50),
  landline: text(50),
  idCardNo: text(20),
  idIssueDate: date,
  idIssuePlace: text(255),
  region: text(50),
  country: text(100),
  province: text(100),
  ward: text(100),
  contactSalutation: text(50),
  contactName: text(255),
  contactTitle: text(100),
  contactMobile: text(50),
  contactOtherMobile: text(50),
  contactLandline: text(50),
  contactEmail: text(255),
  contactAddress: text(500),
  legalRepresentative: text(255),
  invoiceRecipientName: text(255),
  invoiceRecipientPhone: text(50),
  invoiceRecipientAddress: text(500),
  invoiceRecipientEmail: text(255),
  bankAccounts: z
    .array(z.object({ id: z.string().optional(), accountNumber: text(50), bankName: text(255), branch: text(255), province: text(100) }))
    .default([]),
  deliveryPlaces: z.array(z.object({ id: z.string().optional(), address: text(500) })).default([]),
  gender: z.enum(['male', 'female']).default('male'),
  birthDate: date,
  jobTitle: text(100),
  departmentCode: text(50),
  agreedSalary: amount('Lương thỏa thuận'),
  salaryCoefficient: amount('Hệ số lương'),
  insuranceSalary: amount('Lương đóng BH'),
  contractType: z.enum(['oneYear', 'twoYears', 'indefinite', 'collaborator']).nullable().default(null),
  dependentCount: z.number().int().min(0).max(100).default(0),
});
export type ObjectInput = z.infer<typeof objectSchema>;

/** Trường chỉ ADMIN và vai trò HR (viewPersonal) được xem: lương, CCCD, ngày sinh của nhân viên. */
export const PERSONAL_FIELDS = ['idCardNo', 'idIssueDate', 'idIssuePlace', 'birthDate', 'agreedSalary', 'salaryCoefficient', 'insuranceSalary'] as const;

/** Trường nằm trong cột JSONB `profile`. */
const PROFILE_KEYS = [
  'salutation', 'landline', 'country', 'ward', 'contactSalutation', 'contactMobile', 'contactOtherMobile', 'contactLandline', 'contactEmail',
  'contactAddress', 'legalRepresentative', 'invoiceRecipientName', 'invoiceRecipientPhone', 'invoiceRecipientAddress', 'invoiceRecipientEmail',
  'gender', 'agreedSalary', 'salaryCoefficient', 'insuranceSalary', 'contractType', 'dependentCount',
] as const satisfies readonly (keyof ObjectInput)[];

const empty = (value: string) => (value === '' ? null : value);

export const NEW_ID = () => globalThis.crypto.randomUUID().slice(0, 8);

/** Giá trị ghi vào bảng account_object. `profile` tách riêng để service ghép với dữ liệu cũ. */
export function toColumns(input: ObjectInput) {
  const profile: Record<string, unknown> = {};
  for (const key of PROFILE_KEYS) profile[key] = input[key];
  return {
    objectCode: input.code,
    objectName: input.name,
    isOrganization: input.isOrganization,
    isCustomer: input.isCustomer,
    isVendor: input.isVendor,
    isEmployee: input.isEmployee,
    isActive: input.isActive,
    address: empty(input.address),
    taxCode: empty(input.taxCode),
    phone: empty(input.phone),
    description: empty(input.description),
    groupCodes: input.groupCodes,
    fax: empty(input.fax),
    email: empty(input.email),
    website: empty(input.website),
    defaultPaymentTerm: input.paymentTerm || null,
    maxDebtDays: input.creditDays,
    maxDebtAmount: input.maxDebtAmount,
    buyerId: input.buyerId,
    salesPersonId: input.salesPersonId,
    idCardNo: empty(input.idCardNo),
    idCardIssueDate: input.idIssueDate,
    idCardIssuePlace: empty(input.idIssuePlace),
    region: empty(input.region),
    province: empty(input.province),
    contactName: empty(input.contactName),
    contactTitle: empty(input.contactTitle),
    birthDate: input.birthDate,
    jobTitle: empty(input.jobTitle),
    department: empty(input.departmentCode),
    bankAccounts: JSON.stringify(input.bankAccounts.map((b) => ({ ...b, id: b.id || NEW_ID() }))),
    deliveryAddresses: JSON.stringify(input.deliveryPlaces.map((d) => ({ ...d, id: d.id || NEW_ID() }))),
    profile,
  };
}

const arr = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
const num = (value: unknown) => Number(value ?? 0);
const str = (value: unknown) => (typeof value === 'string' ? value : '');

/** Hàng CSDL thành dữ liệu FE. `showPersonal` = false thì để trống lương, CCCD, ngày sinh của nhân viên. */
export function toObject(row: ObjectRow, showPersonal: boolean) {
  const p = (row.profile ?? {}) as Record<string, unknown>;
  const hide = row.isEmployee && !showPersonal;
  return {
    id: row.accountObjectId,
    code: row.objectCode,
    name: row.objectName,
    isOrganization: row.isOrganization,
    isCustomer: row.isCustomer,
    isVendor: row.isVendor,
    isEmployee: row.isEmployee,
    isActive: row.isActive,
    address: row.address ?? '',
    taxCode: row.taxCode ?? '',
    phone: row.phone ?? '',
    description: row.description ?? '',
    groupCodes: row.groupCodes,
    fax: row.fax ?? '',
    email: row.email ?? '',
    website: row.website ?? '',
    paymentTerm: row.defaultPaymentTerm,
    creditDays: row.maxDebtDays,
    maxDebtAmount: row.maxDebtAmount,
    buyerId: row.buyerId,
    salesPersonId: row.salesPersonId,
    createdDate: row.createdDate,
    salutation: str(p.salutation),
    landline: str(p.landline),
    idCardNo: hide ? '' : (row.idCardNo ?? ''),
    idIssueDate: hide ? null : row.idCardIssueDate,
    idIssuePlace: hide ? '' : (row.idCardIssuePlace ?? ''),
    region: row.region ?? '',
    country: str(p.country),
    province: row.province ?? '',
    ward: str(p.ward),
    contactSalutation: str(p.contactSalutation),
    contactName: row.contactName ?? '',
    contactTitle: row.contactTitle ?? '',
    contactMobile: str(p.contactMobile),
    contactOtherMobile: str(p.contactOtherMobile),
    contactLandline: str(p.contactLandline),
    contactEmail: str(p.contactEmail),
    contactAddress: str(p.contactAddress),
    legalRepresentative: str(p.legalRepresentative),
    invoiceRecipientName: str(p.invoiceRecipientName),
    invoiceRecipientPhone: str(p.invoiceRecipientPhone),
    invoiceRecipientAddress: str(p.invoiceRecipientAddress),
    invoiceRecipientEmail: str(p.invoiceRecipientEmail),
    bankAccounts: arr<Record<string, unknown>>(row.bankAccounts),
    deliveryPlaces: arr<Record<string, unknown>>(row.deliveryAddresses),
    gender: p.gender === 'female' ? 'female' : 'male',
    birthDate: hide ? null : row.birthDate,
    jobTitle: row.jobTitle ?? '',
    departmentCode: row.department ?? '',
    agreedSalary: hide ? 0 : num(p.agreedSalary),
    salaryCoefficient: hide ? 0 : num(p.salaryCoefficient),
    insuranceSalary: hide ? 0 : num(p.insuranceSalary),
    contractType: (p.contractType as string | null | undefined) ?? null,
    dependentCount: num(p.dependentCount),
  };
}
export type ObjectDto = ReturnType<typeof toObject>;

/** Nhận thêm (`add`) hoặc thôi chăm sóc (`remove`) các khách của một nhân viên bán hàng. */
export const assignCustomersSchema = z.object({
  add: z.array(z.string().regex(/^\d+$/)).max(20000).default([]),
  remove: z.array(z.string().regex(/^\d+$/)).max(20000).default([]),
});
export type AssignCustomersInput = z.infer<typeof assignCustomersSchema>;
