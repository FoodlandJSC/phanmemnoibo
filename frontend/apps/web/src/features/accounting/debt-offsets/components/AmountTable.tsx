import { useMemo } from 'react';
import { debtDocTypeLabel, type DebtDoc, type DebtKind } from '@foodland/shared';
import { fmtDate, fmtNumber } from '@/shared/lib/format';
import { InputNumber, Table } from '@/shared/ui';

export type Amounts = Record<string, number>;

interface Props {
  rows: DebtDoc[];
  /** Số đã chọn cho từng chứng từ; chứng từ có trong đây là đang được tích. */
  amounts: Amounts;
  /** Tích hoặc bỏ tích: `suggest` cho biết số điền sẵn khi tích. */
  onSelect: (keys: string[]) => void;
  onAmount: (id: string, value: number) => void;
  /** Số tiền của chứng từ (cột "Số tiền"). */
  total: (doc: DebtDoc) => number;
  /** Số còn lại có thể đối trừ. */
  remain: (doc: DebtDoc) => number;
  remainTitle: string;
  amountTitle: string;
  /** Loại chứng từ tính theo phía phải thu hay phải trả. */
  labelKind: DebtKind;
  /** Có cột Số hóa đơn, Hạn thanh toán (chứng từ công nợ). */
  invoice?: boolean;
  /** Tên nhân viên theo mã (bỏ qua nếu không có cột nhân viên). */
  employees?: Map<string, { code: string; name: string }>;
  emptyText: string;
  loading?: boolean;
}

const num = (value: number) => <span style={{ float: 'right' }}>{fmtNumber(value)}</span>;

/** Lưới chứng từ có ô tích và ô "Số tiền đối trừ" (hộp Đối trừ chứng từ, Bù trừ công nợ). */
export function AmountTable({
  rows,
  amounts,
  onSelect,
  onAmount,
  total,
  remain,
  remainTitle,
  amountTitle,
  labelKind,
  invoice,
  employees,
  emptyText,
  loading,
}: Props) {
  const columns = useMemo(
    () => [
      {
        title: 'Ngày chứng từ',
        width: 105,
        render: (_: unknown, r: DebtDoc) => fmtDate(r.voucherDate),
      },
      { title: 'Số chứng từ', width: 100, render: (_: unknown, r: DebtDoc) => r.voucherNo },
      ...(invoice
        ? [
            { title: 'Số hóa đơn', width: 100, render: (_: unknown, r: DebtDoc) => r.invoiceNo },
            {
              title: 'Hạn thanh toán',
              width: 110,
              render: (_: unknown, r: DebtDoc) => fmtDate(r.dueDate),
            },
          ]
        : []),
      {
        title: 'Diễn giải',
        width: 200,
        ellipsis: true,
        render: (_: unknown, r: DebtDoc) => r.description ?? '',
      },
      ...(employees
        ? [
            {
              title: 'Mã nhân viên',
              width: 105,
              render: (_: unknown, r: DebtDoc) =>
                r.employeeId ? employees.get(r.employeeId)?.code : '',
            },
            {
              title: 'Tên nhân viên',
              width: 150,
              ellipsis: true,
              render: (_: unknown, r: DebtDoc) =>
                r.employeeId ? employees.get(r.employeeId)?.name : '',
            },
          ]
        : []),
      {
        title: 'Số tiền',
        width: 105,
        align: 'right' as const,
        render: (_: unknown, r: DebtDoc) => num(total(r)),
      },
      {
        title: remainTitle,
        width: 115,
        align: 'right' as const,
        render: (_: unknown, r: DebtDoc) => num(remain(r)),
      },
      {
        title: amountTitle,
        width: 130,
        onCell: () => ({ className: 'cell-editable' }),
        render: (_: unknown, r: DebtDoc) => (
          <InputNumber
            size="small"
            min={0}
            max={remain(r)}
            value={amounts[r.id] ?? 0}
            disabled={amounts[r.id] === undefined}
            aria-label={`${amountTitle} ${r.voucherNo}`}
            style={{ width: '100%' }}
            formatter={(v) => fmtNumber(Number(v))}
            parser={(v) => Number(String(v).replace(/\./g, '').replace(/,/g, '')) || 0}
            onChange={(value) => onAmount(r.id, Math.min(Number(value) || 0, remain(r)))}
          />
        ),
      },
      {
        title: 'Loại chứng từ',
        width: 190,
        ellipsis: true,
        render: (_: unknown, r: DebtDoc) => debtDocTypeLabel(r, labelKind),
      },
    ],
    [amounts, amountTitle, employees, invoice, labelKind, onAmount, remain, remainTitle, total],
  );
  const width = columns.reduce((sum, c) => sum + (c.width ?? 100), 40);
  return (
    <>
      <Table<DebtDoc>
        size="small"
        pagination={false}
        rowKey="id"
        loading={loading}
        dataSource={rows}
        columns={columns}
        scroll={{ x: width, y: 150 }}
        locale={{ emptyText }}
        rowSelection={{
          selectedRowKeys: Object.keys(amounts),
          onChange: (keys) => onSelect(keys as string[]),
        }}
      />
      <div className="settle-totals">
        <span>Số dòng = {rows.length}</span>
        <span>
          Số tiền: <b>{fmtNumber(rows.reduce((s, r) => s + total(r), 0))}</b>
        </span>
        <span>
          {remainTitle}: <b>{fmtNumber(rows.reduce((s, r) => s + remain(r), 0))}</b>
        </span>
        <span>
          {amountTitle}: <b>{fmtNumber(Object.values(amounts).reduce((s, v) => s + v, 0))}</b>
        </span>
      </div>
    </>
  );
}

/** Tích một dòng: điền sẵn số còn lại, nhưng không quá phần còn thiếu để hai phía bằng nhau. */
export function suggestAmount(row: DebtDoc, remain: number, own: Amounts, other: Amounts): number {
  const otherSum = Object.values(other).reduce((s, v) => s + v, 0);
  const ownSum = Object.entries(own).reduce((s, [id, v]) => s + (id === row.id ? 0 : v), 0);
  const need = otherSum - ownSum;
  return otherSum > 0 && need > 0 ? Math.min(remain, need) : remain;
}

/** Áp kết quả `onSelect` vào `amounts`: thêm khóa mới (điền sẵn), bỏ khóa không còn. */
export function selectAmounts(
  keys: string[],
  rows: DebtDoc[],
  own: Amounts,
  other: Amounts,
  remain: (d: DebtDoc) => number,
): Amounts {
  const next: Amounts = {};
  for (const key of keys) {
    const row = rows.find((r) => r.id === key);
    if (!row) continue;
    next[key] = own[key] ?? suggestAmount(row, remain(row), own, other);
  }
  return next;
}
