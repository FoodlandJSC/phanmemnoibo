import { useMemo, useState } from 'react';
import { CloseCircleOutlined, FileAddOutlined, SaveOutlined } from '@ant-design/icons';
import { BANK_DEFAULT_LABEL, BANK_DEFAULTS, type Bank, type BankDefaultFor, type CompanyBankAccount } from '@foodland/shared';
import { BankFormModal, BankLogo, useBanks } from '@/features/catalog/banks';
import { Button, Form, Input, LookupSelect, Modal, Select, useAppApi, type LookupColumn, SaveButton } from '@/shared/ui';
import { useSaveBankAccount } from '../hooks/useBankAccounts';

export type BankAccountFormMode = 'create' | 'edit' | 'copy';

type FormValues = { accountNumber: string; bankId: string | null; branch: string; province: string; branchAddress: string; holder: string; defaultFor?: BankDefaultFor; description: string };

interface Props {
  mode: BankAccountFormMode;
  source?: CompanyBankAccount;
  onClose: () => void;
}

const bankColumns: LookupColumn<Bank>[] = [
  { title: 'Tên viết tắt', width: 150, render: (b) => b.shortName },
  { title: 'Tên đầy đủ', width: 340, render: (b) => b.fullName },
];

/** "Thêm Tài khoản ngân hàng" theo ảnh MISA. */
export function BankAccountFormModal(props: Props) {
  const [round, setRound] = useState(0);
  const first = round === 0;
  const mode = first ? props.mode : 'create';
  return (
    <Modal open title={mode === 'edit' ? 'Sửa Tài khoản ngân hàng' : 'Thêm Tài khoản ngân hàng'} width={640} footer={null} maskClosable={false} onCancel={props.onClose}>
      <BankAccountForm {...props} key={round} mode={mode} source={first ? props.source : undefined} onSaveAndNew={() => setRound((n) => n + 1)} />
    </Modal>
  );
}

function BankAccountForm({ mode, source, onClose, onSaveAndNew }: Props & { onSaveAndNew: () => void }) {
  const { message } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const banks = useBanks();
  const save = useSaveBankAccount();
  const [addingBank, setAddingBank] = useState(false);
  const bankId = Form.useWatch('bankId', form) ?? source?.bankId ?? null;
  const bank = banks.data?.find((b) => b.id === bankId);
  const options = useMemo(() => (banks.data ?? []).filter((b) => b.isActive || b.id === source?.bankId), [banks.data, source]);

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
          accountNumber: values.accountNumber.trim(),
          bankId: values.bankId ?? '',
          bankName: banks.data?.find((b) => b.id === values.bankId)?.fullName ?? '',
          branch: values.branch?.trim() ?? '',
          province: values.province?.trim() ?? '',
          branchAddress: values.branchAddress?.trim() ?? '',
          holder: values.holder?.trim() ?? '',
          defaultFor: values.defaultFor ?? '',
          description: values.description?.trim() ?? '',
          isActive: mode === 'edit' && source ? source.isActive : true,
        },
      });
      message.success('Đã lưu tài khoản ngân hàng.');
      if (andNew) onSaveAndNew();
      else onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được.');
    }
  };

  return (
    <>
      <Form<FormValues>
        form={form}
        size="small"
        labelAlign="left"
        colon={false}
        labelCol={{ flex: '120px' }}
        wrapperCol={{ flex: 1 }}
        className="doc-form"
        initialValues={{
          accountNumber: mode === 'edit' ? source?.accountNumber : '',
          bankId: source?.bankId ?? null,
          branch: source?.branch ?? '',
          province: source?.province ?? '',
          branchAddress: source?.branchAddress ?? '',
          holder: source?.holder ?? '',
          defaultFor: source?.defaultFor || undefined,
          description: source?.description ?? '',
        }}
      >
        <div className="bank-form">
          <div>
            <Form.Item name="accountNumber" label="Số tài khoản (*)" rules={[{ required: true, whitespace: true, message: 'Nhập số tài khoản' }]}>
              <Input autoFocus />
            </Form.Item>
            <Form.Item name="bankId" label="Ngân hàng (*)" rules={[{ required: true, message: 'Chọn ngân hàng' }]}>
              <LookupSelect rows={options} columns={bankColumns} getValue={(b) => b.id} getLabel={(b) => b.fullName} onAdd={() => setAddingBank(true)} />
            </Form.Item>
            <Form.Item name="branch" label="Chi nhánh">
              <Input />
            </Form.Item>
            <Form.Item name="province" label="Tỉnh/TP">
              <Input />
            </Form.Item>
          </div>
          <div className="bank-logo-box bank-logo-preview">
            <BankLogo bank={bank} large />
          </div>
        </div>
        <Form.Item name="branchAddress" label="Địa chỉ CN">
          <Input />
        </Form.Item>
        <Form.Item name="holder" label="Chủ tài khoản">
          <Input />
        </Form.Item>
        <Form.Item name="defaultFor" label="Ngầm định khi">
          <Select allowClear options={BANK_DEFAULTS.map((d) => ({ value: d, label: BANK_DEFAULT_LABEL[d] }))} />
        </Form.Item>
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
      {addingBank && <BankFormModal mode="create" onClose={() => setAddingBank(false)} onSaved={(created) => form.setFieldsValue({ bankId: created.id })} />}
    </>
  );
}
