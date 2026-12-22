import { useEffect, useState } from 'react';
import { CloseCircleOutlined, FileAddOutlined, GlobalOutlined, SaveOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import type { Dayjs } from 'dayjs';
import {
  createEmptyAccountObject,
  guessProvince,
  normalizeVi,
  PROVINCES,
  regionOfProvince,
  REGIONS,
  uid,
  type AccountObject,
  type AccountObjectInput,
  type BankAccount,
  type DeliveryPlace,
  type PartnerRole,
} from '@foodland/shared';
import { EmployeeSelect } from '@/features/catalog/employees';
import { PartnerGroupField } from '@/features/catalog/partner-groups';
import { PaymentTermSelect } from '@/features/catalog/payment-terms';
import { bankAccountColumns, createBankAccount } from '@/shared/catalog';
import { EditableListGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import {
  AutoComplete,
  Button,
  Checkbox,
  Col,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Row,
  Select,
  Space,
  Tabs,
  useAppApi,
  SaveButton,
} from '@/shared/ui';
import { accountObjectsApi } from '../api/accountObjectsApi';
import { ROLE_CONFIG } from '../config/roles';
import { useSaveAccountObject } from '../hooks/useAccountObjects';
import { withAccess } from '@/shared/ui';

export type AccountObjectFormMode = 'create' | 'edit' | 'copy';

type FormValues = Omit<AccountObjectInput, 'idIssueDate' | 'bankAccounts' | 'deliveryPlaces'> & {
  idIssueDate: Dayjs | null;
};

/** [GIẢ ĐỊNH] Chưa rõ danh sách "Xưng hô" của MISA; gợi ý sẵn, vẫn gõ tự do được. */
const SALUTATIONS = ['Anh', 'Chị', 'Ông', 'Bà'].map((value) => ({ value }));

const REGION_OPTIONS = [{ value: '', label: '(Chưa chọn)' }, ...REGIONS.map((value) => ({ value, label: value }))];

/** Tỉnh/TP chọn trong danh sách 63 tỉnh, gõ tên không dấu cũng tìm được. */
const PROVINCE_OPTIONS = PROVINCES.map((p) => ({ value: p.name, label: p.name }));
const filterProvince = (input: string, option?: { label?: unknown }) => normalizeVi(String(option?.label ?? '')).includes(normalizeVi(input));

const deliveryColumns: ColDef<DeliveryPlace>[] = [{ field: 'address', headerName: 'Địa điểm', flex: 1 }];

const createDeliveryPlace = (): DeliveryPlace => ({ id: uid(), address: '' });

const titleOf = (role: PartnerRole, mode: AccountObjectFormMode) => {
  const { title } = ROLE_CONFIG[role];
  if (mode === 'edit') return `Sửa ${title}`;
  return mode === 'copy' ? `Thêm ${title} (nhân bản)` : `Thêm ${title}`;
};

interface AccountObjectFormModalProps {
  role: PartnerRole;
  mode: AccountObjectFormMode;
  /** Đối tượng đang sửa hoặc được nhân bản. */
  source?: AccountObject;
  onClose: () => void;
  /** Gọi sau mỗi lần cất thành công (ví dụ để chứng từ chọn luôn đối tượng vừa thêm). */
  onSaved?: (object: AccountObject) => void;
}

function AccountObjectFormModalView({ role, mode, source, onClose, onSaved }: AccountObjectFormModalProps) {
  // "Cất và Thêm" dựng lại form trống bằng cách đổi key.
  const [round, setRound] = useState(0);
  const first = round === 0;
  const currentMode = first ? mode : 'create';

  return (
    <Modal
      open
      title={titleOf(role, currentMode)}
      width={820}
      footer={null}
      maskClosable={false}
      onCancel={onClose}
      style={{ top: 24 }}
    >
      <AccountObjectForm
        key={round}
        role={role}
        mode={currentMode}
        source={first ? source : undefined}
        onClose={onClose}
        onSaved={onSaved}
        onSaveAndNew={() => setRound((n) => n + 1)}
      />
    </Modal>
  );
}

export const AccountObjectFormModal = withAccess((props) => [props.role === 'customer' ? 'customers' : 'vendors'], AccountObjectFormModalView);

function AccountObjectForm({
  role,
  mode,
  source,
  onClose,
  onSaved,
  onSaveAndNew,
}: AccountObjectFormModalProps & { onSaveAndNew: () => void }) {
  const config = ROLE_CONFIG[role];
  const otherRole = ROLE_CONFIG[config.otherRole];
  const { message } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const save = useSaveAccountObject();

  const [initial] = useState<AccountObjectInput>(() => {
    if (!source) return createEmptyAccountObject(role);
    const input: AccountObjectInput & { id?: string } = { ...source };
    delete input.id;
    return mode === 'copy' ? { ...input, code: '' } : input;
  });
  const [bankAccounts, setBankAccounts] = useState(initial.bankAccounts);
  const [deliveryPlaces, setDeliveryPlaces] = useState(initial.deliveryPlaces);

  useEffect(() => {
    if (mode === 'edit') return;
    void accountObjectsApi.nextCode(role).then((code) => form.setFieldsValue({ code }));
  }, [mode, role, form]);

  const isOrganization = Form.useWatch('isOrganization', form) ?? initial.isOrganization;
  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');

  const submit = async (andNew: boolean) => {
    try {
      await form.validateFields();
    } catch {
      return;
    }
    // Lấy cả trường đang ẩn (đổi Tổ chức/Cá nhân không làm mất dữ liệu đã nhập).
    const values = form.getFieldsValue(true) as FormValues;
    const input: AccountObjectInput = {
      ...initial,
      ...values,
      code: values.code.trim(),
      name: values.name.trim(),
      creditDays: values.creditDays ?? null,
      maxDebtAmount: values.maxDebtAmount ?? 0,
      idIssueDate: values.idIssueDate ? values.idIssueDate.format(ISO_DATE) : null,
      bankAccounts: bankAccounts.filter((b) => b.accountNumber || b.bankName),
      deliveryPlaces: deliveryPlaces.filter((d) => d.address),
    };
    try {
      const saved = await save.mutateAsync({ id: mode === 'edit' ? source?.id : undefined, input });
      message.success(`Đã lưu ${config.noun}.`);
      onSaved?.(saved);
      if (andNew) onSaveAndNew();
      else onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : `Không lưu được ${config.noun}.`);
    }
  };

  /** Một ô của lưới hai cột. */
  const half = (name: keyof FormValues, label: string, input = <Input />) => (
    <Col span={12}>
      <Form.Item name={name} label={label}>
        {input}
      </Form.Item>
    </Col>
  );
  const full = (name: keyof FormValues, label: string, input = <Input />) => (
    <Col span={24}>
      <Form.Item name={name} label={label}>
        {input}
      </Form.Item>
    </Col>
  );
  const salutationInput = <AutoComplete options={SALUTATIONS} />;

  const codeField = (
    <Col span={12}>
      <Form.Item name="code" label="Mã" rules={[{ required: true, whitespace: true, message: 'Nhập mã' }]}>
        <Input />
      </Form.Item>
    </Col>
  );
  const nameField = (
    <Col span={24}>
      <Form.Item
        name="name"
        label={isOrganization ? 'Tên' : 'Họ và tên'}
        rules={[{ required: true, whitespace: true, message: 'Nhập tên' }]}
      >
        <Input />
      </Form.Item>
    </Col>
  );
  const isCustomer = role === 'customer';
  // [XÁC NHẬN 21/12/2026] Khách hàng bắt buộc có Tỉnh/TP; chọn tỉnh thì Vùng miền tự điền theo tỉnh.
  const setProvince = (province: string) => {
    const region = regionOfProvince(province);
    form.setFieldsValue({ province, ...(region ? { region } : {}) });
  };
  /** Rời ô Địa chỉ mà chưa chọn tỉnh thì thử đoán tỉnh từ địa chỉ. */
  const fillProvinceFromAddress = () => {
    if (!isCustomer || form.getFieldValue('province')) return;
    const guess = guessProvince(String(form.getFieldValue('address') ?? ''));
    if (guess) setProvince(guess);
  };
  const provinceField = (
    <Col span={12}>
      <Form.Item name="province" label="Tỉnh/TP" rules={isCustomer ? [{ required: true, whitespace: true, message: 'Chọn Tỉnh/TP (bắt buộc với khách hàng)' }] : undefined}>
        <Select showSearch allowClear={!isCustomer} placeholder="Chọn tỉnh/thành" options={PROVINCE_OPTIONS} filterOption={filterProvince} onChange={(value) => setProvince(value ?? '')} />
      </Form.Item>
    </Col>
  );
  const commonFields = (
    <>
      <Col span={24}>
        <Form.Item name="address" label="Địa chỉ" rules={[{ required: true, whitespace: true, message: 'Nhập địa chỉ' }]}>
          <Input onBlur={fillProvinceFromAddress} />
        </Form.Item>
      </Col>
      {isCustomer && provinceField}
      {full('description', 'Diễn giải')}
      {full('groupCodes', 'Nhóm KH, NCC', <PartnerGroupField />)}
    </>
  );
  const paymentFields = {
    term: half(
      'paymentTerm',
      'Điều khoản TT',
      <PaymentTermSelect
        onAdd={notReady}
        onPicked={(term) => form.setFieldsValue({ creditDays: term?.creditDays ?? null })}
      />,
    ),
    days: half('creditDays', 'Số ngày được nợ', <InputNumber min={0} precision={0} suffix="ngày" style={{ width: '100%' }} />),
    maxDebt: half(
      'maxDebtAmount',
      'Số nợ tối đa',
      <InputNumber<number>
        min={0}
        style={{ width: '100%' }}
        formatter={(v) => `${v ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
        parser={(v) => Number((v ?? '').replace(/\D/g, ''))}
      />,
    ),
    employee: half(config.employeeField, config.employeeLabel, <EmployeeSelect />),
  };

  const generalTab = (
    <div className="partner-tab">
      <Row gutter={16}>
        {isOrganization ? (
          <>
            <Col span={24}>
              <Form.Item label="Mã số thuế">
                <Space>
                  <Form.Item name="taxCode" noStyle>
                    <Input style={{ width: 240 }} aria-label="Mã số thuế" />
                  </Form.Item>
                  <Button icon={<GlobalOutlined />} onClick={notReady}>
                    Lấy thông tin
                  </Button>
                </Space>
              </Form.Item>
            </Col>
            {codeField}
            <Col span={12} />
            {nameField}
            {commonFields}
            {half('phone', 'Điện thoại')}
            {half('website', 'Website')}
            {half('fax', 'Fax')}
            {paymentFields.term}
            {half('email', 'Email')}
            {paymentFields.days}
            {paymentFields.employee}
            {paymentFields.maxDebt}
          </>
        ) : (
          <>
            {codeField}
            {half('salutation', 'Xưng hô', salutationInput)}
            {nameField}
            {commonFields}
            {half('taxCode', 'Mã số thuế')}
            {half('idIssueDate', 'Ngày cấp', <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />)}
            {half('phone', 'ĐT di động')}
            {half('idIssuePlace', 'Nơi cấp')}
            {half('landline', 'ĐT cố định')}
            {paymentFields.term}
            {half('email', 'Email')}
            {paymentFields.days}
            {half('idCardNo', 'Số CMND')}
            {paymentFields.maxDebt}
            {paymentFields.employee}
          </>
        )}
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
      <div className="form-section">Vị trí địa lý</div>
      {/* [GIẢ ĐỊNH] MISA là ô chọn; chưa có danh mục địa danh nên tạm cho gõ tay. */}
      <Row gutter={16}>
        {role === 'customer' && half('region', 'Vùng miền', <Select options={REGION_OPTIONS} />)}
        {half('country', 'Quốc gia')}
        {!isCustomer && provinceField}
        {half('ward', 'Xã/Phường')}
      </Row>
      {isOrganization && (
        <>
          <div className="form-section">Thông tin liên hệ</div>
          <Row gutter={16}>
            {half('contactSalutation', 'Xưng hô', salutationInput)}
            {half('contactLandline', 'ĐT cố định')}
            {half('contactName', 'Họ và tên')}
            {half('contactEmail', 'Email')}
            {half('contactTitle', 'Chức danh')}
            {half('contactAddress', 'Địa chỉ', <Input.TextArea rows={1} />)}
            {half('contactMobile', 'ĐT di động')}
            {half('legalRepresentative', 'Đại diện theo PL')}
            {half('contactOtherMobile', 'ĐTDĐ khác')}
          </Row>
        </>
      )}
      {isOrganization && role === 'customer' && (
        <>
          <div className="form-section">Thông tin người nhận hóa đơn</div>
          <Row gutter={16}>
            {half('invoiceRecipientName', 'Tên người nhận')}
            {half('invoiceRecipientPhone', 'Điện thoại')}
            {half('invoiceRecipientAddress', 'Địa chỉ')}
            {half('invoiceRecipientEmail', 'Email')}
          </Row>
        </>
      )}
      <div className="form-section">Địa điểm giao hàng</div>
      <EditableListGrid<DeliveryPlace>
        rows={deliveryPlaces}
        columns={deliveryColumns}
        createRow={createDeliveryPlace}
        onChange={setDeliveryPlaces}
        height={isOrganization ? 110 : 280}
      />
    </div>
  );

  return (
    <Form<FormValues>
      form={form}
      size="small"
      labelAlign="left"
      colon={false}
      labelCol={{ flex: '118px' }}
      wrapperCol={{ flex: 1 }}
      className="doc-form"
      initialValues={{ ...initial, idIssueDate: initial.idIssueDate ? dayjs(initial.idIssueDate) : null }}
    >
      <div className="partner-kind">
        <Form.Item name="isOrganization" noStyle>
          <Radio.Group
            options={[
              { value: true, label: '1. Tổ chức' },
              { value: false, label: '2. Cá nhân' },
            ]}
          />
        </Form.Item>
        <div className="toolbar-spacer" />
        {mode === 'edit' && (
          <Form.Item name="isActive" noStyle getValueProps={(v) => ({ checked: !v })} getValueFromEvent={(e) => !e.target.checked}>
            <Checkbox>Ngừng theo dõi</Checkbox>
          </Form.Item>
        )}
        <Form.Item name={otherRole.flag} noStyle valuePropName="checked">
          <Checkbox>{otherRole.title}</Checkbox>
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
            Cất và Thêm
          </SaveButton>
        )}
        <Button icon={<CloseCircleOutlined />} onClick={onClose}>
          Hủy bỏ
        </Button>
      </div>
    </Form>
  );
}
