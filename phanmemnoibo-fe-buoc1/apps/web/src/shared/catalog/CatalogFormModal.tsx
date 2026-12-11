import { useState, type ReactNode } from 'react';
import { CloseCircleOutlined, FileAddOutlined, SaveOutlined } from '@ant-design/icons';
import { Button, Form, Modal, useAppApi, SaveButton } from '@/shared/ui';

export type CatalogFormMode = 'create' | 'edit' | 'copy';

interface CatalogFormModalProps<V extends object> {
  /** Tên gọi trong tiêu đề, ví dụ "Mẫu số hóa đơn". */
  noun: string;
  mode: CatalogFormMode;
  initialValues: (mode: CatalogFormMode) => V;
  /** Lưu; ném lỗi thì giữ form mở. `values` đã qua kiểm tra bắt buộc. */
  onSave: (values: V, mode: CatalogFormMode) => Promise<unknown>;
  onClose: () => void;
  children: ReactNode;
  width?: number;
  labelWidth?: number;
  /** `vertical`: nhãn nằm trên ô, dùng cho form chia cột. */
  layout?: 'horizontal' | 'vertical';
}

/** Form danh mục dạng hộp: Cất, Cất & Thêm, Hủy bỏ như MISA. */
export function CatalogFormModal<V extends object>(props: CatalogFormModalProps<V>) {
  // "Cất & Thêm" dựng lại form trống bằng cách đổi key.
  const [round, setRound] = useState(0);
  const mode = round === 0 ? props.mode : 'create';
  return (
    <Modal open title={`${mode === 'edit' ? 'Sửa' : 'Thêm'} ${props.noun}`} width={props.width ?? 520} footer={null} maskClosable={false} onCancel={props.onClose}>
      <CatalogForm {...props} key={round} mode={mode} round={round} onSaveAndNew={() => setRound((n) => n + 1)} />
    </Modal>
  );
}

function CatalogForm<V extends object>({
  mode,
  round,
  noun,
  initialValues,
  onSave,
  onClose,
  onSaveAndNew,
  children,
  labelWidth = 130,
  layout = 'horizontal',
}: CatalogFormModalProps<V> & { round: number; onSaveAndNew: () => void }) {
  const { message } = useAppApi();
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  // Sau "Cất & Thêm" là form trống, không lấy lại giá trị của dòng nhân bản.
  const [initial] = useState(() => initialValues(round === 0 ? mode : 'create'));

  const submit = async (andNew: boolean) => {
    try {
      await form.validateFields();
    } catch {
      return;
    }
    setSaving(true);
    try {
      await onSave(form.getFieldsValue(true) as V, mode);
      message.success(`Đã lưu ${noun.toLowerCase()}.`);
      if (andNew) onSaveAndNew();
      else onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Form
      form={form}
      layout={layout}
      size={layout === 'vertical' ? 'middle' : 'small'}
      labelAlign="left"
      colon={false}
      {...(layout === 'horizontal' && { labelCol: { flex: `${labelWidth}px` }, wrapperCol: { flex: 1 } })}
      className="doc-form"
      initialValues={initial}
    >
      {children}
      <div className="form-footer">
        <SaveButton type="primary" icon={<SaveOutlined />} loading={saving} onClick={() => void submit(false)}>
          Cất
        </SaveButton>
        {mode !== 'edit' && (
          <SaveButton icon={<FileAddOutlined />} loading={saving} onClick={() => void submit(true)}>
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
