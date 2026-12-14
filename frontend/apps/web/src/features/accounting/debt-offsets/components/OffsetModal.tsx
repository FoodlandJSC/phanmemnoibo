import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Dayjs } from 'dayjs';
import type { DebtDoc, DebtKind } from '@foodland/shared';
import { customerLookupColumns, useCustomers } from '@/features/catalog/customers';
import { useEmployees } from '@/features/catalog/employees';
import { supplierLookupColumns, useSuppliers } from '@/features/catalog/suppliers';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import {
  Button,
  DatePicker,
  LookupSelect,
  Modal,
  Select,
  useAppApi,
  withAccess,
} from '@/shared/ui';
import { useCreateOffset, useOffsetCandidates } from '../hooks/useOffsets';
import { AmountTable, selectAmounts, type Amounts } from './AmountTable';

const getId = (o: { id: string }) => o.id;
const getCode = (o: { code: string }) => o.code;
const paymentTotal = (d: DebtDoc) => d.other + (d.offsetDone ?? 0);
const paymentRemain = (d: DebtDoc) => d.other;
const debtTotal = (d: DebtDoc) => d.amount;
const debtRemain = (d: DebtDoc) => d.outstanding;

/**
 * Đối trừ chứng từ (Bán hàng, Mua hàng): chọn đối tượng, lấy chứng từ thanh toán chưa đối trừ và chứng từ công nợ
 * còn nợ, tích và nhập số đối trừ cho từng chứng từ. Hai phía phải bằng nhau. Chỉ đổi nợ của từng hóa đơn, không
 * có bút toán `[XÁC NHẬN]` 14/12/2026.
 */
function OffsetModalView({ kind, onClose }: { kind: DebtKind; onClose: () => void }) {
  const { message } = useAppApi();
  const receivable = kind === 'receivable';
  const customers = useCustomers();
  const suppliers = useSuppliers();
  const employees = useEmployees();
  const create = useCreateOffset(kind);
  const partners = (receivable ? customers.data : suppliers.data) ?? [];

  const [partnerId, setPartnerId] = useState<string | null>(null);
  const [date, setDate] = useState<Dayjs>(() => dayjs());
  const [fetched, setFetched] = useState<{ partnerId: string; date: string } | null>(null);
  const [pay, setPay] = useState<Amounts>({});
  const [debt, setDebt] = useState<Amounts>({});

  const data = useOffsetCandidates(kind, fetched?.partnerId ?? null, fetched?.date ?? '');
  useEffect(() => {
    setPay({});
    setDebt({});
  }, [data.data]);
  const employeeMap = useMemo(
    () => new Map((employees.data ?? []).map((e) => [e.id, { code: e.code, name: e.name }])),
    [employees.data],
  );

  const onPay = useCallback((id: string, v: number) => setPay((c) => ({ ...c, [id]: v })), []);
  const onDebt = useCallback((id: string, v: number) => setDebt((c) => ({ ...c, [id]: v })), []);

  const fetchData = () => {
    if (!partnerId) {
      message.error(receivable ? 'Chọn khách hàng.' : 'Chọn nhà cung cấp.');
      return;
    }
    setFetched({ partnerId, date: date.format(ISO_DATE) });
  };

  const confirm = async () => {
    if (!fetched) {
      message.error('Chọn đối tượng rồi bấm "Lấy dữ liệu".');
      return;
    }
    const list = (amounts: Amounts) =>
      Object.entries(amounts).map(([docId, amount]) => ({ docId, amount }));
    try {
      await create.mutateAsync({
        partnerId: fetched.partnerId,
        date: fetched.date,
        payments: list(pay),
        debts: list(debt),
      });
      message.success('Đã đối trừ chứng từ.');
      void data.refetch();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không đối trừ được.');
    }
  };

  const paymentRows = data.data?.payments ?? [];
  const debtRows = data.data?.debts ?? [];
  return (
    <Modal
      open
      title="Đối trừ chứng từ"
      width="min(1180px, 97vw)"
      maskClosable={false}
      onCancel={onClose}
      footer={[
        <Button
          key="help"
          onClick={() =>
            message.info(
              'Chọn chứng từ thanh toán và chứng từ công nợ, nhập số đối trừ sao cho hai phía bằng nhau.',
            )
          }
        >
          Giúp
        </Button>,
        <Button key="ok" type="primary" loading={create.isPending} onClick={() => void confirm()}>
          Đối trừ
        </Button>,
        <Button key="close" onClick={onClose}>
          Đóng
        </Button>,
      ]}
    >
      <fieldset className="offset-box">
        <legend>Đối tượng</legend>
        <div className="offset-head">
          <label htmlFor="offset-partner">{receivable ? 'Khách hàng' : 'Nhà cung cấp'}</label>
          <span style={{ display: 'inline-block', width: 280 }}>
            <LookupSelect
              id="offset-partner"
              rows={partners}
              columns={receivable ? customerLookupColumns : supplierLookupColumns}
              getValue={getId}
              getLabel={getCode}
              value={partnerId}
              onChange={(id) => {
                setPartnerId(id);
                setFetched(null);
              }}
            />
          </span>
          <label>Loại tiền</label>
          <Select value="VND" options={[{ value: 'VND', label: 'VND' }]} style={{ width: 110 }} />
          <label>{receivable ? 'Tài khoản phải thu' : 'Tài khoản phải trả'}</label>
          <Select
            value={receivable ? '131' : '331'}
            options={[{ value: receivable ? '131' : '331', label: receivable ? '131' : '331' }]}
            style={{ width: 110 }}
          />
          <label>Ngày đối trừ</label>
          <DatePicker
            allowClear={false}
            format="DD/MM/YYYY"
            value={date}
            onChange={(d) => d && setDate(d)}
            style={{ width: 140 }}
          />
          <Button type="primary" loading={data.isFetching} onClick={fetchData}>
            Lấy dữ liệu
          </Button>
        </div>
      </fieldset>
      <fieldset className="offset-box">
        <legend>Chứng từ thanh toán</legend>
        <AmountTable
          rows={paymentRows}
          amounts={pay}
          onSelect={(keys) =>
            setPay((c) => selectAmounts(keys, paymentRows, c, debt, paymentRemain))
          }
          onAmount={onPay}
          total={paymentTotal}
          remain={paymentRemain}
          remainTitle="Số chưa đối trừ"
          amountTitle="Số tiền đối trừ"
          labelKind={kind}
          employees={employeeMap}
          loading={data.isFetching}
          emptyText={
            fetched
              ? 'Không có chứng từ thanh toán chưa đối trừ.'
              : 'Chọn đối tượng rồi bấm "Lấy dữ liệu".'
          }
        />
      </fieldset>
      <fieldset className="offset-box">
        <legend>Chứng từ công nợ</legend>
        <AmountTable
          rows={debtRows}
          amounts={debt}
          onSelect={(keys) => setDebt((c) => selectAmounts(keys, debtRows, c, pay, debtRemain))}
          onAmount={onDebt}
          total={debtTotal}
          remain={debtRemain}
          remainTitle="Số còn nợ"
          amountTitle="Số tiền đối trừ"
          labelKind={kind}
          invoice
          employees={employeeMap}
          loading={data.isFetching}
          emptyText={
            fetched ? 'Không có chứng từ công nợ còn nợ.' : 'Chọn đối tượng rồi bấm "Lấy dữ liệu".'
          }
        />
      </fieldset>
    </Modal>
  );
}

export const OffsetModal = withAccess(
  (props: { kind: DebtKind }) => [props.kind === 'receivable' ? 'receivables' : 'payables'],
  OffsetModalView,
);
