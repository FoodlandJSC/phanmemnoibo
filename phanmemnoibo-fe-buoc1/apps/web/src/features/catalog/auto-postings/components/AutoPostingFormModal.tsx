import { useState } from 'react';
import { CloseCircleOutlined, FileAddOutlined, SaveOutlined } from '@ant-design/icons';
import { AUTO_POSTING_DOC_LABEL, AUTO_POSTING_DOC_TYPES, type AutoPosting, type AutoPostingDocType } from '@foodland/shared';
import { AccountSelect } from '@/features/catalog/accounts';
import { Button, Form, Input, Modal, Select, useAppApi, SaveButton } from '@/shared/ui';
import { useSaveAutoPosting } from '../hooks/useAutoPostings';

export type AutoPostingFormMode = 'create' | 'edit' | 'copy';

interface FormValues {
  docType: AutoPostingDocType | null;
  name: string;
  debitAccount: string | null;
  creditAccount: string | null;
}

interface AutoPostingFormModalProps {
  mode: AutoPostingFormMode;
  source?: AutoPosting;
  onClose: () => void;
}

/** "Thêm Định khoản tự động" theo ảnh MISA: Loại chứng từ (*), Tên định khoản (*), TK Nợ, TK Có. */
export function AutoPostingFormModal({ mode, source, onClose }: AutoPostingFormModalProps) {
  // "Cất & Thêm" dựng lại form trống nhưng giữ loại chứng từ vừa chọn.
  const [round, setRound] = useState(0);
  const [lastType, setLastType] = useState<AutoPostingDocType | null>(null);
  const first = round === 0;
  const currentMode = first ? mode : 'create';
  return (
    <Modal open title={currentMode === 'edit' ? 'Sửa Định khoản tự động' : 'Thêm Định khoản tự động'} width={520} footer={null} maskClosable={false} onCancel={onClose}>
      <AutoPostingForm
        key={round}
        mode={currentMode}
        source={first ? source : undefined}
        lastType={lastType}
        onClose={onClose}
        onSaveAndNew={(type) => {
          setLastType(type);
          setRound((n) => n + 1);
        }}
      />
    </Modal>
  );
}

function AutoPostingForm({ mode, source, lastType, onClose, onSaveAndNew }: AutoPostingFormModalProps & { lastType: AutoPostingDocType | null; onSaveAndNew: (type: AutoPostingDocType | null) => void }) {
  const { message } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const save = useSaveAutoPosting();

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
        input: { docType: values.docType as AutoPostingDocType, name: values.name.trim(), debitAccount: values.debitAccount ?? '', creditAccount: values.creditAccount ?? '' },
      });
      message.success('Đã lưu định khoản tự động.');
      if (andNew) onSaveAndNew(values.docType);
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
      labelCol={{ flex: '120px' }}
      wrapperCol={{ flex: 1 }}
      className="doc-form"
      initialValues={{
        docType: source?.docType ?? lastType,
        name: mode === 'edit' ? source?.name : (source?.name ?? ''),
        debitAccount: source?.debitAccount ?? null,
        creditAccount: source?.creditAccount ?? null,
      }}
    >
      <Form.Item name="docType" label="Loại chứng từ (*)" rules={[{ required: true, message: '<Loại chứng từ> không được bỏ trống.' }]}>
        <Select options={AUTO_POSTING_DOC_TYPES.map((t) => ({ value: t, label: AUTO_POSTING_DOC_LABEL[t] }))} />
      </Form.Item>
      <Form.Item name="name" label="Tên định khoản (*)" rules={[{ required: true, whitespace: true, message: 'Nhập tên định khoản' }]}>
        <Input />
      </Form.Item>
      <div className="po-row">
        <Form.Item name="debitAccount" label="TK Nợ">
          <AccountSelect />
        </Form.Item>
        <Form.Item name="creditAccount" label="TK Có" labelCol={{ flex: '70px' }}>
          <AccountSelect />
        </Form.Item>
      </div>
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
