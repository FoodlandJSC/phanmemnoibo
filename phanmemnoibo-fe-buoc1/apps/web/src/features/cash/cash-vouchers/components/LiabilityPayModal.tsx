import { useEffect, useMemo, useState } from 'react';
import { WarningOutlined } from '@ant-design/icons';
import type { Dayjs } from 'dayjs';
import { CASH_METHOD_LABEL, IMPORT_TAX_KEYS, IMPORT_TAX_LABEL, IMPORT_TAX_SHORT, type CashLiability, type CashMethod, type ImportTaxKey, type LiabilityKind } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { Button, Checkbox, DatePicker, InputNumber, Modal, Radio, Select, Table, useAppApi } from '@/shared/ui';
import { useImportTaxDocs, useLiabilities, usePayLiabilities } from '../hooks/useCash';
import { ImportTaxTable, type ImportTaxRow } from './ImportTaxTable';
import { withAccess } from '@/shared/ui';

interface Row extends CashLiability {
  pay: number;
}

const num = (value: number) => <span style={{ float: 'right' }}>{fmtNumber(value)}</span>;

const TEXT: Record<LiabilityKind, { title: string; dateLabel: string; confirm: string; tab: string; bankLabel: string; done: string }> = {
  tax: { title: 'Nộp thuế', dateLabel: 'Ngày nộp thuế', confirm: 'Nộp thuế', tab: '1. Chi tiết khoản thuế', bankLabel: CASH_METHOD_LABEL.bank, done: 'nộp thuế' },
  insurance: { title: 'Nộp bảo hiểm', dateLabel: 'Ngày nộp bảo hiểm', confirm: 'Nộp bảo hiểm', tab: 'Thông tin chi tiết', bankLabel: 'Ủy nhiệm chi', done: 'nộp bảo hiểm' },
};

/**
 * "Nộp thuế" và "Nộp bảo hiểm" theo ảnh MISA 07/12/2026: chọn khoản phải nộp, nhập số nộp lần này, phương thức, rồi lập một
 * phiếu chi (FSD F5.4). Số phải nộp lấy từ sổ cái khi có dữ liệu; hiện lưới để trống `[XÁC NHẬN]`. Loại "Thuế hàng nhập khẩu"
 * làm theo ảnh nhưng chưa có chứng từ nên để trống; "Ủy nhiệm chi" của hộp bảo hiểm là tiền gửi.
 */
