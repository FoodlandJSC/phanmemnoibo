import type { ColDef, ICellRendererParams } from 'ag-grid-community';
import { createElement } from 'react';
import { DEBT_LEVEL_ORDER, DEBT_STATUS_LABEL, levelOfDays, overdueDaysOf, type DebtDoc, type DebtKind, type DebtLevel, type DebtRow } from '@foodland/shared';
import { fmtDate, fmtNumber } from '@/shared/lib/format';

export type DebtGridRow = DebtRow & {
  id: string;
  totalLabel?: string;
  groupNames: string;
  level: DebtLevel;
  maxOverdueDays: number;
  overdueAmount: number;
};
export type DebtDocRow = DebtDoc & { totalLabel?: string };

/** Số âm hiện trong ngoặc như MISA, ví dụ (1.500.000). */
export const fmtDebt = (value: number | null | undefined) =>
  value === null || value === undefined ? '' : value < 0 ? `(${fmtNumber(-value)})` : fmtNumber(value);

function money<T>(field: keyof T & string, headerName: string, width = 170): ColDef<T> {
  return {
    field,
    headerName,
    width,
    type: 'rightAligned',
    filter: 'agNumberColumnFilter',
    valueFormatter: (p: { value: unknown }) => fmtDebt(p.value as number),
  } as unknown as ColDef<T>;
}

/** Nhãn màu mức độ quá hạn (xanh, vàng, đỏ); luôn kèm chữ để không chỉ dựa vào màu. */
export function levelTag(level: DebtLevel, days: number) {
  const text = level === 'ok' ? 'Chưa quá hạn' : `Quá hạn ${fmtNumber(days)} ngày`;
  return createElement('span', { className: `debt-tag debt-tag-${level}` }, text);
}

const levelColumn: ColDef<DebtGridRow> = {
  colId: 'level',
  headerName: 'Mức độ',
  width: 160,
  pinned: 'left',
  cellClass: (p) => (p.data && !p.node?.rowPinned ? `debt-cell-${p.data.level}` : ''),
  valueGetter: (p) => (p.data && !p.node?.rowPinned ? (p.data.level === 'ok' ? 'Chưa quá hạn' : `Quá hạn ${p.data.maxOverdueDays} ngày`) : ''),
  // Sắp xếp theo mức đỏ, vàng, xanh rồi tới số ngày quá hạn.
  comparator: (_a, _b, nodeA, nodeB) =>
    DEBT_LEVEL_ORDER.indexOf(nodeA.data?.level ?? 'ok') - DEBT_LEVEL_ORDER.indexOf(nodeB.data?.level ?? 'ok') ||
    (nodeB.data?.maxOverdueDays ?? 0) - (nodeA.data?.maxOverdueDays ?? 0),
  cellRenderer: (p: ICellRendererParams<DebtGridRow>) => (p.data && !p.node.rowPinned ? levelTag(p.data.level, p.data.maxOverdueDays) : null),
};

/** Cột của lưới danh sách đối tượng còn nợ, theo MISA. Quận/Huyện chưa có trong hồ sơ đối tượng nên bỏ. */
export function partnerColumns(kind: DebtKind): ColDef<DebtGridRow>[] {
  const receivable = kind === 'receivable';
  const code: ColDef<DebtGridRow> = { field: 'code', headerName: receivable ? 'Mã khách hàng' : 'Mã nhà cung cấp', width: 150 };
  const name: ColDef<DebtGridRow> = {
    field: 'name',
    headerName: receivable ? 'Tên khách hàng' : 'Tên nhà cung cấp',
    width: 260,
    valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string),
  };
  return [
    levelColumn,
    ...(receivable ? [code, name] : [name, code]),
    money<DebtGridRow>('invoiceOutstanding', receivable ? 'Số còn phải thu theo HĐ' : 'Số còn phải trả theo HĐ'),
    money<DebtGridRow>('other', receivable ? 'Số thu trước/Giảm trừ khác' : 'Số trả trước/Giảm trừ khác'),
    money<DebtGridRow>('balance', receivable ? 'Số còn phải thu' : 'Số còn phải trả'),
    money<DebtGridRow>('overdueAmount', receivable ? 'Số nợ đã quá hạn' : 'Số nợ đã quá hạn phải trả'),
    { field: 'address', headerName: 'Địa chỉ', width: 260 },
    { field: 'taxCode', headerName: 'Mã số thuế', width: 140 },
    { field: 'phone', headerName: 'Điện thoại', width: 150 },
    ...(receivable
      ? [
          { field: 'mobile', headerName: 'ĐT di động', width: 140 },
          { field: 'fax', headerName: 'Fax', width: 130 },
          { field: 'email', headerName: 'Email', width: 180 },
        ]
      : []),
    { field: 'contactName', headerName: 'Người liên hệ', width: 150 },
    ...(receivable
      ? [
          { field: 'contactMobile', headerName: 'ĐTDĐ người liên hệ', width: 160 },
          { field: 'contactEmail', headerName: 'Email người liên hệ', width: 180 },
        ]
      : []),
    { field: 'province', headerName: 'Tỉnh/Thành phố', width: 150 },
    { field: 'ward', headerName: 'Xã/Phường', width: 150 },
    { field: 'groupNames', headerName: receivable ? 'Nhóm khách hàng' : 'Nhóm nhà cung cấp', flex: 1, minWidth: 200 },
  ] as ColDef<DebtGridRow>[];
}

