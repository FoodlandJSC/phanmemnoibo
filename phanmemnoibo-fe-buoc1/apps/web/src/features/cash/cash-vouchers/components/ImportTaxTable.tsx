import { IMPORT_TAX_KEYS, IMPORT_TAX_LABEL, type ImportTaxDoc, type ImportTaxKey } from '@foodland/shared';
import { fmtDate, fmtNumber } from '@/shared/lib/format';
import { InputNumber, Table } from '@/shared/ui';

/** Chứng từ kèm số nộp lần này của từng loại thuế. */
export interface ImportTaxRow extends ImportTaxDoc {
  pay: Record<ImportTaxKey, number>;
}

const num = (value: number) => <span style={{ float: 'right' }}>{fmtNumber(value)}</span>;
const gray = () => ({ className: 'cell-readonly' });

/** Lưới "1. Chứng từ mua hàng" của Nộp thuế (Thuế hàng nhập khẩu): mỗi loại thuế một nhóm cột, ẩn theo ô tích ở trên. */
export function ImportTaxTable({
  rows,
  enabled,
  loading,
  onChange,
}: {
  rows: ImportTaxRow[];
  enabled: Record<ImportTaxKey, boolean>;
  loading: boolean;
  onChange: (rows: ImportTaxRow[]) => void;
}) {
  const setPay = (id: string, key: ImportTaxKey, amount: number) =>
    onChange(rows.map((r) => (r.id === id ? { ...r, pay: { ...r.pay, [key]: amount } } : r)));

  const columns = (() => {
    const account = (title: string, pick: (r: ImportTaxRow) => string, width = 120) => ({
      title,
      width,
      onCell: gray,
      render: (_: unknown, r: ImportTaxRow) => pick(r),
    });
    const group = (key: ImportTaxKey, extra: ReturnType<typeof account>[]) => ({
      title: IMPORT_TAX_LABEL[key],
      children: [
        { title: 'Số phải nộp', width: 120, align: 'right' as const, onCell: gray, render: (_: unknown, r: ImportTaxRow) => num(r.parts[key].payable) },
        {
          title: 'Số nộp lần này',
          width: 130,
          onCell: () => ({ className: 'cell-editable' }),
          render: (_: unknown, r: ImportTaxRow) => (
            <InputNumber
              size="small"
              min={0}
              max={r.parts[key].payable}
              value={r.pay[key]}
              aria-label={`${IMPORT_TAX_LABEL[key]} nộp lần này ${r.voucherNo}`}
              style={{ width: '100%' }}
              onChange={(value) => setPay(r.id, key, Math.min(Number(value) || 0, r.parts[key].payable))}
            />
          ),
        },
        ...extra,
      ],
    });
    const tkOf = (key: ImportTaxKey) => account(
      { import: 'TK thuế NK', special: 'TK thuế TTĐB', environment: 'TK thuế BVMT', vat: 'TK thuế GTGT' }[key],
      (r) => r.parts[key].account,
      key === 'vat' ? 130 : 110,
    );
    const vatExtra = [account('TKĐƯ thuế GTGT', (r) => r.vatCreditAccount, 130), account('TK thuế GTGT khấu trừ', (r) => r.vatDeductAccount, 170), tkOf('vat')];
    return [
      { title: 'Ngày hạch toán', width: 120, onCell: gray, render: (_: unknown, r: ImportTaxRow) => fmtDate(r.postingDate) },
      { title: 'Ngày chứng từ', width: 120, onCell: gray, render: (_: unknown, r: ImportTaxRow) => fmtDate(r.voucherDate) },
      { title: 'Số chứng từ', width: 120, onCell: gray, render: (_: unknown, r: ImportTaxRow) => r.voucherNo },
      { title: 'Số hóa đơn', width: 120, onCell: gray, render: (_: unknown, r: ImportTaxRow) => r.invoiceNo },
      ...IMPORT_TAX_KEYS.filter((key) => enabled[key]).map((key) => group(key, key === 'vat' ? vatExtra : [tkOf(key)])),
    ];
  })();

  const tickedKeys = rows.filter((r) => IMPORT_TAX_KEYS.some((key) => enabled[key] && r.pay[key] > 0)).map((r) => r.id);

  return (
    <Table<ImportTaxRow>
      size="small"
      bordered
      pagination={false}
      rowKey="id"
      loading={loading}
      dataSource={rows}
      columns={columns}
      scroll={{ x: 'max-content', y: 300 }}
      locale={{ emptyText: 'Chưa có chứng từ mua hàng nhập khẩu nào còn thuế phải nộp.' }}
      rowSelection={{
        selectedRowKeys: tickedKeys,
        onChange: (keys) => {
          const chosen = new Set(keys);
          onChange(
            rows.map((r) => ({
              ...r,
              pay: Object.fromEntries(
                IMPORT_TAX_KEYS.map((key) => [key, chosen.has(r.id) && enabled[key] ? (r.pay[key] > 0 ? r.pay[key] : r.parts[key].payable) : 0]),
              ) as Record<ImportTaxKey, number>,
            })),
          );
        },
      }}
    />
  );
}
