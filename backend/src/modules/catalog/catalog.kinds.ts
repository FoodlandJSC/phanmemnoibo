import { sql } from 'kysely';
import { z } from 'zod';
import type { FunctionKey } from '@foodland/shared';
import { badRequest } from '@/common/errors';
import type { CatalogEntry } from '@/db/schema';
import type { Selectable } from 'kysely';

export type CatalogRow = Selectable<CatalogEntry>;

/** Phần của hàng catalog_entry do từng loại tự dựng từ dữ liệu FE gửi lên. */
export interface RowParts {
  name: string;
  description: string | null;
  parentCode: string | null;
  attrs: Record<string, unknown>;
}

/**
 * Mô tả một danh mục nhỏ lưu trong catalog_entry. `id` mà FE thấy chính là mã (code):
 * các bảng khác chỉ lưu mã nên không cần id riêng.
 */
export interface KindSpec<I extends object = any> {
  /** Đường dẫn: /api/catalog/<slug>. */
  slug: string;
  /** Tên đối tượng ghi vào nhật ký. */
  label: string;
  /** Quyền cần "Toàn quyền" để thêm, sửa, xóa. Xem danh sách thì ai đăng nhập cũng được (các trang khác dùng làm ô chọn). */
  fn: FunctionKey;
  /** Giá trị cột `kind`. Mục thu và mục chi là hai kind nhưng chung một danh sách, chung không gian mã. */
  dbKinds: string[];
  schema: z.ZodType<I>;
  dbKindOf: (input: I) => string;
  codeOf: (input: I) => string;
  rowOf: (input: I) => RowParts;
  dtoOf: (row: CatalogRow) => Record<string, unknown>;
  /** Tên cột (ở mọi bảng thật) đang lưu mã của danh mục này; dùng kiểm tra "đang được dùng". */
  usageColumns: string[];
  /** Có cột "Thuộc" (cây) không. */
  tree: boolean;
  /** Đổi mã: 'cascade' = sửa mã ở mọi nơi đang dùng; 'block' = không cho đổi khi đang được dùng. */
  rename: 'cascade' | 'block';
  /** Nhãn dùng trong thông báo, ví dụ "Mã điều khoản". */
  codeLabel: string;
  /** Luật riêng ngoài schema (ném lỗi bằng badRequest). `parent` là hàng cha nếu có. */
  check?: (input: I, parent: CatalogRow | undefined) => void;
  /** Lý do không được xóa (ngoài: còn dòng con, đang được dùng). */
  protect?: (row: CatalogRow) => string | null;
  /** Nhãn các thuộc tính trong `attrs` để ghi nhật ký. */
  attrLabels?: Record<string, string>;
  /**
   * Nhóm có thành viên: bảng khác giữ mã nhóm trong một cột mảng (account_object.group_codes, item.category_codes).
   * Input có `memberIds` (id thành viên); lưu nhóm thì đặt lại cột mảng của các thành viên.
   */
  members?: { table: string; idColumn: string; column: string };
  /** Chỗ khác ngoài cột mã thường dùng (ví dụ trong JSONB): câu SELECT trả dòng nếu mã đang được dùng. */
  usageSql?: (code: string) => ReturnType<typeof sql>;
}

const attrsOf = (row: CatalogRow) => (row.attrs ?? {}) as Record<string, any>;

const code = (label: string) => z.string().trim().min(1, `Nhập ${label.toLowerCase()}.`).max(50, `${label} tối đa 50 ký tự.`);
const name = (label: string) => z.string().trim().min(1, `Nhập ${label.toLowerCase()}.`).max(255, `${label} tối đa 255 ký tự.`);
const description = z.string().trim().max(500, 'Mô tả tối đa 500 ký tự.').default('');
const parentId = z.string().trim().min(1).nullable().default(null);
const isActive = z.boolean().default(true);
const money = (label: string) => z.number({ error: `${label} phải là số.` }).min(0, `${label} không được âm.`).max(1e15);

