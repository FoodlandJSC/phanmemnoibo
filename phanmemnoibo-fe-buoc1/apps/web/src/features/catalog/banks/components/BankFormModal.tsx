import { useState } from 'react';
import { CloseCircleOutlined, FileAddOutlined, SaveOutlined } from '@ant-design/icons';
import type { Bank } from '@foodland/shared';
import { Button, Form, Input, Modal, useAppApi, SaveButton } from '@/shared/ui';
import { useSaveBank } from '../hooks/useBanks';

export type BankFormMode = 'create' | 'edit' | 'copy';

type FormValues = { shortName: string; fullName: string; nameEn: string; headOfficeAddress: string; description: string };

interface Props {
  mode: BankFormMode;
  source?: Bank;
  onClose: () => void;
  onSaved?: (bank: Bank) => void;
}

/** "Thêm Ngân hàng" theo ảnh MISA: Tên viết tắt, Tên đầy đủ, Tên tiếng Anh, Địa chỉ hội sở chính, Diễn giải, Chọn logo. */
export function BankFormModal(props: Props) {
  const [round, setRound] = useState(0);
  const first = round === 0;
  const mode = first ? props.mode : 'create';
  return (
    <Modal open title={mode === 'edit' ? 'Sửa Ngân hàng' : 'Thêm Ngân hàng'} width={640} footer={null} maskClosable={false} onCancel={props.onClose}>
      <BankForm {...props} key={round} mode={mode} source={first ? props.source : undefined} onSaveAndNew={() => setRound((n) => n + 1)} />
    </Modal>
  );
}

function BankForm({ mode, source, onClose, onSaved, onSaveAndNew }: Props & { onSaveAndNew: () => void }) {
  const { message } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const save = useSaveBank();
  const [logo, setLogo] = useState(source?.logo ?? '');

  /** Ảnh lưu thẳng vào dữ liệu giả nên giới hạn dung lượng; BE sẽ lưu thành tệp. */
  const pickLogo = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > 200 * 1024) {
      message.error('Chọn tệp ảnh không quá 200 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setLogo(String(reader.result));
    reader.readAsDataURL(file);
  };

  const submit = async (andNew: boolean) => {
    let values: FormValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    try {
      const saved = await save.mutateAsync({
        id: mode === 'edit' ? source?.id : undefined,
        input: {
          shortName: values.shortName.trim(),
          fullName: values.fullName.trim(),
          nameEn: values.nameEn?.trim() ?? '',
          headOfficeAddress: values.headOfficeAddress?.trim() ?? '',
          description: values.description?.trim() ?? '',
          logo,
          isActive: mode === 'edit' && source ? source.isActive : true,
        },
      });
      message.success('Đã lưu ngân hàng.');
      onSaved?.(saved);
      if (andNew) onSaveAndNew();
      else onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được.');
    }
  };

  return (
    <Form<FormValues>
      form={form}
      size="small"
      labelAlign="left"
      colon={false}
      labelCol={{ flex: '140px' }}
      wrapperCol={{ flex: 1 }}
      className="doc-form"
      initialValues={{
        shortName: mode === 'edit' ? source?.shortName : '',
        fullName: source?.fullName ?? '',
        nameEn: source?.nameEn ?? '',
        headOfficeAddress: source?.headOfficeAddress ?? '',
        description: source?.description ?? '',
      }}
    >
      <div className="bank-form">
        <div>
          <Form.Item name="shortName" label="Tên viết tắt (*)" rules={[{ required: true, whitespace: true, message: 'Nhập tên viết tắt' }]}>
            <Input autoFocus />
          </Form.Item>
          <Form.Item name="fullName" label="Tên đầy đủ (*)" rules={[{ required: true, whitespace: true, message: 'Nhập tên đầy đủ' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="nameEn" label="Tên tiếng Anh">
            <Input />
          </Form.Item>
          <Form.Item name="headOfficeAddress" label="Địa chỉ hội sở chính">
            <Input />
          </Form.Item>
        </div>
        <label className="bank-logo-box">
          {logo ? <img src={logo} alt="Logo" /> : <span>Chọn logo...</span>}
          <input type="file" accept="image/*" aria-label="Chọn logo" onChange={(event) => pickLogo(event.target.files?.[0])} />
        </label>
      </div>
      <Form.Item name="description" label="Diễn giải">
        <Input.TextArea rows={2} />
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
