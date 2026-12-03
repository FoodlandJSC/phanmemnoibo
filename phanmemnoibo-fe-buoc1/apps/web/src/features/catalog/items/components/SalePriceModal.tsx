import { useState } from 'react';
import type { ItemInput } from '@foodland/shared';
import { Modal, NumberInput, type FormInstance } from '@/shared/ui';

const FIELDS = [
  ['salePrice1', 'Đơn giá bán 1'],
  ['salePrice2', 'Đơn giá bán 2'],
  ['salePrice3', 'Đơn giá bán 3'],
  ['fixedSalePrice', 'Đơn giá cố định'],
] as const;

type Prices = Pick<ItemInput, (typeof FIELDS)[number][0]>;

/** Hộp "Nhập đơn giá bán", theo ảnh MISA. */
export function SalePriceModal({ form, onClose }: { form: FormInstance<ItemInput>; onClose: () => void }) {
  const [prices, setPrices] = useState<Prices>(() => form.getFieldsValue(true) as ItemInput);

  return (
    <Modal
      open
      title="Nhập đơn giá bán"
      width={360}
      okText="Đồng ý"
      cancelText="Hủy bỏ"
      onCancel={onClose}
      onOk={() => {
        const { salePrice1, salePrice2, salePrice3, fixedSalePrice } = prices;
        form.setFieldsValue({ salePrice1, salePrice2, salePrice3, fixedSalePrice });
        onClose();
      }}
    >
      {FIELDS.map(([name, label]) => (
        <label key={name} className="price-row">
          <span>{label}</span>
          <NumberInput value={prices[name]} onChange={(value) => setPrices((p) => ({ ...p, [name]: value ?? 0 }))} />
        </label>
      ))}
    </Modal>
  );
}