/** Phần chung của danh mục dạng cây: mã, tên, mô tả, thuộc, ngừng theo dõi. */
function treeSpec<I extends { code: string; name: string; description?: string; parentId: string | null; isActive: boolean }>(
  base: Pick<KindSpec<I>, 'slug' | 'label' | 'fn' | 'schema' | 'usageColumns' | 'codeLabel'> & Partial<KindSpec<I>> & { dbKind: string },
): KindSpec<I> {
  const { dbKind, ...rest } = base;
  return {
    dbKinds: [dbKind],
    dbKindOf: () => dbKind,
    codeOf: (input) => input.code,
    rowOf: (input) => ({ name: input.name, description: input.description || null, parentCode: input.parentId, attrs: {} }),
    dtoOf: (row) => ({ id: row.code, code: row.code, name: row.name, parentId: row.parentCode, description: row.description ?? '', isActive: row.isActive }),
    tree: true,
    rename: 'block',
    ...rest,
  };
}

const treeFields = (codeLabel: string, nameLabel = 'Tên') => ({
  code: code(codeLabel),
  name: name(nameLabel),
  parentId,
  description,
  isActive,
});

/* ---------- Đơn vị tính: mã = tên (các bảng lưu thẳng tên đơn vị) ---------- */
const unitSchema = z.object({ name: name('Đơn vị tính'), description, isActive });
const unitSpec: KindSpec<z.infer<typeof unitSchema>> = {
  slug: 'units',
  label: 'Đơn vị tính',
  fn: 'items',
  dbKinds: ['UNIT'],
  schema: unitSchema,
  dbKindOf: () => 'UNIT',
  codeOf: (input) => input.name,
  rowOf: (input) => ({ name: input.name, description: input.description || null, parentCode: null, attrs: {} }),
  dtoOf: (row) => ({ id: row.code, name: row.name, description: row.description ?? '', isActive: row.isActive }),
  usageColumns: ['unit', 'main_unit'],
  tree: false,
  rename: 'block',
  codeLabel: 'Đơn vị tính',
};

/* ---------- Điều khoản thanh toán ---------- */
const paymentTermSchema = z.object({
  code: code('Mã điều khoản'),
  name: name('Tên điều khoản'),
  creditDays: z.number().int('Số ngày được nợ phải là số nguyên.').min(0).max(3650),
  discountDays: z.number().int('Thời hạn hưởng chiết khấu phải là số nguyên.').min(0).max(3650),
  discountRate: z.number().min(0, 'Tỷ lệ chiết khấu từ 0 đến 100%.').max(100, 'Tỷ lệ chiết khấu từ 0 đến 100%.'),
  isActive,
});
const paymentTermSpec: KindSpec<z.infer<typeof paymentTermSchema>> = {
  slug: 'payment-terms',
  label: 'Điều khoản thanh toán',
  fn: 'accounting',
  dbKinds: ['PAYMENT_TERM'],
  schema: paymentTermSchema,
  dbKindOf: () => 'PAYMENT_TERM',
  codeOf: (input) => input.code,
  rowOf: (input) => ({
    name: input.name,
    description: null,
    parentCode: null,
    attrs: { creditDays: input.creditDays, discountDays: input.discountDays, discountRate: input.discountRate },
  }),
  dtoOf: (row) => ({
    id: row.code,
    code: row.code,
    name: row.name,
    creditDays: Number(attrsOf(row).creditDays ?? 0),
    discountDays: Number(attrsOf(row).discountDays ?? 0),
    discountRate: Number(attrsOf(row).discountRate ?? 0),
    isActive: row.isActive,
  }),
  usageColumns: ['payment_term', 'default_payment_term'],
  tree: false,
  rename: 'block',
  codeLabel: 'Mã điều khoản',
  check: (input) => {
    if (input.creditDays > 0 && input.discountDays > input.creditDays) throw badRequest('Thời hạn hưởng chiết khấu không dài hơn số ngày được nợ.');
  },
  attrLabels: { creditDays: 'Số ngày được nợ', discountDays: 'Thời hạn hưởng chiết khấu', discountRate: 'Tỷ lệ chiết khấu (%)' },
};

