import { useEffect, useState } from 'react';
import { CloseCircleOutlined, FileAddOutlined, SaveOutlined } from '@ant-design/icons';
import type { Dayjs } from 'dayjs';
import {
  CONTRACT_TYPE_LABELS,
  createEmptyAccountObject,
  GENDER_LABELS,
  type AccountObject,
  type AccountObjectInput,
  type BankAccount,
} from '@foodland/shared';
import { DepartmentSelect } from '@/features/catalog/departments';
import { PartnerGroupField } from '@/features/catalog/partner-groups';
import { bankAccountColumns, createBankAccount } from '@/shared/catalog';
import { EditableListGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import {
  Button,
  Checkbox,
  Col,
  DatePicker,
  Form,
  Input,
  Modal,
  NumberInput,
  Radio,
  Row,
  Select,
  Tabs,
  useAppApi,
  SaveButton,
} from '@/shared/ui';
import { employeesApi } from '../api/employeesApi';
import { useSaveEmployee } from '../hooks/useEmployees';
import { usePermissions } from '@/shared/auth/access';
import { withAccess } from '@/shared/ui';

export type EmployeeFormMode = 'create' | 'edit' | 'copy';

type FormValues = Omit<AccountObjectInput, 'birthDate' | 'idIssueDate' | 'bankAccounts'> & {
  birthDate: Dayjs | null;
  idIssueDate: Dayjs | null;
};

const GENDER_OPTIONS = Object.entries(GENDER_LABELS).map(([value, label]) => ({ value, label }));
const CONTRACT_OPTIONS = Object.entries(CONTRACT_TYPE_LABELS).map(([value, label]) => ({ value, label }));
const TITLE: Record<EmployeeFormMode, string> = {
  create: 'Thêm Nhân viên',
  copy: 'Thêm Nhân viên (nhân bản)',
  edit: 'Sửa Nhân viên',
};

interface EmployeeFormModalProps {
  mode: EmployeeFormMode;
  /** Nhân viên đang sửa hoặc được nhân bản. */
  source?: AccountObject;
  onClose: () => void;
  onSaved?: (employee: AccountObject) => void;
}

function EmployeeFormModalView({ mode, source, onClose, onSaved }: EmployeeFormModalProps) {
  // "Cất & Thêm" dựng lại form trống bằng cách đổi key.
  const [round, setRound] = useState(0);
  const first = round === 0;
  const currentMode = first ? mode : 'create';

  return (
    <Modal open title={TITLE[currentMode]} width={820} footer={null} maskClosable={false} onCancel={onClose} style={{ top: 24 }}>
      <EmployeeForm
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

export const EmployeeFormModal = withAccess(['employees'], EmployeeFormModalView);

function EmployeeForm({
  mode,
  source,
  onClose,
  onSaved,
  onSaveAndNew,
}: EmployeeFormModalProps & { onSaveAndNew: () => void }) {
  const { message } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const save = useSaveEmployee();
  // Ô bị giấu vẫn giữ giá trị cũ khi cất (lấy từ initialValues).
  const { viewPersonal } = usePermissions();

  const [initial] = useState<AccountObjectInput>(() => {
    if (!source) return createEmptyAccountObject('employee');
    const input: AccountObjectInput & { id?: string } = { ...source };
    delete input.id;
    // Số CMND là duy nhất nên bản sao không chép.
    return mode === 'copy' ? { ...input, code: '', idCardNo: '', idIssueDate: null } : input;
  });
  const [bankAccounts, setBankAccounts] = useState(initial.bankAccounts);

  useEffect(() => {
    if (mode === 'edit') return;
    void employeesApi.nextCode().then((code) => form.setFieldsValue({ code }));
  }, [mode, form]);

  const submit = async (andNew: boolean) => {
    try {
      await form.validateFields();
    } catch {
      return;
    }
    const values = form.getFieldsValue(true) as FormValues;
    const input: AccountObjectInput = {
      ...initial,
      ...values,
      code: values.code.trim(),
      name: values.name.trim(),
      idCardNo: values.idCardNo.trim(),
      departmentCode: values.departmentCode ?? '',
      agreedSalary: values.agreedSalary ?? 0,
      salaryCoefficient: values.salaryCoefficient ?? 0,
      insuranceSalary: values.insuranceSalary ?? 0,
      dependentCount: values.dependentCount ?? 0,
      birthDate: values.birthDate ? values.birthDate.format(ISO_DATE) : null,
      idIssueDate: values.idIssueDate ? values.idIssueDate.format(ISO_DATE) : null,
      bankAccounts: bankAccounts.filter((b) => b.accountNumber || b.bankName),
    };
    try {
      const saved = await save.mutateAsync({ id: mode === 'edit' ? source?.id : undefined, input });
      message.success('Đã lưu nhân viên.');
      onSaved?.(saved);
      if (andNew) onSaveAndNew();
      else onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được nhân viên.');
    }
  };

  const item = (name: keyof FormValues, label: string, input = <Input />) => (
    <Form.Item name={name} label={label}>
      {input}
    </Form.Item>
  );
  const requiredText = (name: keyof FormValues, label: string, error: string) => (
    <Form.Item name={name} label={label} rules={[{ required: true, whitespace: true, message: error }]}>
      <Input />
    </Form.Item>
  );
  const date = <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />;

  const generalTab = (
    <div className="partner-tab">
      <Row gutter={16}>
        <Col span={12}>
          {requiredText('code', 'Mã', 'Nhập mã')}
          {requiredText('name', 'Tên', 'Nhập tên')}
          {item('gender', 'Giới tính', <Radio.Group options={GENDER_OPTIONS} />)}
          {viewPersonal && (
            <>
              {item('birthDate', 'Ngày sinh', date)}
              {item('idCardNo', 'Số CMND')}
              {item('idIssueDate', 'Ngày cấp', date)}
              {item('idIssuePlace', 'Nơi cấp')}
            </>
          )}
        </Col>
        <Col span={12}>
          {item('jobTitle', 'Chức danh')}
          <Form.Item name="departmentCode" label="Đơn vị" rules={[{ required: true, message: 'Chọn đơn vị' }]}>
            <DepartmentSelect />
          </Form.Item>
          {item('taxCode', 'Mã số thuế')}
          {viewPersonal && (
            <>
              {item('agreedSalary', 'Lương thỏa thuận', <NumberInput />)}
              {item('salaryCoefficient', 'Hệ số lương', <NumberInput />)}
              {item('insuranceSalary', 'Lương đóng BH', <NumberInput />)}
            </>
          )}
          <Form.Item name="contractType" label="Loại hợp đồng" rules={[{ required: true, message: 'Chọn loại hợp đồng' }]}>
            <Select options={CONTRACT_OPTIONS} />
          </Form.Item>
          {item('dependentCount', 'Số người phụ thuộc', <NumberInput precision={0} />)}
        </Col>
        <Col span={24}>{item('groupCodes', 'Nhóm KH, NCC', <PartnerGroupField />)}</Col>
      </Row>
      <div className="form-section">Tài khoản ngân hàng</div>
      <EditableListGrid<BankAccount>
        rows={bankAccounts}
        columns={bankAccountColumns}
        createRow={createBankAccount}
        onChange={setBankAccounts}
        height={130}
      />
    </div>
  );

  const otherTab = (
    <div className="partner-tab">
      <div className="form-section">Thông tin liên hệ</div>
      <Row gutter={16}>
        <Col span={24}>{item('address', 'Địa chỉ')}</Col>
        <Col span={12}>
          {item('phone', 'ĐT di động')}
          {item('landline', 'ĐT cố định')}
        </Col>
        <Col span={12}>{item('email', 'Email')}</Col>
      </Row>
    </div>
  );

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
        ...initial,
        contractType: initial.contractType ?? undefined,
        departmentCode: initial.departmentCode || undefined,
        birthDate: initial.birthDate ? dayjs(initial.birthDate) : null,
        idIssueDate: initial.idIssueDate ? dayjs(initial.idIssueDate) : null,
      }}
    >
      <div className="partner-kind">
        <div className="toolbar-spacer" />
        <Form.Item name="isCustomer" noStyle valuePropName="checked">
          <Checkbox>Là khách hàng</Checkbox>
        </Form.Item>
        <Form.Item name="isVendor" noStyle valuePropName="checked">
          <Checkbox>Là nhà cung cấp</Checkbox>
        </Form.Item>
      </div>

      <Tabs
        size="small"
        items={[
          { key: 'general', label: '1. Thông tin chung', children: generalTab, forceRender: true },
          { key: 'other', label: '2. Khác', children: otherTab, forceRender: true },
        ]}
      />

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
