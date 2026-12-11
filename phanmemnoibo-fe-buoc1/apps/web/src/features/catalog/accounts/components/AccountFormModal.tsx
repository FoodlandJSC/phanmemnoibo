import { useMemo, useState } from 'react';
import { CloseCircleOutlined, FileAddOutlined, SaveOutlined } from '@ant-design/icons';
import {
  ACCOUNT_NATURE_LABEL,
  ACCOUNT_NATURES,
  ACCOUNT_OBJECT_KIND_LABEL,
  ACCOUNT_TRACKING_KEYS,
  ACCOUNT_TRACKING_LABEL,
  TRACKING_LEVEL_LABEL,
  buildGroupTree,
  flattenGroupTree,
  type Account,
  type AccountInput,
  type AccountNature,
  type AccountObjectKind,
  type AccountTrackingKey,
  type TrackingLevel,
} from '@foodland/shared';
import type { GroupFormState } from '@/shared/catalog';
import { Button, Checkbox, Form, Input, LookupSelect, Modal, Select, useAppApi, type LookupColumn, SaveButton } from '@/shared/ui';
import { useAccounts, useSaveAccount } from '../hooks/useAccounts';

type TrackFields = { [K in AccountTrackingKey as `on_${K}`]: boolean } & { [K in AccountTrackingKey as `lv_${K}`]: TrackingLevel };

type FormValues = TrackFields & {
  code: string;
  name: string;
  nameEn: string;
  nameZh: string;
  nameKo: string;
  parentId: string | null;
  nature: AccountNature;
  description: string;
  foreignCurrency: boolean;
  trackObject: boolean;
  objectKind: AccountObjectKind;
  trackBankAccount: boolean;
};

const parentColumns: LookupColumn<Account>[] = [
  { title: 'Số tài khoản', width: 120, render: (a) => a.code },
  { title: 'Tên tài khoản', width: 300, render: (a) => a.name },
];

const titleOf = (mode: GroupFormState<Account>['mode']) => (mode === 'edit' ? 'Sửa Tài khoản' : 'Thêm Tài khoản');

/**
 * "Thêm Tài khoản" theo ảnh MISA 07/12/2026. Mục "Theo dõi chi tiết theo" bỏ "Đối tượng THCP" và "Công trình" vì không cần
 * `[XÁC NHẬN]`.
 */
export function AccountFormModal({ mode, source, parentId, onClose }: GroupFormState<Account> & { onClose: () => void }) {
  // "Cất & Thêm" dựng lại form trống bằng cách đổi key; giữ tài khoản tổng hợp vừa chọn.
  const [round, setRound] = useState(0);
  const [lastParentId, setLastParentId] = useState<string | null>(null);
  const first = round === 0;
  const currentMode = first ? mode : 'create';
  return (
    <Modal open title={titleOf(currentMode)} width={900} footer={null} maskClosable={false} onCancel={onClose}>
      <AccountForm
        key={round}
        mode={currentMode}
        source={first ? source : undefined}
        parentId={first ? parentId : lastParentId}
        onClose={onClose}
        onSaveAndNew={(next) => {
          setLastParentId(next);
          setRound((n) => n + 1);
        }}
      />
    </Modal>
  );
}

function initialValues(mode: GroupFormState<Account>['mode'], source: Account | undefined, parentId: string | null | undefined): FormValues {
  const tracking = {} as TrackFields;
  for (const key of ACCOUNT_TRACKING_KEYS) {
    const level = source?.tracking[key] ?? null;
    tracking[`on_${key}`] = level !== null;
    tracking[`lv_${key}`] = level ?? 'warn';
  }
  return {
    ...tracking,
    code: mode === 'edit' ? (source?.code ?? '') : '',
    name: source?.name ?? '',
    nameEn: source?.nameEn ?? '',
    nameZh: source?.nameZh ?? '',
    nameKo: source?.nameKo ?? '',
    parentId: (source ? source.parentId : parentId) ?? null,
    nature: source?.nature ?? 'debit',
    description: source?.description ?? '',
    foreignCurrency: source?.foreignCurrency ?? false,
    trackObject: source?.trackObject ?? false,
    objectKind: source?.objectKind ?? 'customer',
    trackBankAccount: source?.trackBankAccount ?? false,
  };
}

