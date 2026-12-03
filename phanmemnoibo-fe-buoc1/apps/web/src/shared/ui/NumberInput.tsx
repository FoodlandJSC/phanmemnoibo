import { InputNumber, type InputNumberProps } from 'antd';

const format = (value: number | string | undefined) => {
  if (value === undefined || value === null || value === '') return '';
  const [whole = '', fraction] = String(value).split('.');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (fraction ? `,${fraction}` : '');
};

/** Ô số kiểu Việt Nam: chấm ngăn hàng nghìn, phẩy thập phân. Định dạng lại khi rời ô. */
export function NumberInput(props: Omit<InputNumberProps<number>, 'formatter' | 'parser'>) {
  return (
    <InputNumber<number>
      min={0}
      controls={false}
      style={{ width: '100%' }}
      {...props}
      formatter={(value, info) => (info.userTyping ? info.input : format(value))}
      parser={(text) => Number((text ?? '').replace(/\./g, '').replace(',', '.'))}
    />
  );
}
