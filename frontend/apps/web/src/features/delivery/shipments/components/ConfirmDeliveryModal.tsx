import type { Dayjs } from 'dayjs';
import type { DriverVehicle, ID } from '@foodland/shared';
import { useEmployees } from '@/features/catalog/employees';
import dayjs from '@/shared/lib/dayjs';
import { AutoComplete, DatePicker, Form, Input, Modal, Segmented, useAppApi } from '@/shared/ui';
import { VEHICLE_OPTIONS } from '../config/board';
import { useConfirmDelivery } from '../hooks/useShipments';

interface Values {
  deliverer: string;
  vehicle: DriverVehicle;
  at: Dayjs;
  note: string;
}

interface Props {
  ids: ID[];
  status: 'ready' | 'shipping' | 'delivered';
  /** Điền sẵn người đang giao. */
  deliverer: string;
  /** Không cho nhập người giao (tài khoản vận chuyển chỉ xác nhận đơn của mình, người giao lấy theo đơn). */
  lockDeliverer?: boolean;
  onClose: () => void;
}

/** Ô người giao có gợi ý theo danh sách nhân viên; tách riêng để chỉ nạp danh sách nhân viên khi ô này hiện ra. */
function DelivererField() {
  const employees = useEmployees();
  return (
    <Form.Item
      name="deliverer"
      label="Người giao"
      rules={[{ required: true, whitespace: true, message: 'Nhập người giao' }]}
    >
      <AutoComplete
        placeholder="Chọn nhân viên hoặc gõ tên đơn vị vận chuyển"
        options={(employees.data ?? []).filter((e) => e.isActive).map((e) => ({ value: e.name }))}
        filterOption={(input, option) =>
          String(option?.value ?? '')
            .toLowerCase()
            .includes(input.toLowerCase())
        }
      />
    </Form.Item>
  );
}

/** Kho xác nhận giao hàng. Sau này người giao tự bấm trên ứng dụng riêng. */
export function ConfirmDeliveryModal({ ids, status, deliverer, lockDeliverer, onClose }: Props) {
  const [form] = Form.useForm<Values>();
  const { message } = useAppApi();
  const confirm = useConfirmDelivery();
  const title =
    status === 'ready' ? 'Kho đã lấy hàng' : status === 'shipping' ? 'Bắt đầu giao' : 'Giao xong';
  const picking = status === 'ready';

  const submit = async (values: Values) => {
    try {
      await confirm.mutateAsync({
        ids,
        status,
        deliverer: values.deliverer ?? (lockDeliverer ? deliverer : ''),
        ...(status === 'shipping' ? { vehicle: values.vehicle } : {}),
        note: values.note ?? '',
        at: values.at.format('YYYY-MM-DDTHH:mm'),
      });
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
      style={{ maxWidth: 'calc(100vw - 24px)' }}
      confirmLoading={confirm.isPending}
      onOk={() => form.submit()}
      onCancel={onClose}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{ deliverer, vehicle: 'motorbike', at: dayjs(), note: '' }}
        onFinish={(values) => void submit(values)}
      >
        {!picking && !lockDeliverer && <DelivererField />}
        {status === 'shipping' && (
          <Form.Item
            name="vehicle"
            label="Phương tiện"
            rules={[{ required: true, message: 'Chọn phương tiện' }]}
            extra="Bản đồ giao hàng vẽ biểu tượng xe theo lựa chọn này."
          >
            <Segmented<DriverVehicle> options={VEHICLE_OPTIONS} />
          </Form.Item>
        )}
        <Form.Item
          name="at"
          label={
            picking
              ? 'Thời điểm lấy hàng xong'
              : status === 'shipping'
                ? 'Thời điểm xuất phát'
                : 'Thời điểm giao xong'
          }
          rules={[{ required: true, message: 'Chọn thời điểm' }]}
        >
          <DatePicker
            showTime={{ format: 'HH:mm' }}
            format="DD/MM/YYYY HH:mm"
            allowClear={false}
            style={{ width: '100%' }}
            disabledDate={(date) => date.isAfter(dayjs(), 'day')}
          />
        </Form.Item>
        <Form.Item name="note" label="Ghi chú">
          <Input.TextArea rows={2} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
