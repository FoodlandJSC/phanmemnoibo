import { useEffect, useState } from 'react';
import { CloseCircleOutlined, FileAddOutlined, PlusOutlined, SaveOutlined } from '@ant-design/icons';
import { createEmptyItem, type ItemInput, type ItemRow } from '@foodland/shared';
import { UnitFormModal, useUnits } from '@/features/catalog/units';
import {
  AutoComplete,
  Button,
  Col,
  Form,
  Input,
  Modal,
  NumberInput,
  Row,
  Select,
  Space,
  Tabs,
  useAppApi,
  SaveButton,
} from '@/shared/ui';
import { itemsApi } from '../api/itemsApi';
import { TYPE_OPTIONS, WARRANTY_OPTIONS } from '../config/options';
import { toInput } from '../config/toInput';
import { useSaveItem, useItemImage } from '../hooks/useItems';
import { ItemCategoryField } from './ItemCategoryField';
import { ItemDefaultsTab } from './ItemDefaultsTab';
import { ItemDiscountTab } from './ItemDiscountTab';
import { ItemFeatureTab } from './ItemFeatureTab';
import { ItemSpecTab } from './ItemSpecTab';
import { ItemUnitsTab } from './ItemUnitsTab';
import { withAccess } from '@/shared/ui';

export type ItemFormMode = 'create' | 'edit' | 'copy';

const TITLE: Record<ItemFormMode, string> = {
  create: 'Thêm Vật tư, hàng hóa, dịch vụ',
  copy: 'Thêm Vật tư, hàng hóa, dịch vụ (nhân bản)',
  edit: 'Sửa Vật tư, hàng hóa, dịch vụ',
};

interface ItemFormModalProps {
  mode: ItemFormMode;
  /** Vật tư đang sửa hoặc được nhân bản. */
  source?: ItemRow;
  onClose: () => void;
  /** Thêm nhanh từ chứng từ: nhận mã vật tư vừa lưu. */
  onSaved?: (code: string) => void;
}

