import { useState } from 'react';
import type { Dayjs } from 'dayjs';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { Button, DatePicker, Form, Modal, Select } from '@/shared/ui';

/** Hộp "Kiểm kê quỹ" mở trước khi lập biên bản: chọn đến ngày và loại tiền (ảnh MISA). */
export function CashCountStartModal({ onOk, onCancel }: { onOk: (toDate: string) => void; onCancel: () => void }) {
  const [toDate, setToDate] = useState<Dayjs>(() => dayjs());
  return (
    <Modal
      open
      title="Kiểm kê quỹ"
      width={380}
      maskClosable={false}
      onCancel={onCancel}
      footer={[
        <Button key="ok" type="primary" onClick={() => onOk(toDate.format(ISO_DATE))}>
          Đồng ý
        </Button>,
        <Button key="cancel" onClick={onCancel}>
          Hủy bỏ
        </Button>,
      ]}
    >
      <Form layout="horizontal" labelCol={{ flex: '90px' }} wrapperCol={{ flex: 1 }} labelAlign="left" colon={false} component="div">
        <Form.Item label="Đến ngày">
          <DatePicker
            allowClear={false}
            format="DD/MM/YYYY"
            style={{ width: '100%' }}
            value={toDate}
            disabledDate={(d) => d.isAfter(dayjs(), 'day')}
            onChange={(d) => d && setToDate(d)}
          />
        </Form.Item>
        <Form.Item label="Loại tiền">
          <Select style={{ width: '100%' }} value="VND" options={[{ value: 'VND', label: 'VND' }]} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
