import { useEffect, useMemo, useState } from 'react';
import type { Dayjs } from 'dayjs';
import { type CashMethod, type SettleDoc } from '@foodland/shared';
import { EmployeeSelect } from '@/features/catalog/employees';
import { DocViewer, type ViewedDoc } from '@/features/vouchers/doc-viewer';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange, PERIOD_OPTIONS, type PeriodKey } from '@/shared/lib/period';
import { Button, DatePicker, Form, InputNumber, Modal, Select, Table, useAppApi } from '@/shared/ui';
import { SettleHead } from './SettleHead';
import { useSettleBatch, useSettleDocsAll } from '../hooks/useCash';
import { withAccess } from '@/shared/ui';

interface Row extends SettleDoc {
  collect: number;
  rate: number;
}

interface Range {
  from: string;
  to: string;
  employeeId: string | null;
}

const discountOf = (row: Row) => Math.round((row.collect * row.rate) / 100);
const num = (value: number) => <span style={{ float: 'right' }}>{fmtNumber(value)}</span>;
const rangeOf = (period: PeriodKey): [Dayjs, Dayjs] => getPeriodRange(period);

/**
 * "Thu tiền khách hàng hàng loạt" theo ảnh MISA 07/12/2026: lấy hóa đơn còn nợ của mọi khách hàng trong khoảng
 * ngày chứng từ, tích hoặc nhập số thu cho từng hóa đơn rồi bấm "Thu tiền". `[GIẢ ĐỊNH]` mỗi khách hàng một phiếu thu;
 * Mỗi dòng sửa "Số thu" được, không bắt thu hết `[XÁC NHẬN]` 07/12/2026. "Số tiền" gõ được: chỉ chia cho hóa đơn đang tích của một khách hàng.
 */