function ItemFormModalView({ mode, source, onClose, onSaved }: ItemFormModalProps) {
  // "Cất & Thêm" dựng lại form trống bằng cách đổi key.
  const [round, setRound] = useState(0);
  const first = round === 0;
  const currentMode = first ? mode : 'create';

  return (
    <Modal open title={TITLE[currentMode]} width={860} footer={null} maskClosable={false} onCancel={onClose} style={{ top: 16 }}>
      <ItemForm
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

export const ItemFormModal = withAccess(['items'], ItemFormModalView);

function ItemForm({ mode, source, onClose, onSaved, onSaveAndNew }: ItemFormModalProps & { onSaveAndNew: () => void }) {
  const { message } = useAppApi();
  const [form] = Form.useForm<ItemInput>();
  const save = useSaveItem();
  const units = useUnits();
  const [addingUnit, setAddingUnit] = useState(false);

  const [initial] = useState<ItemInput>(() => {
    if (!source) return createEmptyItem();
    const input = toInput(source);
    return mode === 'copy' ? { ...input, code: '' } : input;
  });
  const [otherPurchasePrices, setOtherPurchasePrices] = useState(initial.otherPurchasePrices);
  const [discountTiers, setDiscountTiers] = useState(initial.discountTiers);
  const [unitConversions, setUnitConversions] = useState(initial.unitConversions);
  const [specCodes, setSpecCodes] = useState(initial.specCodes);
  // `undefined` = chưa đụng tới ảnh: hiện ảnh đang lưu, khi sửa thì không gửi lại.
  const [image, setImage] = useState<string>();
  const stored = useItemImage(source?.hasImage ? source.id : undefined);

  useEffect(() => {
    if (mode === 'edit') return;
    void itemsApi.nextCode().then((code) => form.setFieldsValue({ code }));
  }, [mode, form]);

  const mainUnit = Form.useWatch('unit', form) ?? initial.unit;
  const itemType = Form.useWatch('type', form) ?? initial.type;
  const hasDiscount = Form.useWatch('hasDiscount', form) ?? initial.hasDiscount;
  const trackSpec = Form.useWatch('trackSpec', form) ?? initial.trackSpec;
  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');
  // Đơn vị đã ngừng theo dõi không còn trong ô chọn, trừ đơn vị vật tư đang dùng.
  const unitNames = (units.data ?? []).filter((u) => u.isActive || u.name === mainUnit).map((u) => u.name);

  const submit = async (andNew: boolean) => {
    try {
      await form.validateFields();
    } catch {
      return;
    }
    const values = form.getFieldsValue(true) as ItemInput;
    const input: ItemInput = {
      ...initial,
      ...values,
      code: values.code.trim(),
      name: values.name.trim(),
      unit: values.unit ?? '',
      warehouseCode: values.warehouseCode ?? null,
      vatRate: values.vatRate ?? null,
      otherPurchasePrices,
      discountTiers: discountTiers.filter((t) => t.fromQuantity !== null || t.rate !== null),
      unitConversions: unitConversions.filter((c) => c.unit),
      specCodes,
    };
    try {
      // Nhân bản phải mang theo ảnh của vật tư nguồn.
      input.image = image ?? (mode === 'edit' ? undefined : source?.hasImage ? await itemsApi.image(source.id) : '');
      await save.mutateAsync({ id: mode === 'edit' ? source?.id : undefined, input });
      message.success('Đã lưu vật tư hàng hóa.');
      onSaved?.(input.code);
      if (andNew) onSaveAndNew();
      else onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được.');
    }
  };

  const tab = (key: string, label: string, children: React.ReactNode) => ({
    key,
    label,
    children: <div className="item-tab">{children}</div>,
    forceRender: true,
  });

  return (
    <Form<ItemInput>
      form={form}
      size="small"
      labelAlign="left"
      colon={false}
      labelCol={{ flex: '132px' }}
      wrapperCol={{ flex: 1 }}
      className="doc-form"
      initialValues={initial}
    >
      <div className="form-section">Thông tin chung</div>
      <Row gutter={16}>
        <Col span={10}>
          <Form.Item name="code" label="Mã" rules={[{ required: true, whitespace: true, message: 'Nhập mã' }]}>
            <Input />
          </Form.Item>
        </Col>
        <Col span={14}>
          <Form.Item name="name" label="Tên" rules={[{ required: true, whitespace: true, message: 'Nhập tên' }]}>
            <Input />
          </Form.Item>
        </Col>
        <Col span={10}>
          <Form.Item name="type" label="Tính chất" rules={[{ required: true, message: 'Tính chất không được bỏ trống' }]}>
            <Select options={TYPE_OPTIONS} />
          </Form.Item>
        </Col>
        <Col span={14}>
          <Form.Item
            name="categoryCodes"
            label="Nhóm VTHH"
            rules={
              itemType === 'goods' || itemType === 'product'
                ? [{ required: true, type: 'array', min: 1, message: 'Chọn nhóm VTHH' }]
                : undefined
            }
          >
            <ItemCategoryField />
          </Form.Item>
        </Col>
        <Col span={24}>
          <Form.Item name="description" label="Mô tả">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Col>
        <Col span={10}>
          <Form.Item label="ĐVT chính" required>
            <Space.Compact block>
              <Form.Item name="unit" noStyle rules={[{ required: true, message: 'Chọn đơn vị tính chính' }]}>
                <Select
                  allowClear
                  showSearch
                  aria-label="ĐVT chính"
                  options={unitNames.map((value) => ({ value, label: value }))}
                  style={{ width: '100%' }}
                />
              </Form.Item>
              <Button icon={<PlusOutlined />} title="Thêm đơn vị tính" onClick={() => setAddingUnit(true)} />
            </Space.Compact>
          </Form.Item>
        </Col>
        <Col span={14} />
        <Col span={10}>
          <Form.Item name="warrantyPeriod" label="Thời hạn BH">
            <AutoComplete options={WARRANTY_OPTIONS} />
          </Form.Item>
        </Col>
        <Col span={14}>
          <Form.Item name="minStock" label="Số lượng tồn tối thiểu" labelCol={{ flex: '150px' }}>
            <NumberInput />
          </Form.Item>
        </Col>
        <Col span={24}>
          <Form.Item name="origin" label="Nguồn gốc">
            <Input />
          </Form.Item>
        </Col>
        <Col span={24}>
          <Form.Item name="purchaseDescription" label="Diễn giải khi mua">
            <Input />
          </Form.Item>
        </Col>
        <Col span={24}>
          <Form.Item name="saleDescription" label="Diễn giải khi bán">
            <Input />
          </Form.Item>
        </Col>
      </Row>

      <Tabs
        size="small"
        items={[
          tab(
            'defaults',
            '1. Ngầm định',
            <ItemDefaultsTab
              form={form}
              lastPurchasePrice={mode === 'edit' ? (source?.lastPurchasePrice ?? 0) : 0}
              lastPurchase={mode === 'edit' ? (source?.lastPurchase ?? null) : null}
              mainUnit={mainUnit ?? ''}
              units={[mainUnit ?? '', ...unitConversions.map((c) => c.unit)].filter(Boolean)}
              otherPurchasePrices={otherPurchasePrices}
              onOtherPurchasePricesChange={setOtherPurchasePrices}
            />,
          ),
          tab('discount', '2. Chiết khấu', <ItemDiscountTab enabled={hasDiscount} tiers={discountTiers} onChange={setDiscountTiers} />),
          tab('units', '3. Đơn vị chuyển đổi', <ItemUnitsTab unitNames={unitNames} mainUnit={mainUnit ?? ''} rows={unitConversions} onChange={setUnitConversions} />),
          tab('spec', '4. Mã quy cách', <ItemSpecTab enabled={trackSpec} rows={specCodes} onChange={setSpecCodes} onNotReady={notReady} />),
          tab('features', '5. Đặc tính, hình ảnh', <ItemFeatureTab image={image ?? stored.data ?? ''} onImageChange={setImage} />),
        ]}
      />

      {addingUnit && (
        <UnitFormModal
          mode="create"
          onClose={() => setAddingUnit(false)}
          onSaved={(unit) => form.setFieldsValue({ unit: unit.name })}
        />
      )}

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