function LiabilityPayModalView({ kind, initialMethod = 'cash', onClose }: { kind: LiabilityKind; initialMethod?: CashMethod; onClose: () => void }) {
  const { message } = useAppApi();
  const text = TEXT[kind];
  const tax = kind === 'tax';
  const data = useLiabilities(kind);
  const pay = usePayLiabilities();
  const [method, setMethod] = useState<CashMethod>(initialMethod);
  const [date, setDate] = useState<Dayjs>(() => dayjs());
  const [rows, setRows] = useState<Row[]>([]);
  // Nộp thuế: "Thuế hàng nhập khẩu" (theo chứng từ mua) hoặc "Thuế khác".
  const [taxType, setTaxType] = useState<'import' | 'other'>('import');
  const importing = tax && taxType === 'import';
  const importDocs = useImportTaxDocs(tax);
  const [docs, setDocs] = useState<ImportTaxRow[]>([]);
  const [enabled, setEnabled] = useState<Record<ImportTaxKey, boolean>>({ import: true, special: true, environment: true, vat: true });
  const [skip133, setSkip133] = useState(false);

  useEffect(() => {
    if (data.data) setRows(data.data.map((l) => ({ ...l, pay: 0 })));
  }, [data.data]);

  useEffect(() => {
    if (!importDocs.data) return;
    setDocs(importDocs.data.map((d) => ({ ...d, pay: { import: 0, special: 0, environment: 0, vat: 0 } })));
  }, [importDocs.data]);

  // "Không lấy thuế GTGT hàng nhập khẩu có TKĐƯ thuế GTGT là 133": bỏ phần GTGT của các chứng từ đó.
  const shownDocs = useMemo(
    () => docs.map((d) => (skip133 && d.vatCreditAccount === '133' ? { ...d, parts: { ...d.parts, vat: { ...d.parts.vat, payable: 0 } }, pay: { ...d.pay, vat: 0 } } : d)),
    [docs, skip133],
  );
  const importItems = shownDocs.flatMap((d) =>
    IMPORT_TAX_KEYS.filter((key) => enabled[key] && d.pay[key] > 0).map((key) => ({
      liability: { id: `${d.id}-${key}`, name: `${IMPORT_TAX_LABEL[key].toLowerCase()} theo ${d.voucherNo}`, account: d.parts[key].account, amount: d.parts[key].payable },
      amount: d.pay[key],
    })),
  );

  const update = (id: string, patch: Partial<Row>) => setRows((current) => current.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const totalPay = importing ? importItems.reduce((sum, i) => sum + i.amount, 0) : rows.reduce((sum, r) => sum + r.pay, 0);

  const confirm = async () => {
    if (!(totalPay > 0)) {
      message.error((importing ? shownDocs.length : rows.length) === 0 ? 'Chưa có khoản phải nộp nào.' : 'Chọn khoản cần nộp và nhập số nộp lần này.');
      return;
    }
    try {
      const voucher = await pay.mutateAsync({
        kind,
        method,
        date: date.format(ISO_DATE),
        items: importing ? importItems : rows.filter((r) => r.pay > 0).map(({ pay: amount, ...liability }) => ({ liability, amount })),
      });
      message.success(`Đã lập phiếu chi ${voucher.voucherNo} (${text.done}).`);
      onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lập được phiếu chi.');
    }
  };

  const columns = useMemo(
    () => [
      { title: 'Khoản phải nộp', render: (_: unknown, r: Row) => r.name },
      { title: 'Số phải nộp', width: 180, align: 'right' as const, render: (_: unknown, r: Row) => num(r.amount) },
      {
        title: 'Số nộp lần này',
        width: 200,
        onCell: () => ({ className: 'cell-editable' }),
        render: (_: unknown, r: Row) => (
          <InputNumber
            size="small"
            min={0}
            max={r.amount}
            value={r.pay}
            aria-label={`Số nộp lần này ${r.name}`}
            style={{ width: '100%' }}
            onChange={(value) => update(r.id, { pay: Math.min(Number(value) || 0, r.amount) })}
          />
        ),
      },
    ],
    [],
  );

  return (
    <Modal
      open
      title={text.title}
      width={importing ? 'min(1280px, 97vw)' : 'min(900px, 97vw)'}
      maskClosable={false}
      onCancel={onClose}
      footer={[
        <Button key="ok" type="primary" loading={pay.isPending} onClick={() => void confirm()}>
          {text.confirm}
        </Button>,
        <Button key="cancel" onClick={onClose}>
          Hủy bỏ
        </Button>,
      ]}
    >
      <div className="settle-head">
        {tax && (
          <>
            <label>Loại thuế</label>
            <Select
              style={{ width: 220 }}
              value={taxType}
              onChange={setTaxType}
              options={[
                { value: 'import', label: 'Thuế hàng nhập khẩu' },
                { value: 'other', label: 'Thuế khác' },
              ]}
            />
          </>
        )}
        <label>{text.dateLabel}</label>
        <DatePicker allowClear={false} format="DD/MM/YYYY" value={date} onChange={(d) => d && setDate(d)} />
        <label>Phương thức thanh toán</label>
        <Radio.Group
          value={method}
          onChange={(event) => setMethod(event.target.value as CashMethod)}
          options={[
            { value: 'bank', label: text.bankLabel },
            { value: 'cash', label: CASH_METHOD_LABEL.cash },
          ]}
        />
      </div>
      {tax && (
        <div className="settle-notice">
          <WarningOutlined /> Chọn Thuế hàng nhập khẩu nếu đơn vị quản lý nộp thuế hàng nhập khẩu theo từng tờ khai hải quan.
        </div>
      )}
      {importing && (
        <fieldset className="po-box settle-taxes">
          <div className="settle-tax-checks">
            {IMPORT_TAX_KEYS.map((key) => (
              <Checkbox key={key} checked={enabled[key]} onChange={(event) => setEnabled((current) => ({ ...current, [key]: event.target.checked }))}>
                {IMPORT_TAX_SHORT[key]}
              </Checkbox>
            ))}
          </div>
          <Checkbox checked={skip133} onChange={(event) => setSkip133(event.target.checked)}>
            Không lấy thuế GTGT hàng nhập khẩu có TKĐƯ thuế GTGT là 133
          </Checkbox>
        </fieldset>
      )}
      <div className="page-detail-tab">{importing ? '1. Chứng từ mua hàng' : text.tab}</div>
      {importing ? (
        <ImportTaxTable rows={shownDocs} enabled={enabled} loading={importDocs.isFetching} onChange={setDocs} />
      ) : (
      <Table<Row>
        size="small"
        pagination={false}
        rowKey="id"
        loading={data.isFetching}
        dataSource={rows}
        columns={columns}
        scroll={{ y: 300 }}
        locale={{ emptyText: 'Chưa có khoản phải nộp.' }}
        rowSelection={{
          selectedRowKeys: rows.filter((r) => r.pay > 0).map((r) => r.id),
          onChange: (keys) => {
            const chosen = new Set(keys);
            setRows((current) => current.map((r) => ({ ...r, pay: chosen.has(r.id) ? (r.pay > 0 ? r.pay : r.amount) : 0 })));
          },
        }}
      />
      )}
      <div className="settle-totals">
        <span>Số dòng = {importing ? shownDocs.length : rows.length}</span>
        <span>Số phải nộp: <b>{fmtNumber(importing ? shownDocs.reduce((s, d) => s + IMPORT_TAX_KEYS.filter((k) => enabled[k]).reduce((t, k) => t + d.parts[k].payable, 0), 0) : rows.reduce((s, r) => s + r.amount, 0))}</b></span>
        <span>Số nộp lần này: <b>{fmtNumber(totalPay)}</b></span>
      </div>
    </Modal>
  );
}

export const LiabilityPayModal = withAccess(['cash', 'bank'], LiabilityPayModalView);