function AccountForm({
  mode,
  source,
  parentId,
  onClose,
  onSaveAndNew,
}: GroupFormState<Account> & { onClose: () => void; onSaveAndNew: (parentId: string | null) => void }) {
  const { message } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const accounts = useAccounts();
  const save = useSaveAccount();
  const [initial] = useState(() => initialValues(mode, source, parentId));

  // TK tổng hợp: bỏ chính tài khoản đang sửa và các tài khoản con cháu của nó.
  const parents = useMemo(() => {
    const all = accounts.data ?? [];
    const blocked = new Set<string>();
    if (mode === 'edit' && source) {
      blocked.add(source.id);
      for (const node of flattenGroupTree(buildGroupTree(all, source.id))) blocked.add(node.id);
    }
    return all.filter((a) => !blocked.has(a.id) && (a.isActive || a.id === initial.parentId));
  }, [accounts.data, mode, source, initial.parentId]);

  const current = Form.useWatch([], { form, preserve: true }) as Partial<FormValues> | undefined;
  const trackObject = current?.trackObject ?? initial.trackObject;
  const enabled = Object.fromEntries(ACCOUNT_TRACKING_KEYS.map((key) => [key, current?.[`on_${key}`] ?? initial[`on_${key}`]])) as Record<AccountTrackingKey, boolean>;

  const submit = async (andNew: boolean) => {
    let values: FormValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    const tracking = Object.fromEntries(ACCOUNT_TRACKING_KEYS.map((key) => [key, values[`on_${key}`] ? values[`lv_${key}`] : null])) as AccountInput['tracking'];
    try {
      await save.mutateAsync({
        id: mode === 'edit' ? source?.id : undefined,
        input: {
          code: values.code.trim(),
          name: values.name.trim(),
          nameEn: values.nameEn?.trim() ?? '',
          nameZh: values.nameZh?.trim() ?? '',
          nameKo: values.nameKo?.trim() ?? '',
          parentId: values.parentId ?? null,
          nature: values.nature,
          description: values.description?.trim() ?? '',
          foreignCurrency: values.foreignCurrency,
          trackObject: values.trackObject,
          objectKind: values.objectKind,
          trackBankAccount: values.trackBankAccount,
          tracking,
          isActive: mode === 'edit' && source ? source.isActive : true,
        },
      });
      message.success('Đã lưu tài khoản.');
      if (andNew) onSaveAndNew(values.parentId ?? null);
      else onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được tài khoản.');
    }
  };

  return (
    <Form<FormValues> form={form} size="small" labelAlign="left" colon={false} labelCol={{ flex: '110px' }} wrapperCol={{ flex: 1 }} className="doc-form" initialValues={initial}>
      <div className="account-form-body">
        <fieldset className="po-box">
          <legend>Thông tin chung</legend>
          <Form.Item name="code" label="Số tài khoản (*)" rules={[{ required: true, whitespace: true, message: 'Nhập số tài khoản' }]}>
            <Input autoFocus style={{ width: 200 }} />
          </Form.Item>
          <Form.Item name="name" label="Tên tài khoản (*)" rules={[{ required: true, whitespace: true, message: 'Nhập tên tài khoản' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="nameEn" label="Tên tiếng Anh">
            <Input />
          </Form.Item>
          <Form.Item name="nameZh" label="Tên tiếng Trung">
            <Input />
          </Form.Item>
          <Form.Item name="nameKo" label="Tên tiếng Hàn">
            <Input />
          </Form.Item>
          <div className="po-row">
            <Form.Item name="parentId" label="TK tổng hợp">
              <LookupSelect rows={parents} columns={parentColumns} getValue={(a) => a.id} getLabel={(a) => a.code} value={undefined} />
            </Form.Item>
            <Form.Item name="nature" label="Tính chất" labelCol={{ flex: '90px' }}>
              <Select options={ACCOUNT_NATURES.map((n) => ({ value: n, label: ACCOUNT_NATURE_LABEL[n] }))} />
            </Form.Item>
          </div>
          <Form.Item name="description" label="Diễn giải">
            <Input.TextArea rows={4} />
          </Form.Item>
          <Form.Item name="foreignCurrency" valuePropName="checked" label=" ">
            <Checkbox>Có hạch toán ngoại tệ</Checkbox>
          </Form.Item>
        </fieldset>
        <fieldset className="po-box">
          <legend>Theo dõi chi tiết theo</legend>
          <div className="track-row">
            <Form.Item name="trackObject" valuePropName="checked" noStyle>
              <Checkbox>Đối tượng</Checkbox>
            </Form.Item>
            <Form.Item name="objectKind" noStyle>
              <Select disabled={!trackObject} style={{ width: 150 }} options={(Object.keys(ACCOUNT_OBJECT_KIND_LABEL) as AccountObjectKind[]).map((k) => ({ value: k, label: ACCOUNT_OBJECT_KIND_LABEL[k] }))} />
            </Form.Item>
          </div>
          <div className="track-row">
            <Form.Item name="trackBankAccount" valuePropName="checked" noStyle>
              <Checkbox>Tài khoản ngân hàng</Checkbox>
            </Form.Item>
          </div>
          {ACCOUNT_TRACKING_KEYS.map((key) => (
            <div className="track-row" key={key}>
              <Form.Item name={`on_${key}`} valuePropName="checked" noStyle>
                <Checkbox>{ACCOUNT_TRACKING_LABEL[key]}</Checkbox>
              </Form.Item>
              <Form.Item name={`lv_${key}`} noStyle>
                <Select disabled={!enabled[key]} style={{ width: 150 }} options={(Object.keys(TRACKING_LEVEL_LABEL) as TrackingLevel[]).map((l) => ({ value: l, label: TRACKING_LEVEL_LABEL[l] }))} />
              </Form.Item>
            </div>
          ))}
        </fieldset>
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
