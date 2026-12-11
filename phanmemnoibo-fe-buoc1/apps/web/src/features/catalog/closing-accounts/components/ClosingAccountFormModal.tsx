import { useState } from 'react';
import { CloseCircleOutlined, FileAddOutlined, SaveOutlined } from '@ant-design/icons';
import {
  CLOSING_SIDE_LABEL,
  CLOSING_SIDES,
  CLOSING_TYPE_LABEL,
  CLOSING_TYPES,
  type ClosingAccount,
  type ClosingSide,
  type ClosingType,
} from '@foodland/shared';
import { AccountSelect } from '@/features/catalog/accounts';
import { Button, Form, Input, InputNumber, Modal, Select, useAppApi, SaveButton } from '@/shared/ui';
import { useSaveClosingAccount } from '../hooks/useClosingAccounts';

export type ClosingFormMode = 'create' | 'edit' | 'copy';

interface FormValues {
  code: string;
  type: ClosingType;
  fromAccount: string | null;
  toAccount: string | null;
  order: number;
  side: ClosingSide | null;
  description: string;
}

interface ClosingAccountFormModalProps {
  mode: ClosingFormMode;
  source?: ClosingAccount;
  onClose: () => void;
}

/** "Thêm Tài khoản kết chuyển" theo ảnh MISA: Mã, Loại, Kết chuyển từ, đến, Thứ tự (mặc định 2), Bên kết chuyển, Diễn giải. */
export function ClosingAccountFormModal({ mode, source, onClose }: ClosingAccountFormModalProps) {
  const [round, setRound] = useState(0);
  const first = round === 0;
  const currentMode = first ? mode : 'create';
  return (
    <Modal open title={currentMode === 'edit' ? 'Sửa Tài khoản kết chuyển' : 'Thêm Tài khoản kết chuyển'} width={560} footer={null} maskClosable={false} onCancel={onClose}>
      <ClosingForm key={round} mode={currentMode} source={first ? source : undefined} onClose={onClose} onSaveAndNew={() => setRound((n) => n + 1)} />
    </Modal>
  );
}

function ClosingForm({ mode, source, onClose, onSaveAndNew }: ClosingAccountFormModalProps & { onSaveAndNew: () => void }) {
  const { message } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const save = useSaveClosingAccount();

  const submit = async (andNew: boolean) => {
    let values: FormValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    try {
      await save.mutateAsync({
        id: mode === 'edit' ? source?.id : undefined,
        input: {
          code: values.code.trim(),
          type: values.type,
          fromAccount: values.fromAccount ?? '',
          toAccount: values.toAccount ?? '',
          order: Number(values.order) || 0,
          side: values.side ?? '',
          description: values.description?.trim() ?? '',
          isActive: mode === 'edit' && source ? source.isActive : true,
        },
      });
      message.success('Đã lưu tài khoản kết chuyển.');
      if (andNew) onSaveAndNew();
      else onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được.');
    }
  };

  const required = (message: string) => [{ required: true, message }];

  return (
    <Form<FormValues>
      form={form}
      size="small"
      labelAlign="left"
      colon={false}
      labelCol={{ flex: '130px' }}
      wrapperCol={{ flex: 1 }}
      className="doc-form"
      initialValues={{
        code: mode === 'edit' ? source?.code : '',
        type: source?.type ?? 'businessResult',
        fromAccount: source?.fromAccount ?? null,
        toAccount: source?.toAccount ?? null,
        order: source?.order ?? 2,
        side: source?.side || null,
        description: source?.description ?? '',
      }}
    >
      <Form.Item name="code" label="Mã kết chuyển (*)" rules={[{ required: true, whitespace: true, message: 'Nhập mã kết chuyển' }]}>
        <Input autoFocus />
      </Form.Item>
      <Form.Item name="type" label="Loại kết chuyển (*)" rules={required('Chọn loại kết chuyển')}>
        <Select options={CLOSING_TYPES.map((t) => ({ value: t, label: CLOSING_TYPE_LABEL[t] }))} />
      </Form.Item>
      <div className="po-row">
        <Form.Item name="fromAccount" label="Kết chuyển từ (*)" rules={required('Chọn tài khoản')}>
          <AccountSelect />
        </Form.Item>
        <Form.Item name="toAccount" label="Kết chuyển đến (*)" labelCol={{ flex: '130px' }} rules={required('Chọn tài khoản')}>
          <AccountSelect />
        </Form.Item>
      </div>
      <div className="po-row">
        <Form.Item name="order" label="Thứ tự kết chuyển (*)" rules={required('Nhập thứ tự')}>
          <InputNumber min={1} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="side" label="Bên kết chuyển (*)" labelCol={{ flex: '130px' }} rules={required('Chọn bên kết chuyển')}>
          <Select options={CLOSING_SIDES.map((s) => ({ value: s, label: CLOSING_SIDE_LABEL[s] }))} />
        </Form.Item>
      </div>
      <Form.Item name="description" label="Diễn giải">
        <Input.TextArea rows={3} />
      </Form.Item>
      <div className="form-footer">
        <SaveButton type="primary" icon={<SaveOutlined />} loading={save.isPending} onClick={() => void submit(false)}>
          Cất
        </SaveButton>
        {mode !== 'edit' && (
          <SaveButton icon={<FileAddOutlined />} loading={save.isPending} onClick={() => void submit(true)}>
            Cất & Thêm
          </SaveButton>
        )}
        <Button icon={<CloseCircleOutlined />} onClick={onClose}>
          Hủy bỏ
        </Button>
      </div>
    </Form>
  );
}
