import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { PlusOutlined, SearchOutlined } from '@ant-design/icons';
import type { CustomCellEditorProps } from 'ag-grid-react';
import type { ItemRow } from '@foodland/shared';
import { fmtNumber } from '@/shared/lib/format';
import { toSlug } from '@/shared/lib/slug';

/** Chỉ vẽ chừng này dòng; gõ thêm để thu hẹp. */
const MAX_ROWS = 100;

export type ItemLookupEditorProps = CustomCellEditorProps<{ id: string }, string> & {
  items: ItemRow[];
  /** Chỉ chứng từ bán hàng được xem các giá bán. */
  showPrices?: boolean;
  /** "+" hoặc F9: thêm nhanh vật tư cho dòng này. */
  onAddItem?: (lineId: string) => void;
};

/** Ô chọn mã hàng kiểu MISA: bảng mã, tên, số lượng tồn; bán hàng có thêm các giá bán. */
export function ItemLookupEditor({ value, onValueChange, stopEditing, items, showPrices, onAddItem, data }: ItemLookupEditorProps) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(() => Math.max(items.findIndex((i) => i.code === value), 0));
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  const rows = useMemo(() => {
    const needle = toSlug(query);
    const found = needle ? items.filter((i) => toSlug(`${i.code} ${i.name}`).includes(needle)) : items;
    return found.slice(0, MAX_ROWS);
  }, [items, query]);

  useEffect(() => {
    // Chờ lưới đặt xong vị trí hộp rồi mới đưa con trỏ vào ô tìm.
    const timer = setTimeout(() => input.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    list.current?.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const pick = (item: ItemRow | undefined) => {
    if (!item) return;
    onValueChange(item.code);
    // Đợi lưới nhận giá trị mới rồi mới đóng ô.
    setTimeout(() => stopEditing(), 0);
  };
  const add = () => {
    if (!data) return;
    stopEditing();
    onAddItem?.(data.id);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const moves: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
    if (event.key in moves) {
      setActive((current) => Math.min(Math.max(current + moves[event.key]!, 0), rows.length - 1));
    } else if (event.key === 'Enter') {
      pick(rows[active]);
    } else if (event.key === 'F9' && onAddItem) {
      add();
    } else if (event.key === 'F3') {
      input.current?.select();
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div className={showPrices ? 'item-lookup' : 'item-lookup narrow'} onKeyDown={onKeyDown}>
      <div className="item-lookup-search">
        <input
          ref={input}
          value={query}
          placeholder="Tìm theo mã hoặc tên hàng"
          aria-label="Tìm vật tư hàng hóa"
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
        />
        {onAddItem && (
          <button type="button" title="Thêm nhanh (F9)" onClick={add}>
            <PlusOutlined />
          </button>
        )}
        <button type="button" title="Tìm nhanh (F3)" onClick={() => input.current?.select()}>
          <SearchOutlined />
        </button>
      </div>
      <div className="item-lookup-list" ref={list}>
        <table>
          <thead>
            <tr>
              <th>Mã hàng</th>
              <th>Tên hàng</th>
              <th className="num">Số lượng tồn</th>
              {showPrices && (
                <>
                  <th className="num">Giá bán 1</th>
                  <th className="num">Giá bán 2</th>
                  <th className="num">Giá bán 3</th>
                  <th className="num">Giá bán cố định</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((item, index) => (
              <tr key={item.id} className={index === active ? 'active' : undefined} onClick={() => pick(item)}>
                <td>{item.code}</td>
                <td>{item.name}</td>
                <td className="num">{item.type === 'service' ? '' : fmtNumber(item.stockQuantity)}</td>
                {showPrices && (
                  <>
                    <td className="num">{fmtNumber(item.salePrice1)}</td>
                    <td className="num">{fmtNumber(item.salePrice2)}</td>
                    <td className="num">{fmtNumber(item.salePrice3)}</td>
                    <td className="num">{fmtNumber(item.fixedSalePrice)}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <div className="item-lookup-empty">Không tìm thấy mặt hàng.</div>}
      </div>
    </div>
  );
}
