import { useEffect, useMemo, useState } from 'react';
import type { Dayjs } from 'dayjs';
import { BANK_PAY_LABEL, CASH_METHOD_LABEL, type BankPayMethod, type CashMethod, type ID, type SettleDoc } from '@foodland/shared';
import { customerLookupColumns, useCustomers } from '@/features/catalog/customers';
import { EmployeeSelect } from '@/features/catalog/employees';
import { supplierLookupColumns, useSuppliers } from '@/features/catalog/suppliers';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { Button, DatePicker, Form, InputNumber, LookupSelect, Modal, Table, useAppApi } from '@/shared/ui';
import { SettleHead } from './SettleHead';
import { useSettle, useSettleDocs } from '../hooks/useCash';
import { withAccess } from '@/shared/ui';

interface Row extends SettleDoc {
  collect: number;
  rate: number;
}

interface SettleModalProps {
  /** collect: Thu tiền khách hàng; pay: Trả tiền nhà cung cấp. */
  kind: 'collect' | 'pay';
  /** Đối tượng điền sẵn (từ trang Công nợ). */
  initialPartnerId?: string;
  /** Tiền mặt hay tiền gửi ban đầu (đổi được ở hộp). */
  initialMethod?: CashMethod;
  onClose: () => void;
}

const getId = (o: { id: ID }) => o.id;
const getCode = (o: { code: string }) => o.code;
const discountOf = (row: Row) => Math.round((row.collect * row.rate) / 100);
const num = (value: number) => <span style={{ float: 'right' }}>{fmtNumber(value)}</span>;

/**
 * "Thu tiền khách hàng" và "Trả tiền nhà cung cấp": chọn đối tượng, lấy hóa đơn còn nợ, nhập số thu (trả) rồi
 * lập một phiếu thu (chi) tiền mặt, công nợ giảm theo. Gõ "Số tiền" thì chia lần lượt cho hóa đơn cũ trước;
 * số dư không gắn hóa đơn nào là thu (trả) trước. Tiền mặt hay tiền gửi chỉ khác TK tiền, mọi thứ khác giữ nguyên
 * `[XÁC NHẬN]` 07/12/2026. Hộp "Trả tiền nhà cung cấp" chưa có ảnh: dựng theo hộp thu tiền.
 */
