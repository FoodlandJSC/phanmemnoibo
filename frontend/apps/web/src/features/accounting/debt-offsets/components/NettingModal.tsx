import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Dayjs } from 'dayjs';
import type { DebtDoc } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { Button, DatePicker, Modal, Select, useAppApi, withAccess } from '@/shared/ui';
import { useNetting, useNettingDocs, useNettingPartners } from '../hooks/useOffsets';
import { AmountTable, selectAmounts, type Amounts } from './AmountTable';

const total = (d: DebtDoc) => d.amount;
const remain = (d: DebtDoc) => d.outstanding;

/**
 * Bù trừ công nợ: cấn nợ phải thu 131 với nợ phải trả 331 của cùng một đối tượng. Lập chứng từ bù trừ, ghi sổ
 * Nợ 331 / Có 131 `[XÁC NHẬN]` 14/12/2026. Chỉ bù trừ hóa đơn còn nợ, hai phía phải bằng nhau.
 */
function NettingModalView({ onClose }: { onClose: () => void }) {
  const { message } = useAppApi();
  const netting = useNetting();
  const [partnerId, setPartnerId] = useState<string | null>(null);
  const [date, setDate] = useState<Dayjs>(() => dayjs());
  const [fetched, setFetched] = useState<{ partnerId: string; date: string } | null>(null);
  const [rec, setRec] = useState<Amounts>({});
  const [pay, setPay] = useState<Amounts>({});

  const partners = useNettingPartners(dayjs().format(ISO_DATE));
  const docs = useNettingDocs(fetched?.partnerId ?? null, fetched?.date ?? '');
  useEffect(() => {
    setRec({});
    setPay({});
  }, [docs.data]);
  const options = useMemo(
    () => (partners.data ?? []).map((p) => ({ value: p.id, label: `${p.code} - ${p.name}` })),
    [partners.data],
  );
  const onRec = useCallback((id: string, v: number) => setRec((c) => ({ ...c, [id]: v })), []);
  const onPay = useCallback((id: string, v: number) => setPay((c) => ({ ...c, [id]: v })), []);

  const receivables = docs.data?.receivables ?? [];
  const payables = docs.data?.payables ?? [];

  const confirm = async () => {
    const partner = partners.data?.find((p) => p.id === fetched?.partnerId);
    if (!fetched || !partner) {
      message.error('Chọn đối tượng rồi bấm "Lấy dữ liệu".');
      return;
    }
    const list = (amounts: Amounts) =>
      Object.entries(amounts).map(([docId, amount]) => ({ docId, amount }));
    try {
      const voucher = await netting.mutateAsync({
        partnerId: partner.id,
        code: partner.code,
        name: partner.name,
        date: fetched.date,
        receivables: list(rec),
        payables: list(pay),
      });
      message.success(`Đã lập chứng từ bù trừ công nợ ${voucher.voucherNo}.`);
      void docs.refetch();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không bù trừ được.');
    }
  };

  return (
    <Modal
      open
      title="Bù trừ công nợ"
      width="min(1180px, 97vw)"
      maskClosable={false}
      onCancel={onClose}
      footer={[
        <Button
          key="help"
          onClick={() =>
            message.info(
              'Chọn hóa đơn phải thu và hóa đơn phải trả của cùng đối tượng, nhập số bù trừ sao cho hai phía bằng nhau.',
            )
          }
        >
          Giúp
        </Button>,
        <Button key="ok" type="primary" loading={netting.isPending} onClick={() => void confirm()}>
          Bù trừ
        </Button>,
        <Button key="cancel" onClick={onClose}>
          Hủy bỏ
        </Button>,
      ]}
    >
      <div className="offset-head">
        <label>Đối tượng</label>
        <Select
          showSearch
          optionFilterProp="label"
          placeholder="Chọn đối tượng"
          options={options}
          value={partnerId}
          loading={partners.isFetching}
          onChange={(id) => {
            setPartnerId(id);
            setFetched(null);
          }}
          style={{ width: 260 }}
        />
        <label>TK phải thu</label>
        <Select value="131" options={[{ value: '131', label: '131' }]} style={{ width: 90 }} />
        <label>TK phải trả</label>
        <Select value="331" options={[{ value: '331', label: '331' }]} style={{ width: 90 }} />
        <label>Ngày bù trừ</label>
        <DatePicker
          allowClear={false}
          format="DD/MM/YYYY"
          value={date}
          onChange={(d) => d && setDate(d)}
          style={{ width: 140 }}
        />
        <label>Loại tiền</label>
        <Select value="VND" options={[{ value: 'VND', label: 'VND' }]} style={{ width: 100 }} />
        <Button
          type="primary"
          loading={docs.isFetching}
          onClick={() => {
            if (!partnerId) message.error('Chọn đối tượng.');
            else setFetched({ partnerId, date: date.format(ISO_DATE) });
          }}
        >
          Lấy dữ liệu
        </Button>
      </div>
      <fieldset className="offset-box">
        <legend>Chứng từ phải thu</legend>
        <AmountTable
          rows={receivables}
          amounts={rec}
          onSelect={(keys) => setRec((c) => selectAmounts(keys, receivables, c, pay, remain))}
          onAmount={onRec}
          total={total}
          remain={remain}
          remainTitle="Số chưa thu"
          amountTitle="Số tiền bù trừ"
          labelKind="receivable"
          invoice
          loading={docs.isFetching}
          emptyText={
            fetched ? 'Không có chứng từ phải thu còn nợ.' : 'Chọn đối tượng rồi bấm "Lấy dữ liệu".'
          }
        />
      </fieldset>
      <fieldset className="offset-box">
        <legend>Chứng từ phải trả</legend>
        <AmountTable
          rows={payables}
          amounts={pay}
          onSelect={(keys) => setPay((c) => selectAmounts(keys, payables, c, rec, remain))}
          onAmount={onPay}
          total={total}
          remain={remain}
          remainTitle="Số còn nợ"
          amountTitle="Số tiền bù trừ"
          labelKind="payable"
          invoice
          loading={docs.isFetching}
          emptyText={
            fetched ? 'Không có chứng từ phải trả còn nợ.' : 'Chọn đối tượng rồi bấm "Lấy dữ liệu".'
          }
        />
      </fieldset>
    </Modal>
  );
}

export const NettingModal = withAccess(['receivables', 'payables'], NettingModalView);