const date = (field: string, headerName: string): ColDef<DebtDocRow> => ({
  field: field as keyof DebtDocRow,
  headerName,
  width: 130,
  valueFormatter: (p) => fmtDate(p.value as string | null),
  cellStyle: { textAlign: 'center' },
  headerClass: 'header-center',
});

/** Cột lưới "Chi tiết"; `openDoc` mở chứng từ khi bấm vào số chứng từ. */
export function docColumns(kind: DebtKind, openDoc: (doc: DebtDoc) => void, asOf: string): ColDef<DebtDocRow>[] {
  const receivable = kind === 'receivable';
  const amount = (field: keyof DebtDocRow & string, headerName: string) => money<DebtDocRow>(field, headerName, 160);
  return [
    date('postingDate', 'Ngày hạch toán'),
    date('voucherDate', 'Ngày chứng từ'),
    {
      field: 'voucherNo',
      headerName: 'Số chứng từ',
      width: 140,
      cellRenderer: (p: ICellRendererParams<DebtDocRow>) =>
        p.data && !p.node.rowPinned
          ? createElement('a', { className: 'ref-link', role: 'button', tabIndex: 0, onClick: () => openDoc(p.data!) }, p.data.voucherNo)
          : (p.data?.totalLabel ?? ''),
    },
    ...(receivable ? [] : [date('invoiceDate', 'Ngày hóa đơn'), { field: 'invoiceNo', headerName: 'Số hóa đơn', width: 140 } as ColDef<DebtDocRow>]),
    date('dueDate', 'Hạn thanh toán'),
    {
      colId: 'overdue',
      headerName: 'Mức độ quá hạn',
      width: 160,
      valueGetter: (p) => (p.data && !p.data.totalLabel ? overdueDaysOf(p.data, asOf) : null),
      cellRenderer: (p: ICellRendererParams<DebtDocRow>) => {
        if (!p.data || p.data.totalLabel || p.data.outstanding <= 0) return null;
        const days = overdueDaysOf(p.data, asOf);
        return levelTag(levelOfDays(days), days);
      },
    },
    amount('amount', receivable ? 'Phải thu theo HĐ' : 'Phải trả theo HĐ'),
    amount('settled', receivable ? 'Số đã thu/Giảm trừ HĐ' : 'Số đã trả/Giảm trừ HĐ'),
    amount('outstanding', receivable ? 'Số còn phải thu theo HĐ' : 'Số còn phải trả theo HĐ'),
    amount('other', receivable ? 'Số thu trước/Giảm trừ khác' : 'Số trả trước/Giảm trừ khác'),
    amount('balance', receivable ? 'Số còn phải thu' : 'Số còn phải trả'),
    ...(receivable
      ? [
          {
            field: 'status',
            headerName: 'Tình trạng',
            flex: 1,
            minWidth: 160,
            valueFormatter: (p: { value: unknown }) => (p.value ? DEBT_STATUS_LABEL[p.value as DebtDoc['status']] : ''),
          } as ColDef<DebtDocRow>,
        ]
      : []),
  ];
}

export function docTotalRow(docs: DebtDoc[]): DebtDocRow[] {
  const sum = (of: (d: DebtDoc) => number) => docs.reduce((total, d) => total + of(d), 0);
  return [
    {
      id: '__total__',
      docKind: 'salesVoucher',
      docId: '',
      postingDate: '',
      voucherDate: '',
      voucherNo: '',
      invoiceDate: null,
      invoiceNo: '',
      dueDate: null,
      amount: sum((d) => d.amount),
      settled: sum((d) => d.settled),
      outstanding: sum((d) => d.outstanding),
      other: sum((d) => d.other),
      balance: sum((d) => d.balance),
      status: 'normal',
      totalLabel: `Số dòng = ${docs.length}`,
    },
  ];
}
