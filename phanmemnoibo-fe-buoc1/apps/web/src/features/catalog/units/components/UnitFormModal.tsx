import { useState } from 'react';
import { CloseCircleOutlined, FileAddOutlined, SaveOutlined } from '@ant-design/icons';
import type { Unit } from '@foodland/shared';
import { Button, Form, Input, Modal, useAppApi, SaveButton } from '@/shared/ui';
import { useSaveUnit } from '../hooks/useUnits';

export type UnitFormMode = 'create' | 'edit' | 'copy';

type FormValues = { name: string; description?: string };

interface UnitFormModalProps {
  mode: UnitFormMode;
  source?: Unit;
  onClose: () => void;
  onSaved?: (unit: Unit) => void;
}

export function UnitFormModal({ mode, source, onClose, onSaved }: UnitFormModalProps) {
  // "Cất & Thêm" dựng lại form trống bằng cách đổi key.
  const [round, setRound] = useState(0);
  const first = round === 0;
  const currentMode = first ? mode : 'create';
  const title = currentMode === 'edit' ? 'Sửa Đơn vị tính' : 'Thêm Đơn vị tính';

  return (
    <Modal open title={title} width={440} footer={null} maskClosable={false} onCancel={onClose}>
      <UnitForm
        key={round}
        mode={currentMode}
        source={first ? source : undefined}
        onClose={onClose}
        onSaved={onSaved}
        onSaveAndNew={() => setRound((n) => n + 1)}
      />
    </Modal>
  );
}

function UnitForm({ mode, source, onClose, onSaved, onSaveAndNew }: UnitFormModalProps & { onSaveAndNew: () => void }) {
  const { message } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const save = useSaveUnit();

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
          name: values.name.trim(),
          description: values.description?.trim() ?? '',
          isActive: mode === 'edit' && source ? source.isActive : true,
        },
      });
      message.success('Đã lưu đơn vị tính.');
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
      labelCol={{ flex: '110px' }}
      wrapperCol={{ flex: 1 }}
      className="doc-form"
      initialValues={{ name: mode === 'edit' ? source?.name : '', description: source?.description ?? '' }}
    >
      <Form.Item name="name" label="Đơn vị tính" rules={[{ required: true, whitespace: true, message: 'Nhập đơn vị tính' }]}>
        <Input autoFocus />
      </Form.Item>
      <Form.Item name="description" label="Mô tả">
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