/* ---------- Khoản mục chi phí ---------- */
const expenseSchema = z.object(treeFields('Mã khoản mục'));
const expenseSpec = treeSpec<z.infer<typeof expenseSchema>>({
  slug: 'expense-items',
  label: 'Khoản mục chi phí',
  fn: 'accounting',
  dbKind: 'EXPENSE_ITEM',
  schema: expenseSchema,
  usageColumns: ['expense_item'],
  codeLabel: 'Mã khoản mục',
});

/* ---------- Mã thống kê ---------- */
const statSchema = z.object(treeFields('Mã thống kê'));
const statSpec = treeSpec<z.infer<typeof statSchema>>({
  slug: 'stat-codes',
  label: 'Mã thống kê',
  fn: 'accounting',
  dbKind: 'STAT_CODE',
  schema: statSchema,
  usageColumns: ['stat_code'],
  codeLabel: 'Mã thống kê',
});

/* ---------- Loại công cụ dụng cụ ---------- */
const toolTypeSchema = z.object(treeFields('Mã loại'));
const toolTypeSpec = treeSpec<z.infer<typeof toolTypeSchema>>({
  slug: 'tool-types',
  label: 'Loại công cụ dụng cụ',
  fn: 'tools',
  dbKind: 'TOOL_TYPE',
  schema: toolTypeSchema,
  usageColumns: ['tool_type'],
  codeLabel: 'Mã loại',
});

/* ---------- Mục thu/chi: hai kind, chung một danh sách và một không gian mã ---------- */
const cashFlowSchema = z.object({ ...treeFields('Mã mục thu/chi'), kind: z.enum(['receipt', 'payment'], { error: 'Chọn mục thu hoặc mục chi.' }), recurring: z.boolean().default(false) });
const CASH_FLOW_KIND = { receipt: 'CASH_FLOW_RECEIPT', payment: 'CASH_FLOW_PAYMENT' } as const;
const cashFlowSpec = treeSpec<z.infer<typeof cashFlowSchema>>({
  slug: 'cash-flow-items',
  label: 'Mục thu/chi',
  fn: 'accounting',
  dbKind: CASH_FLOW_KIND.receipt,
  schema: cashFlowSchema,
  usageColumns: ['cash_flow_item'],
  codeLabel: 'Mã mục thu/chi',
  attrLabels: { recurring: 'Phát sinh định kỳ hàng tháng' },
  check: (input, parent) => {
    if (parent && parent.kind !== CASH_FLOW_KIND[input.kind]) throw badRequest('"Thuộc" phải cùng loại mục thu hoặc mục chi.');
  },
});
cashFlowSpec.dbKinds = Object.values(CASH_FLOW_KIND);
cashFlowSpec.dbKindOf = (input) => CASH_FLOW_KIND[input.kind];
cashFlowSpec.rowOf = (input) => ({ name: input.name, description: input.description || null, parentCode: input.parentId, attrs: { recurring: input.recurring } });
cashFlowSpec.dtoOf = (row) => ({
  id: row.code,
  kind: row.kind === CASH_FLOW_KIND.payment ? 'payment' : 'receipt',
  code: row.code,
  name: row.name,
  parentId: row.parentCode,
  description: row.description ?? '',
  recurring: attrsOf(row).recurring === true,
  isActive: row.isActive,
});

/* ---------- Mẫu số hóa đơn, hình thức thanh toán ---------- */
const invoiceTemplateSchema = z.object({ code: code('Mẫu số'), name: name('Tên mẫu số'), isActive });
const invoiceTemplateSpec: KindSpec<z.infer<typeof invoiceTemplateSchema>> = {
  slug: 'invoice-templates',
  label: 'Mẫu số hóa đơn',
  fn: 'accounting',
  dbKinds: ['INVOICE_TEMPLATE'],
  schema: invoiceTemplateSchema,
  dbKindOf: () => 'INVOICE_TEMPLATE',
  codeOf: (input) => input.code,
  rowOf: (input) => ({ name: input.name, description: null, parentCode: null, attrs: {} }),
  dtoOf: (row) => ({ id: row.code, code: row.code, name: row.name, isActive: row.isActive }),
  usageColumns: ['invoice_form'],
  tree: false,
  rename: 'block',
  codeLabel: 'Mẫu số',
};

