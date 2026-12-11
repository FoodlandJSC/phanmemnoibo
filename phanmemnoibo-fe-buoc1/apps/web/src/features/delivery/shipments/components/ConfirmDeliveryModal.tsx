import type { Dayjs } from 'dayjs';
import type { ID } from '@foodland/shared';
import { useEmployees } from '@/features/catalog/employees';
import dayjs from '@/shared/lib/dayjs';
import { AutoComplete, DatePicker, Form, Input, Modal, useAppApi } from '@/shared/ui';
import { useConfirmDelivery } from '../hooks/useShipments';

interface Values {
  deliverer: string;
  at: Dayjs;
  note: string;
}

interface Props {
  ids: ID[];
  status: 'shipping' | 'delivered';
  /** Điền sẵn người đang giao. */
  deliverer: string;
  onClose: () => void;
}

/** Kho xác nhận giao hàng. Sau này người giao tự bấm trên ứng dụng riêng. */
export function ConfirmDeliveryModal({ ids, status, deliverer, onClose }: Props) {
  const [form] = Form.useForm<Values>();
  const { message } = useAppApi();
  const confirm = useConfirmDelivery();
  const employees = useEmployees();
  const title = status === 'shipping' ? 'Bắt đầu giao' : 'Giao xong';

  const submit = async (values: Values) => {
    try {
      await confirm.mutateAsync({ ids, status, deliverer: values.deliverer, note: values.note ?? '', at: values.at.format('YYYY-MM-DDTHH:mm') });
      void message.success(`${title}: ${ids.length} đơn.`);
      onClose();
    } catch (error) {
      void message.error((error as Error).message);
    }
  };

  return (
    <Modal
      open
      title={`${title} (${ids.length} đơn)`}
      okText="Xác nhận"
      cancelText="Hủy bỏ"
      width={440}
      confirmLoading={confirm.isPending}
      onOk={() => form.submit()}
      onCancel={onClose}
    >
      <Form form={form} layout="vertical" initialValues={{ deliverer, at: dayjs(), note: '' }} onFinish={(values) => void submit(values)}>
        <Form.Item name="deliverer" label="Người giao" rules={[{ required: true, whitespace: true, message: 'Nhập người giao' }]}>
          <AutoComplete
            placeholder="Chọn nhân viên hoặc gõ tên đơn vị vận chuyển"
            options={(employees.data ?? []).filter((e) => e.isActive).map((e) => ({ value: e.name }))}
            filterOption={(input, option) => String(option?.value ?? '').toLowerCase().includes(input.toLowerCase())}
          />
        </Form.Item>
        <Form.Item name="at" label={status === 'shipping' ? 'Thời điểm xuất phát' : 'Thời điểm giao xong'} rules={[{ required: true, message: 'Chọn thời điểm' }]}>
          <DatePicker showTime={{ format: 'HH:mm' }} format="DD/MM/YYYY HH:mm" allowClear={false} style={{ width: '100%' }} disabledDate={(date) => date.isAfter(dayjs(), 'day')} />
        </Form.Item>
        <Form.Item name="note" label="Ghi chú">
          <Input.TextArea rows={2} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
