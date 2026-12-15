import { z } from 'zod';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ');
const text = z.string().max(100).default('');
const list = z.array(z.string().max(100)).max(5000).default([]);
const flag = z.boolean().default(false);

/** Tham số báo cáo (`ReportParams`); trường không gửi lên lấy giá trị trống. */
export const reportRunSchema = z.object({
  id: z.string().max(60),
  params: z.object({
    from: date,
    to: date,
    partnerIds: list,
    groupCode: text,
    statBy: text,
    onlyActive: flag,
    hideZero: flag,
    merge: flag,
    ranges: z.array(z.number()).max(20).default([30, 60, 90, 120]),
    noticeDate: date,
    itemIds: list,
    categoryCode: text,
    employeeId: text,
    mergeTax: flag,
    warehouseCodes: list,
    categoryPicks: list,
    docIds: list,
    unpaidOnly: flag,
    mergeItems: flag,
    doneToPeriodEnd: flag,
    skipCompleted: flag,
    toolTypeId: text,
    departmentCodes: list,
    skipUsedUp: flag,
    currency: text,
    accountNo: text,
    accountCodes: list,
    bankAccountId: text,
    sortByCreated: flag,
    accountLevel: z.number().int().min(0).max(10).default(3),
    bothSides: flag,
    statements: list,
    director: text,
    timeStep: z.enum(['month', 'quarter', 'year']).default('month'),
    expenseLevel: z.number().int().min(0).max(10).default(3),
    showRatio: flag,
    compareYears: z.number().int().min(0).max(20).default(1),
    docTypes: list,
    statCodes: list,
    showInvoice: flag,
    showCarried: flag,
    parentCounter: flag,
    expenseItemCodes: list,
    workCodes: list,
    unitKnownOnly: flag,
    onlyDiff: flag,
  }),
});

export const periodSchema = z.object({ from: date, to: date });

export const statsParamsSchema = periodSchema.extend({
  compare: z.enum(['previous', 'lastYear']).optional(),
  region: z.string().max(100).optional(),
  groupCode: z.string().max(100).optional(),
  categoryCode: z.string().max(100).optional(),
  groupCodeExact: z.string().max(100).optional(),
  salesPersonId: z.string().max(30).optional(),
  itemId: z.string().max(30).optional(),
  customerId: z.string().max(30).optional(),
});

export const statsBodySchema = z.object({
  params: statsParamsSchema,
  by: z.enum(['region', 'channel']).optional(),
  includeAssigned: z.boolean().optional(),
});