const paymentFormSchema = z.object({ name: name('Tên'), description });
const paymentFormSpec: KindSpec<z.infer<typeof paymentFormSchema>> = {
  slug: 'payment-forms',
  label: 'Hình thức thanh toán',
  fn: 'accounting',
  dbKinds: ['PAYMENT_FORM'],
  schema: paymentFormSchema,
  dbKindOf: () => 'PAYMENT_FORM',
  codeOf: (input) => input.name,
  rowOf: (input) => ({ name: input.name, description: input.description || null, parentCode: null, attrs: {} }),
  dtoOf: (row) => ({ id: row.code, name: row.name, description: row.description ?? '' }),
  usageColumns: [],
  tree: false,
  rename: 'block',
  codeLabel: 'Hình thức thanh toán',
};

/* ---------- Cơ cấu tổ chức ---------- */
const departmentSchema = z.object({ ...treeFields('Mã đơn vị'), level: z.string().trim().max(50).default(''), salaryExpenseAccount: z.string().trim().max(20).default('') });
const departmentSpec = treeSpec<z.infer<typeof departmentSchema>>({
  slug: 'departments',
  label: 'Cơ cấu tổ chức',
  fn: 'employees',
  dbKind: 'DEPARTMENT',
  schema: departmentSchema,
  usageColumns: ['department'],
  codeLabel: 'Mã đơn vị',
  rename: 'cascade',
  rowOf: (input) => ({
    name: input.name,
    description: input.description || null,
    parentCode: input.parentId,
    attrs: { level: input.level, salaryExpenseAccount: input.salaryExpenseAccount },
  }),
  dtoOf: (row) => ({
    id: row.code,
    code: row.code,
    name: row.name,
    parentId: row.parentCode,
    description: row.description ?? '',
    level: String(attrsOf(row).level ?? ''),
    salaryExpenseAccount: String(attrsOf(row).salaryExpenseAccount ?? ''),
    isActive: row.isActive,
  }),
  protect: (row) => (row.parentCode === null ? 'Không thể xóa đơn vị gốc.' : null),
  attrLabels: { level: 'Cấp tổ chức', salaryExpenseAccount: 'TK chi phí lương' },
});

/* ---------- Nhóm khách hàng, nhà cung cấp; nhóm vật tư (cây, có thành viên) ---------- */
const memberIds = z.array(z.string().regex(/^\d+$/, 'Mã thành viên không hợp lệ.')).optional();
const partnerGroupSchema = z.object({ ...treeFields('Mã nhóm'), memberIds });
const partnerGroupSpec = treeSpec<z.infer<typeof partnerGroupSchema>>({
  slug: 'partner-groups',
  label: 'Nhóm khách hàng, nhà cung cấp',
  fn: 'customers',
  dbKind: 'PARTNER_GROUP',
  schema: partnerGroupSchema,
  usageColumns: [],
  codeLabel: 'Mã nhóm',
  rename: 'cascade',
  members: { table: 'account_object', idColumn: 'account_object_id', column: 'group_codes' },
});
const itemCategorySchema = z.object({ code: code('Mã nhóm'), name: name('Tên nhóm'), parentId, isActive, memberIds });
const itemCategorySpec = treeSpec<z.infer<typeof itemCategorySchema>>({
  slug: 'item-categories',
  label: 'Nhóm vật tư, hàng hóa, dịch vụ',
  fn: 'items',
  dbKind: 'ITEM_CATEGORY',
  schema: itemCategorySchema,
  usageColumns: [],
  codeLabel: 'Mã nhóm',
  rename: 'cascade',
  members: { table: 'item', idColumn: 'item_id', column: 'category_codes' },
  rowOf: (input) => ({ name: input.name, description: null, parentCode: input.parentId, attrs: {} }),
  dtoOf: (row) => ({ id: row.code, code: row.code, name: row.name, parentId: row.parentCode, isActive: row.isActive }),
});