function BatchSettleModalView({ initialMethod = 'cash', onClose }: { initialMethod?: CashMethod; onClose: () => void }) {
  const { message } = useAppApi();
  const settle = useSettleBatch();
  const [method, setMethod] = useState<CashMethod>(initialMethod);
  const [period, setPeriod] = useState<PeriodKey>('today');
  const [from, setFrom] = useState<Dayjs>(() => rangeOf('today')[0]);
  const [to, setTo] = useState<Dayjs>(() => rangeOf('today')[1]);
  const [date, setDate] = useState<Dayjs>(() => dayjs());
  const [employeeId, setEmployeeId] = useState<string | null>(null);
  const [applied, setApplied] = useState<Range>(() => ({ from: dayjs().format(ISO_DATE), to: dayjs().format(ISO_DATE), employeeId: null }));
  const [rows, setRows] = useState<Row[]>([]);
  /** Hóa đơn được tích; tích rồi vẫn có thể để số thu bằng 0 trong lúc gõ. */
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [doc, setDoc] = useState<ViewedDoc | null>(null);

  const docs = useSettleDocsAll('receipt', applied, date.format(ISO_DATE));
  useEffect(() => {
    if (!docs.data) return;
    setRows(docs.data.filter((d) => !applied.employeeId || d.employeeId === applied.employeeId).map((d) => ({ ...d, collect: 0, rate: 0 })));
    setSelected(new Set());
  }, [docs.data, applied.employeeId]);

  const update = (id: string, patch: Partial<Row>) => setRows((current) => current.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const total = rows.reduce((sum, r) => sum + r.collect, 0);

  /**
   * Gõ "Số tiền": chỉ chia cho các hóa đơn đang tích, cũ nhất trước, mỗi hóa đơn không quá số chưa thu.
   * Chỉ làm khi các hóa đơn tích thuộc một khách hàng: tiền khách nào trừ vào hóa đơn của khách đó, không chảy sang khách khác.
   * `[GIẢ ĐỊNH]` chờ người dùng xác nhận.
   */
  const typeTotal = (amount: number) => {
    const ticked = rows.filter((r) => selected.has(r.id));
    if (ticked.length === 0) {
      message.info({ content: 'Tích hóa đơn cần thu trước, rồi gõ số tiền.', key: 'type-total' });
      return;
    }
    if (new Set(ticked.map((r) => r.partnerId)).size > 1) {
      message.info({ content: 'Đang tích hóa đơn của nhiều khách hàng: nhập "Số thu" từng dòng.', key: 'type-total' });
      return;
    }
    let left = Math.max(amount, 0);
    const share = new Map<string, number>();
    for (const row of [...ticked].sort((x, y) => x.voucherDate.localeCompare(y.voucherDate) || x.voucherNo.localeCompare(y.voucherNo))) {
      const part = Math.min(row.outstanding, left);
      share.set(row.id, part);
      left -= part;
    }
    setRows((current) => current.map((r) => (share.has(r.id) ? { ...r, collect: share.get(r.id) ?? 0 } : r)));
  };

  const fetchData = () => setApplied({ from: from.format(ISO_DATE), to: to.format(ISO_DATE), employeeId });

  const changePeriod = (next: PeriodKey) => {
    setPeriod(next);
    if (next === 'custom') return;
    const [f, t] = rangeOf(next);
    setFrom(f);
    setTo(t);
  };

  const confirm = async () => {
    if (!(total > 0)) {
      message.error('Chọn hóa đơn hoặc nhập số thu.');
      return;
    }
    const over = rows.find((r) => r.collect + discountOf(r) > r.outstanding);
    if (over) {
      message.error(`Hóa đơn ${over.voucherNo}: số thu cộng chiết khấu vượt số còn nợ.`);
      return;
    }
    try {
      const created = await settle.mutateAsync({
        method,
        date: date.format(ISO_DATE),
        employeeId,
        items: rows.filter((r) => r.collect > 0).map(({ collect: amount, rate, ...doc }) => ({ doc, amount, discount: discountOf({ ...doc, collect: amount, rate }) })),
      });
      message.success(`Đã lập ${created.length} phiếu thu: ${created.map((v) => v.voucherNo).join(', ')}.`);
      onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lập được phiếu.');
    }
  };

  const columns = useMemo(
    () => [
      { title: 'Ngày chứng từ', width: 110, render: (_: unknown, r: Row) => fmtDate(r.voucherDate) },
      {
        title: 'Số chứng từ',
        width: 110,
        render: (_: unknown, r: Row) =>
          r.docKind === 'opening' ? (
            <span title="Số dư đầu kỳ">{r.voucherNo}</span>
          ) : (
            <a onClick={() => setDoc({ kind: r.docKind, id: r.docId, mode: 'view' } as ViewedDoc)}>{r.voucherNo}</a>
          ),
      },
      { title: 'Số hóa đơn', width: 90, render: (_: unknown, r: Row) => r.invoiceNo },
      { title: 'Mã khách hàng', width: 110, render: (_: unknown, r: Row) => r.partnerCode },
      { title: 'Tên khách hàng', width: 190, ellipsis: true, render: (_: unknown, r: Row) => r.partnerName },
      { title: 'Diễn giải', width: 110, ellipsis: true, render: (_: unknown, r: Row) => r.description },
      { title: 'Hạn thanh toán', width: 110, render: (_: unknown, r: Row) => fmtDate(r.dueDate) },
      { title: 'Số phải thu', width: 110, align: 'right' as const, render: (_: unknown, r: Row) => num(r.amount) },
      { title: 'Số chưa thu', width: 110, align: 'right' as const, render: (_: unknown, r: Row) => num(r.outstanding) },
      {
        title: 'Số thu',
        width: 130,
        onCell: () => ({ className: 'cell-editable' }),
        render: (_: unknown, r: Row) => (
          <InputNumber
            size="small"
            min={0}
            max={r.outstanding}
            value={r.collect}
            aria-label={`Số thu ${r.voucherNo}`}
            style={{ width: '100%' }}
            onChange={(value) => {
              const collect = Math.min(Number(value) || 0, r.outstanding);
              update(r.id, { collect });
              if (collect > 0) setSelected((current) => new Set(current).add(r.id));
            }}
          />
        ),
      },
      { title: 'TK phải thu', width: 90, render: () => '131' },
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
      { title: 'TK chiết khấu', width: 100, render: () => '635' },
    ],
    [],
  );

  return (
    <Modal
      open
      title="Thu tiền khách hàng hàng loạt"
      width="min(1280px, 97vw)"
      maskClosable={false}
      onCancel={onClose}
      footer={[
        <Button key="ok" type="primary" loading={settle.isPending} onClick={() => void confirm()}>
          Thu tiền
        </Button>,
        <Button key="cancel" onClick={onClose}>
          Hủy bỏ
        </Button>,
      ]}
    >
      <SettleHead method={method} bankPayMethod={null} onChange={(next) => setMethod(next)} />
      <Form layout="horizontal" labelCol={{ flex: '112px' }} wrapperCol={{ flex: 1 }} className="po-form settle-form" component="div">
        <div className="po-header">
          <fieldset className="po-box">
            <legend>Điều kiện lấy dữ liệu</legend>
            <div className="settle-fields">
              <Form.Item label="Khoảng thời gian">
                <Select style={{ width: '100%' }} value={period} options={PERIOD_OPTIONS} onChange={changePeriod} />
              </Form.Item>
              <Form.Item label="Ngày thu tiền">
                <DatePicker allowClear={false} format="DD/MM/YYYY" style={{ width: '100%' }} value={date} onChange={(d) => d && setDate(d)} />
              </Form.Item>
              <Form.Item label="Từ">
                <DatePicker
                  allowClear={false}
                  format="DD/MM/YYYY"
                  style={{ width: '100%' }}
                  value={from}
                  onChange={(d) => {
                    if (!d) return;
                    setPeriod('custom');
                    setFrom(d.startOf('day'));
                  }}
                />
              </Form.Item>
              <Form.Item label="NV bán hàng">
                <EmployeeSelect value={employeeId} onChange={setEmployeeId} />
              </Form.Item>
              <Form.Item label="Đến">
                <DatePicker
                  allowClear={false}
                  format="DD/MM/YYYY"
                  style={{ width: '100%' }}
                  value={to}
                  onChange={(d) => {
                    if (!d) return;
                    setPeriod('custom');
                    setTo(d.endOf('day'));
                  }}
                />
              </Form.Item>
              <div className="settle-fetch">
                <Button type="primary" loading={docs.isFetching} onClick={fetchData}>
                  Lấy dữ liệu
                </Button>
              </div>
            </div>
          </fieldset>
          <fieldset className="po-box">
            <legend>Số tiền thu</legend>
            <Form.Item label="Số tiền">
              <InputNumber
                min={0}
                value={total}
                style={{ width: '100%' }}
                formatter={(v) => fmtNumber(Number(v))}
                parser={(v) => Number(String(v).replace(/[.,]/g, '')) || 0}
                onChange={(value) => typeTotal(Number(value) || 0)}
              />
            </Form.Item>
            <div className="picker-note">Tích hóa đơn của một khách hàng rồi gõ số tiền: chia cho các hóa đơn đã tích, cũ nhất trước. Hoặc sửa "Số thu" từng dòng.</div>
          </fieldset>
        </div>
      </Form>
      <div className="page-detail-tab">Chứng từ công nợ</div>
      <Table<Row>
        size="small"
        pagination={false}
        rowKey="id"
        loading={docs.isFetching}
        dataSource={rows}
        columns={columns}
        scroll={{ x: 1800, y: 300 }}
        locale={{ emptyText: 'Không có hóa đơn nào chưa thu trong khoảng thời gian này.' }}
        rowSelection={{
          selectedRowKeys: [...selected],
          onChange: (keys) => {
            const chosen = new Set(keys as string[]);
            setSelected(chosen);
            setRows((current) => current.map((r) => ({ ...r, collect: chosen.has(r.id) ? (r.collect > 0 ? r.collect : r.outstanding) : 0 })));
          },
        }}
      />
      <div className="settle-totals">
        <span>Số dòng = {rows.length}</span>
        <span>Số phải thu: <b>{fmtNumber(rows.reduce((s, r) => s + r.amount, 0))}</b></span>
        <span>Số chưa thu: <b>{fmtNumber(rows.reduce((s, r) => s + r.outstanding, 0))}</b></span>
        <span>Số thu: <b>{fmtNumber(total)}</b></span>
        <span>Tiền chiết khấu: <b>{fmtNumber(rows.reduce((s, r) => s + discountOf(r), 0))}</b></span>
      </div>
      <DocViewer doc={doc} onChange={setDoc} onClose={() => setDoc(null)} />
    </Modal>
  );
}

export const BatchSettleModal = withAccess(['cash', 'bank'], BatchSettleModalView);
