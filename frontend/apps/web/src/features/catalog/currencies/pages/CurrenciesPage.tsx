import { useMemo, useState } from 'react';
import { PercentageOutlined, SortAscendingOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import { rateAt, type Currency } from '@foodland/shared';
import { FlatCatalogPage } from '@/shared/catalog';
import dayjs from '@/shared/lib/dayjs';
import { fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { Modal, Radio } from '@/shared/ui';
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

type SortKey = 'code' | 'name' | 'buy' | 'sell';
const SORT_FIELDS: { value: SortKey; label: string }[] = [
  { value: 'code', label: 'Mã loại tiền' },
  { value: 'name', label: 'Tên loại tiền' },
  { value: 'buy', label: 'Tỷ giá mua' },
  { value: 'sell', label: 'Tỷ giá bán' },
];

/** "Sắp xếp": đổi thứ tự hiển thị của danh sách (chỉ trên màn hình này). */
function sortCurrencies(rows: Currency[], by: SortKey, dir: 'asc' | 'desc'): Currency[] {
  const today = dayjs().format(ISO_DATE);
  const value = (c: Currency) => (by === 'buy' || by === 'sell' ? (rateAt(c, today)?.[by] ?? 0) : c[by]);
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    return sign * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'vi'));
  });
}

/** Danh mục Loại tiền. Chứng từ hiện vẫn chỉ nhận VND. */
export function CurrenciesPage() {
  const list = currencyHooks.useList();
  const { mutateAsync: remove } = currencyHooks.useRemove();
  const { mutateAsync: setActive } = currencyHooks.useSetActive();
  const [rating, setRating] = useState<Currency | null>(null);
  const [sorting, setSorting] = useState(false);
  const [order, setOrder] = useState<{ by: SortKey; dir: 'asc' | 'desc' }>({ by: 'code', dir: 'asc' });
  const [draft, setDraft] = useState(order);
  const rows = useMemo(() => sortCurrencies(list.data ?? NONE, order.by, order.dir), [list.data, order]);

  return (
    <>
      <FlatCatalogPage<Currency>
        title="Loại tiền"
        noun="loại tiền"
        exportName="loai-tien"
        rows={rows}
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
          { key: 'sort', label: 'Sắp xếp', icon: <SortAscendingOutlined />, onClick: () => (setDraft(order), setSorting(true)) },
        ]}
      />
      <Modal
        open={sorting}
        title="Sắp xếp loại tiền"
        width={420}
        okText="Đồng ý"
        cancelText="Hủy bỏ"
        onCancel={() => setSorting(false)}
        onOk={() => {
          setOrder(draft);
          setSorting(false);
        }}
      >
        <div className="sort-box">
          <label>Sắp xếp theo</label>
          <Radio.Group value={draft.by} onChange={(e) => setDraft({ ...draft, by: e.target.value as SortKey })} options={SORT_FIELDS} />
          <label>Thứ tự</label>
          <Radio.Group
            value={draft.dir}
            onChange={(e) => setDraft({ ...draft, dir: e.target.value as 'asc' | 'desc' })}
            options={[
              { value: 'asc', label: 'Tăng dần' },
              { value: 'desc', label: 'Giảm dần' },
            ]}
          />
        </div>
      </Modal>
      {rating && <CurrencyFormModal mode="edit" source={rating} initialTab="rates" onClose={() => setRating(null)} />}
    </>
  );
}
