import { useEffect, useState } from 'react';
import type { Dayjs } from 'dayjs';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { Button, DatePicker, Input, InputNumber, Modal, useAppApi, withAccess } from '@/shared/ui';
import { useCreateDrive, useReceivableTotal } from '../hooks/useOffsets';

const money = {
  formatter: (v: string | number | undefined) => String(v ?? 0).replace(/\B(?=(\d{3})+(?!\d))/g, '.'),
  parser: (v: string | undefined) => Number((v ?? '').replace(/\./g, '')) || 0,
};

/**
 * Thêm đợt thu nợ: nhập thông tin rồi Cất, không có danh sách `[XÁC NHẬN]` 14/12/2026. "Tổng công nợ" điền sẵn
 * bằng tổng phải thu hiện tại; mục tiêu nhập theo % hoặc theo số tiền, hai ô tự khớp nhau.
 */
function CollectionDriveModalView({ onClose }: { onClose: () => void }) {
  const { message } = useAppApi();
  const [name, setName] = useState('');
  const [from, setFrom] = useState<Dayjs>(() => dayjs());
  const [to, setTo] = useState<Dayjs>(() => dayjs());
  const [total, setTotal] = useState(0);
  const [percent, setPercent] = useState(0);
  const [amount, setAmount] = useState(0);
  const [note, setNote] = useState('');

  const receivable = useReceivableTotal(dayjs().format(ISO_DATE));
  useEffect(() => {
    if (receivable.data !== undefined) setTotal(receivable.data);
  }, [receivable.data]);

  const save = useCreateDrive();

  const onTotal = (value: number) => {
    setTotal(value);
    setAmount(Math.round((value * percent) / 100));
  };
  const onPercent = (value: number) => {
    setPercent(value);
    setAmount(Math.round((total * value) / 100));
  };
  const onAmount = (value: number) => {
    setAmount(value);
    setPercent(total > 0 ? Math.round((value / total) * 10000) / 100 : 0);
  };

  const submit = async () => {
    try {
      const drive = await save.mutateAsync({
        name,
        fromDate: from.format(ISO_DATE),
        toDate: to.format(ISO_DATE),
        totalDebt: total,
        targetPercent: percent,
        targetAmount: amount,
        note,
      });
      message.success(`Đã cất đợt thu nợ "${drive.name}".`);
      onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không cất được.');
    }
  };

  return (
    <Modal
      open
      title="Thêm Đợt thu nợ"
      width={560}
      maskClosable={false}
      onCancel={onClose}
      footer={[
        <Button key="ok" type="primary" loading={save.isPending} onClick={() => void submit()}>
          Cất
        </Button>,
        <Button key="cancel" onClick={onClose}>
          Hủy bỏ
        </Button>,
      ]}
    >
      <fieldset className="offset-box">
        <legend>Thông tin chung</legend>
        <div className="drive-form">
          <label htmlFor="drive-name">Tên đợt thu nợ</label>
          <Input id="drive-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
          <label>Từ ngày</label>
          <div className="drive-row">
            <DatePicker allowClear={false} format="DD/MM/YYYY" value={from} onChange={(d) => d && setFrom(d)} />
            <label>Đến ngày</label>
            <DatePicker allowClear={false} format="DD/MM/YYYY" value={to} onChange={(d) => d && setTo(d)} />
          </div>
          <label>Tổng công nợ</label>
          <InputNumber min={0} {...money} value={total} onChange={(v) => onTotal(v ?? 0)} style={{ width: '100%' }} />
          <label>Mục tiêu thu được</label>
          <div className="drive-row">
            <InputNumber min={0} max={100} step={1} value={percent} onChange={(v) => onPercent(v ?? 0)} suffix="%" style={{ width: 130 }} />
            <InputNumber min={0} {...money} value={amount} onChange={(v) => onAmount(v ?? 0)} style={{ flex: 1 }} />
          </div>
          <label htmlFor="drive-note">Diễn giải</label>
          <Input.TextArea id="drive-note" rows={4} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </fieldset>
    </Modal>
  );
}

export const CollectionDriveModal = withAccess(['receivables'], CollectionDriveModalView);
