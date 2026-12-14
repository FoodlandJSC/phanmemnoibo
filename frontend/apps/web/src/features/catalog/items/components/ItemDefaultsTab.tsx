import { useState } from 'react';
import { EllipsisOutlined } from '@ant-design/icons';
import type { ItemInput, ItemRow, PurchasePrice } from '@foodland/shared';
import { useWarehouses } from '@/features/catalog/warehouses';
import {
  AutoComplete,
  Button,
  Checkbox,
  Col,
  Form,
  Input,
  NumberInput,
  Row,
  Select,
  Space,
  type FormInstance,
} from '@/shared/ui';
import { fmtNumber } from '@/shared/lib/format';
import { ACCOUNT_OPTIONS, VAT_OPTIONS } from '../config/options';
import { PurchasePriceModal } from './PurchasePriceModal';
import { SalePriceModal } from './SalePriceModal';

interface ItemDefaultsTabProps {
  form: FormInstance<ItemInput>;
  /** Đơn giá mua gần nhất, do chứng từ mua tính ra. */
  lastPurchasePrice: number;
  lastPurchase: ItemRow['lastPurchase'];
  mainUnit: string;
  /** ĐVT chính và đơn vị chuyển đổi. */
  units: string[];
  otherPurchasePrices: PurchasePrice[];
  onOtherPurchasePricesChange: (prices: PurchasePrice[]) => void;
}

/** Tab "1. Ngầm định": tài khoản, kho, giá và thuế suất mặc định. */
export function ItemDefaultsTab({
  form,
  lastPurchasePrice,
  lastPurchase,
  mainUnit,
  units,
  otherPurchasePrices,
  onOtherPurchasePricesChange,
}: ItemDefaultsTabProps) {
  const warehouses = useWarehouses();
  const [editingPrices, setEditingPrices] = useState(false);
  const [purchaseDialog, setPurchaseDialog] = useState<'fixed' | 'last' | null>(null);

  const account = (name: keyof ItemInput, label: string, options: { value: string }[]) => (
    <Form.Item name={name} label={label}>
      <AutoComplete options={options} />
    </Form.Item>
  );
  const more = (onClick: () => void, title: string) => (
    <Button icon={<EllipsisOutlined />} onClick={onClick} title={title} />
  );

  return (
    <>
      <Row gutter={16}>
        <Col span={12}>
          <Form.Item name="warehouseCode" label="Kho ngầm định">
            <Select
              allowClear
              options={(warehouses.data ?? []).map((w) => ({ value: w.code, label: `${w.code} - ${w.name}` }))}
            />
          </Form.Item>
          {account('inventoryAccount', 'Tài khoản kho', ACCOUNT_OPTIONS.inventory)}
          {account('revenueAccount', 'TK doanh thu', ACCOUNT_OPTIONS.revenue)}
          {account('discountAccount', 'TK chiết khấu', ACCOUNT_OPTIONS.discount)}
          {account('allowanceAccount', 'TK giảm giá', ACCOUNT_OPTIONS.allowance)}
          {account('returnAccount', 'TK trả lại', ACCOUNT_OPTIONS.returns)}
          {account('expenseAccount', 'TK chi phí', ACCOUNT_OPTIONS.expense)}
          <Form.Item name="purchaseDiscountRate" label="Tỷ lệ CKMH (%)">
            <NumberInput max={100} />
          </Form.Item>
        </Col>
        <Col span={12} className="item-prices">
          <Form.Item label="Đơn giá mua cố định">
            <Space.Compact block>
              <Form.Item name="purchasePrice" noStyle>
                <NumberInput aria-label="Đơn giá mua cố định" />
              </Form.Item>
              {more(() => setPurchaseDialog('fixed'), 'Danh sách đơn giá mua cố định')}
            </Space.Compact>
          </Form.Item>
          <Form.Item
            label="Đơn giá mua gần nhất"
            extra={
              lastPurchase &&
              `Thuế ${fmtNumber(lastPurchase.costTax)} · Phí vận chuyển ${fmtNumber(lastPurchase.costShipping)} · Giá nhập ${fmtNumber(lastPurchase.cost)}`
            }
          >
            <Space.Compact block>
              <Input disabled value={lastPurchasePrice.toLocaleString('vi-VN')} style={{ textAlign: 'right' }} />
              {more(() => setPurchaseDialog('last'), 'Danh sách đơn giá mua gần nhất')}
            </Space.Compact>
          </Form.Item>
          <Form.Item label="Đơn giá bán">
            <Space.Compact block>
              <Form.Item name="salePrice1" noStyle>
                <NumberInput aria-label="Đơn giá bán" />
              </Form.Item>
              {more(() => setEditingPrices(true), 'Đơn giá bán 1, 2, 3, cố định')}
            </Space.Compact>
          </Form.Item>
          <Form.Item name="priceIncludesTax" valuePropName="checked" label=" ">
            <Checkbox>Giá bán là đơn giá sau thuế</Checkbox>
          </Form.Item>
          <Form.Item name="vatRate" label="Thuế suất GTGT (%)">
            <Select allowClear options={VAT_OPTIONS} />
          </Form.Item>
          <Form.Item name="importTaxRate" label="Thuế suất thuế NK (%)">
            <NumberInput />
          </Form.Item>
          <Form.Item name="exportTaxRate" label="Thuế suất thuế XK (%)">
            <NumberInput />
          </Form.Item>
          <Form.Item name="exciseGroup" label="Nhóm HHDV chịu thuế TTĐB">
            {/* Chưa có danh mục nhóm chịu thuế tiêu thụ đặc biệt. */}
            <Select options={[]} notFoundContent="Chưa có danh mục" />
          </Form.Item>
        </Col>
      </Row>

      {editingPrices && <SalePriceModal form={form} onClose={() => setEditingPrices(false)} />}
      {purchaseDialog === 'fixed' && (
        <PurchasePriceModal
          title="Danh sách đơn giá mua cố định"
          mainUnit={mainUnit}
          units={units}
          mainPrice={(form.getFieldValue('purchasePrice') as number | null) ?? 0}
          otherPrices={otherPurchasePrices}
          onSave={(mainPrice, otherPrices) => {
            form.setFieldsValue({ purchasePrice: mainPrice });
            onOtherPurchasePricesChange(otherPrices);
          }}
          onClose={() => setPurchaseDialog(null)}
        />
      )}
      {/* [GIẢ ĐỊNH] Giá mua gần nhất do chứng từ mua tính ra (SQL v9 không lưu) nên chỉ xem. */}
      {purchaseDialog === 'last' && (
        <PurchasePriceModal
          title="Danh sách đơn giá mua gần nhất"
          mainUnit={mainUnit}
          units={units}
          mainPrice={lastPurchasePrice}
          otherPrices={[]}
          onClose={() => setPurchaseDialog(null)}
        />
      )}
    </>
  );
}
