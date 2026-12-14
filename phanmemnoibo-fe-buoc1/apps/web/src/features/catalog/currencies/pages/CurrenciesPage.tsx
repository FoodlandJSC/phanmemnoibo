import { useState } from 'react';
import { PercentageOutlined, SortAscendingOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import { rateAt, type Currency } from '@foodland/shared';
import { FlatCatalogPage } from '@/shared/catalog';
import dayjs from '@/shared/lib/dayjs';
import { fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { useAppApi } from '@/shared/ui';
import { CurrencyFormModal } from '../components/CurrencyFormModal';
import { currencyHooks } from '../hooks/currencyHooks';

const NONE: Currency[] = [];
const rate = (headerName: string, pick: 'buy' | 'sell'): ColDef<Currency> => ({
  colId: pick,
  headerName,
  width: 150,
  type: 'rightAligned',
  valueGetter: (p) => (p.data?.rates ? (rateAt(p.data, dayjs().format(ISO_DATE))?.[pick] ?? null) : null),
  valueFormatter: (p) => fmtNumber(p.value as number | null),
});
const columns: ColDef<Currency>[] = [
  { field: 'code', headerName: 'Mã loại tiền', width: 160 },
  { field: 'name', headerName: 'Tên loại tiền', flex: 1, minWidth: 300 },
  rate('Tỷ giá mua', 'buy'),
  rate('Tỷ giá bán', 'sell'),
];
const nameOf = (row: Currency) => row.code;

/** Danh mục Loại tiền. Chứng từ hiện vẫn chỉ nhận VND. */
export function CurrenciesPage() {
  const { message } = useAppApi();
  const list = currencyHooks.useList();
  const { mutateAsync: remove } = currencyHooks.useRemove();
  const { mutateAsync: setActive } = currencyHooks.useSetActive();
  const [rating, setRating] = useState<Currency | null>(null);

  return (
    <>
      <FlatCatalogPage<Currency>
        title="Loại tiền"
        noun="loại tiền"
        exportName="loai-tien"
        rows={list.data ?? NONE}
        loading={list.isFetching}
        columns={columns}
        nameOf={nameOf}
        onReload={() => void list.refetch()}
        onRemove={remove}
        onSetActive={(id, isActive) => setActive({ id, isActive })}
        renderForm={({ mode, source }, close) => <CurrencyFormModal mode={mode} source={source} onClose={close} />}
        extraActions={(selected) => [
          // [GIẢ ĐỊNH] Chưa có ảnh: mở thẳng tab Tỷ giá của loại tiền đang chọn.
          { key: 'rates', label: 'Thiết lập tỷ giá', icon: <PercentageOutlined />, disabled: !selected, onClick: () => selected && setRating(selected) },
          { key: 'sort', label: 'Sắp xếp', icon: <SortAscendingOutlined />, onClick: () => message.info('Chức năng này chưa làm ở bước đầu.') },
        ]}
      />
      {rating && <CurrencyFormModal mode="edit" source={rating} initialTab="rates" onClose={() => setRating(null)} />}
    </>
  );
}