function SettleModalView({ kind, initialPartnerId, initialMethod = 'cash', onClose }: SettleModalProps) {
  const { message } = useAppApi();
  const collect = kind === 'collect';
  const customers = useCustomers();
  const suppliers = useSuppliers();
  const settle = useSettle();
  const partners = (collect ? customers.data : suppliers.data) ?? [];

  const [method, setMethod] = useState<CashMethod>(initialMethod);
  // Trả tiền nhà cung cấp bằng tiền gửi: ủy nhiệm chi, séc chuyển khoản hoặc séc tiền mặt (mặc định ủy nhiệm chi).
  const [bankPayMethod, setBankPayMethod] = useState<BankPayMethod | null>(initialMethod === 'bank' && kind === 'pay' ? 'transfer' : null);
  const [partnerId, setPartnerId] = useState<string | null>(initialPartnerId ?? null);
  const [date, setDate] = useState<Dayjs>(() => dayjs());
  const [employeeId, setEmployeeId] = useState<string | null>(null);
  const [fetched, setFetched] = useState<{ partnerId: string; date: string; employeeId: string | null } | null>(
    initialPartnerId ? { partnerId: initialPartnerId, date: dayjs().format(ISO_DATE), employeeId: null } : null,
  );
  const [rows, setRows] = useState<Row[]>([]);
  /** Phần số tiền chưa gắn hóa đơn nào. */
  const [extra, setExtra] = useState(0);

  const docs = useSettleDocs(collect ? 'receipt' : 'payment', fetched?.partnerId ?? null, fetched?.date ?? '', fetched !== null);
  useEffect(() => {
    if (!docs.data) return;
    setRows(docs.data.filter((d) => !fetched?.employeeId || d.employeeId === fetched.employeeId).map((d) => ({ ...d, collect: 0, rate: 0 })));
    setExtra(0);
  }, [docs.data, fetched?.employeeId]);

  const sumCollect = rows.reduce((sum, r) => sum + r.collect, 0);
  const total = sumCollect + extra;
  const outstandingTotal = rows.reduce((sum, r) => sum + r.outstanding, 0);

  const update = (id: string, patch: Partial<Row>) => setRows((current) => current.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  /** Gõ "Số tiền": chia lần lượt cho hóa đơn cũ trước. */
  const allocate = (amount: number) => {
    let left = Math.max(amount, 0);
    const order = [...rows].sort((a, b) => a.voucherDate.localeCompare(b.voucherDate) || a.voucherNo.localeCompare(b.voucherNo));
    const share = new Map<string, number>();
    for (const row of order) {
      const part = Math.min(row.outstanding, left);
      share.set(row.id, part);
      left -= part;
    }
    setRows((current) => current.map((r) => ({ ...r, collect: share.get(r.id) ?? 0 })));
    setExtra(left);
  };

  const fetchData = () => {
    if (!partnerId) {
      message.error(collect ? 'Chọn khách hàng.' : 'Chọn nhà cung cấp.');
      return;
    }
    setFetched({ partnerId, date: date.format(ISO_DATE), employeeId });
  };

  const confirm = async () => {
    const partner = partners.find((p) => p.id === partnerId);
    if (!partner) {
      message.error(collect ? 'Chọn khách hàng.' : 'Chọn nhà cung cấp.');
      return;
    }
    if (!(total > 0)) {
      message.error(collect ? 'Nhập số tiền thu.' : 'Nhập số tiền trả.');
      return;
    }
    const over = rows.find((r) => r.collect + discountOf(r) > r.outstanding);
    if (over) {
      message.error(`Hóa đơn ${over.voucherNo}: số ${collect ? 'thu' : 'trả'} cộng chiết khấu vượt số còn nợ.`);
      return;
    }
    try {
      const voucher = await settle.mutateAsync({
        kind: collect ? 'receipt' : 'payment',
        method,
        bankPayMethod: method === 'bank' && !collect ? (bankPayMethod ?? 'transfer') : null,
        partner: { id: partner.id, code: partner.code, name: partner.name, address: partner.address },
        date: date.format(ISO_DATE),
        total,
        employeeId,
        items: rows
          .filter((r) => r.collect > 0)
          .map(({ collect: amount, rate: _rate, ...doc }) => ({ doc, amount, discount: discountOf({ ...doc, collect: amount, rate: _rate }) })),
      });
      message.success(`Đã lập ${collect ? 'phiếu thu' : 'phiếu chi'} ${voucher.voucherNo} (${(method === 'bank' && !collect ? BANK_PAY_LABEL[bankPayMethod ?? 'transfer'] : CASH_METHOD_LABEL[method]).toLowerCase()}).`);
      onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lập được phiếu.');
    }
  };

  const columns = useMemo(
    () => [
      { title: 'Ngày chứng từ', width: 110, render: (_: unknown, r: Row) => fmtDate(r.voucherDate) },
      { title: 'Số chứng từ', width: 110, render: (_: unknown, r: Row) => r.voucherNo },
      ...(collect ? [] : [{ title: 'Ngày hóa đơn', width: 110, render: (_: unknown, r: Row) => fmtDate(r.invoiceDate) }]),
      { title: 'Số hóa đơn', width: 100, render: (_: unknown, r: Row) => r.invoiceNo },
      { title: 'Diễn giải', ellipsis: true, render: (_: unknown, r: Row) => r.description },
      { title: 'Hạn thanh toán', width: 120, render: (_: unknown, r: Row) => fmtDate(r.dueDate) },
      { title: collect ? 'Số phải thu' : 'Tổng nợ', width: 110, align: 'right' as const, render: (_: unknown, r: Row) => num(r.amount) },
      { title: collect ? 'Số chưa thu' : 'Số còn nợ', width: 110, align: 'right' as const, render: (_: unknown, r: Row) => num(r.outstanding) },
      {
        title: collect ? 'Số thu' : 'Số trả',
        width: 130,
        onCell: () => ({ className: 'cell-editable' }),
        render: (_: unknown, r: Row) => (
          <InputNumber
            size="small"
            min={0}
            max={r.outstanding}
            value={r.collect}
            aria-label={`Số ${collect ? 'thu' : 'trả'} ${r.voucherNo}`}
            style={{ width: '100%' }}
            onChange={(value) => update(r.id, { collect: Math.min(Number(value) || 0, r.outstanding) })}
          />
        ),
      },
      { title: collect ? 'TK phải thu' : 'TK phải trả', width: 90, render: () => (collect ? '131' : '331') },
      { title: 'Điều khoản TT', width: 120, render: (_: unknown, r: Row) => r.paymentTerm },
      {
        title: 'Tỷ lệ CK (%)',
        width: 100,
        onCell: () => ({ className: 'cell-editable' }),
        render: (_: unknown, r: Row) => (
          <InputNumber size="small" min={0} max={100} value={r.rate} style={{ width: '100%' }} onChange={(value) => update(r.id, { rate: Number(value) || 0 })} />
        ),
      },
      { title: 'Tiền chiết khấu', width: 120, align: 'right' as const, render: (_: unknown, r: Row) => num(discountOf(r)) },
      { title: 'TK chiết khấu', width: 100, render: () => (collect ? '635' : '515') },
    ],
    [collect],
  );

  return (
    <Modal
      open
      title={collect ? 'Thu tiền khách hàng' : 'Trả tiền nhà cung cấp'}
      width="min(1280px, 97vw)"
      maskClosable={false}
      onCancel={onClose}
      footer={[
        <Button key="ok" type="primary" loading={settle.isPending} onClick={() => void confirm()}>
          {collect ? 'Thu tiền' : 'Trả tiền'}
        </Button>,
        <Button key="cancel" onClick={onClose}>
          Hủy bỏ
        </Button>,
      ]}
    >
      <SettleHead
        pay={!collect}
        method={method}
        bankPayMethod={bankPayMethod}
        onChange={(nextMethod, nextBank) => {
          setMethod(nextMethod);
          setBankPayMethod(nextBank);
        }}
      />
      <Form layout="horizontal" labelCol={{ flex: '112px' }} wrapperCol={{ flex: 1 }} className="po-form settle-form" component="div">
        <div className="po-header">
          <fieldset className="po-box">
            <legend>Thông tin chung</legend>
            <div className="settle-fields">
              <Form.Item label={collect ? 'Khách hàng' : 'Nhà cung cấp'}>
                <LookupSelect
                  id="settle-partner"
                  rows={partners}
                  columns={collect ? customerLookupColumns : supplierLookupColumns}
                  getValue={getId}
                  getLabel={getCode}
                  value={partnerId}
                  onChange={(id) => {
                    setPartnerId(id);
                    setFetched(null);
                    setRows([]);
                    setExtra(0);
                  }}
                />
              </Form.Item>
              <Form.Item label={collect ? 'Ngày thu tiền' : 'Ngày trả tiền'}>
                <DatePicker allowClear={false} format="DD/MM/YYYY" style={{ width: '100%' }} value={date} onChange={(d) => d && setDate(d)} />
              </Form.Item>
              <Form.Item label={collect ? 'NV bán hàng' : 'NV mua hàng'}>
                <EmployeeSelect value={employeeId} onChange={setEmployeeId} />
              </Form.Item>
              <div className="settle-fetch">
                <Button type="primary" loading={docs.isFetching} onClick={fetchData}>
                  Lấy dữ liệu
                </Button>
              </div>
            </div>
          </fieldset>
          <fieldset className="po-box">
            <legend>{collect ? 'Số tiền thu' : 'Số tiền trả'}</legend>
            <Form.Item label="Số tiền">
              <InputNumber
                id="settle-total"
                min={0}
                value={total}
                style={{ width: '100%' }}
                formatter={(v) => fmtNumber(Number(v))}
                parser={(v) => Number(String(v).replace(/\./g, '').replace(/,/g, '')) || 0}
                onChange={(value) => allocate(Number(value) || 0)}
              />
            </Form.Item>
          </fieldset>
        </div>
      </Form>
      <Table<Row>
        size="small"
        pagination={false}
        rowKey="id"
        loading={docs.isFetching}
        dataSource={rows}
        columns={columns}
        scroll={{ x: 1400, y: 300 }}
        locale={{ emptyText: fetched ? 'Không còn hóa đơn nào chưa thanh toán.' : 'Chọn đối tượng rồi bấm "Lấy dữ liệu".' }}
        rowSelection={{
          selectedRowKeys: rows.filter((r) => r.collect > 0).map((r) => r.id),
          onChange: (keys) => {
            const chosen = new Set(keys);
            setRows((current) =>
              current.map((r) => ({ ...r, collect: chosen.has(r.id) ? (r.collect > 0 ? r.collect : r.outstanding) : 0 })),
            );
          },
        }}
      />
      <div className="settle-totals">
        <span>Số dòng = {rows.length}</span>
        <span>{collect ? 'Số phải thu' : 'Tổng nợ'}: <b>{fmtNumber(rows.reduce((s, r) => s + r.amount, 0))}</b></span>
        <span>{collect ? 'Số chưa thu' : 'Số còn nợ'}: <b>{fmtNumber(outstandingTotal)}</b></span>
        <span>{collect ? 'Số thu' : 'Số trả'}: <b>{fmtNumber(sumCollect)}</b></span>
        <span>Tiền chiết khấu: <b>{fmtNumber(rows.reduce((s, r) => s + discountOf(r), 0))}</b></span>
        {extra > 0 && <span className="picker-short">Chưa gắn hóa đơn (thu trước): <b>{fmtNumber(extra)}</b></span>}
      </div>
    </Modal>
  );
}

export const SettleModal = withAccess(['cash', 'bank'], SettleModalView);