/* ---------- Biểu thuế tiêu thụ đặc biệt, thuế tài nguyên ---------- */
const taxSchema = z.object({
  ...treeFields('Mã'),
  unit: z.string().trim().max(50).default(''),
  rate: money('Thuế suất'),
  provincePrice: money('Giá tính thuế của tỉnh').default(0),
  ministryPrice: money('Giá tính thuế của Bộ Tài chính').default(0),
});
const taxSpec = (slug: string, label: string, dbKind: string) =>
  treeSpec<z.infer<typeof taxSchema>>({
    slug,
    label,
    fn: 'accounting',
    dbKind,
    schema: taxSchema,
    usageColumns: [],
    codeLabel: 'Mã',
    rowOf: (input) => ({
      name: input.name,
      description: null,
      parentCode: input.parentId,
      attrs: { unit: input.unit, rate: input.rate, provincePrice: input.provincePrice, ministryPrice: input.ministryPrice },
    }),
    dtoOf: (row) => ({
      id: row.code,
      code: row.code,
      name: row.name,
      parentId: row.parentCode,
      unit: String(attrsOf(row).unit ?? ''),
      rate: Number(attrsOf(row).rate ?? 0),
      provincePrice: Number(attrsOf(row).provincePrice ?? 0),
      ministryPrice: Number(attrsOf(row).ministryPrice ?? 0),
      isActive: row.isActive,
    }),
    attrLabels: { unit: 'Đơn vị tính', rate: 'Thuế suất (%)', provincePrice: 'Giá tính thuế của tỉnh', ministryPrice: 'Giá tính thuế của Bộ Tài chính' },
  });

/* ---------- Ngân hàng: mã = tên viết tắt, tên = tên đầy đủ ---------- */
const bankSchema = z.object({
  shortName: name('Tên viết tắt'),
  fullName: name('Tên đầy đủ'),
  nameEn: z.string().trim().max(255).default(''),
  headOfficeAddress: z.string().trim().max(500).default(''),
  description,
  logo: z.string().max(400_000, 'Ảnh logo quá lớn.').default(''),
  isActive,
});
const bankSpec: KindSpec<z.infer<typeof bankSchema>> = {
  slug: 'banks',
  label: 'Ngân hàng',
  fn: 'accounting',
  dbKinds: ['BANK'],
  schema: bankSchema,
  dbKindOf: () => 'BANK',
  codeOf: (input) => input.shortName,
  rowOf: (input) => ({
    name: input.fullName,
    description: input.description || null,
    parentCode: null,
    attrs: { nameEn: input.nameEn, headOfficeAddress: input.headOfficeAddress, logo: input.logo },
  }),
  dtoOf: (row) => ({
    id: row.code,
    shortName: row.code,
    fullName: row.name,
    nameEn: String(attrsOf(row).nameEn ?? ''),
    headOfficeAddress: String(attrsOf(row).headOfficeAddress ?? ''),
    description: row.description ?? '',
    logo: String(attrsOf(row).logo ?? ''),
    isActive: row.isActive,
  }),
  usageColumns: [],
  usageSql: (code) => sql`SELECT 1 FROM fund_account WHERE profile->>'bankId' = ${code} LIMIT 1`,
  tree: false,
  rename: 'block',
  codeLabel: 'Tên viết tắt',
  attrLabels: { nameEn: 'Tên tiếng Anh', headOfficeAddress: 'Địa chỉ trụ sở' },
};

export const KIND_SPECS: KindSpec[] = [
  unitSpec,
  paymentTermSpec,
  expenseSpec,
  statSpec,
  toolTypeSpec,
  cashFlowSpec,
  invoiceTemplateSpec,
  paymentFormSpec,
  departmentSpec,
  taxSpec('special-taxes', 'Biểu thuế tiêu thụ đặc biệt', 'TAX_SPECIAL'),
  taxSpec('resource-taxes', 'Biểu thuế tài nguyên', 'TAX_RESOURCE'),
  bankSpec,
  partnerGroupSpec,
  itemCategorySpec,
];

export const specOf = (slug: string): KindSpec | undefined => KIND_SPECS.find((spec) => spec.slug === slug);
