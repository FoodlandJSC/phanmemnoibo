import { useState } from 'react';
import { SearchOutlined } from '@ant-design/icons';
import type { OpenSalesOrderLine, QuoteSourceLine } from '@foodland/shared';
import { fmtDate } from '@/shared/lib/format';
import { Button, LookupSelect, Select, useAppApi, type LookupColumn } from '@/shared/ui';
import { useOpenOrderLines, useQuoteLines } from '../hooks/useSalesOrders';
import { PickSalesSourceModal, type SalesSourcePick } from './PickSalesSourceModal';

/** Các nguồn lập chứng từ bán trong MISA. Mới làm báo giá và đơn đặt hàng. */
const SOURCES = [
  { value: 'quote', label: 'Lập từ Báo giá' },
  { value: 'order', label: 'Lập từ Đơn đặt hàng' },
  { value: 'contract', label: 'Lập từ Hợp đồng bán' },
  { value: 'issue', label: 'Lập từ Phiếu xuất' },
  { value: 'invoice', label: 'Lập từ Hóa đơn' },
  { value: 'purchase', label: 'Lập từ Mua hàng' },
  { value: 'transfer', label: 'Lập từ Chuyển kho' },
];
type Source = (typeof SOURCES)[number]['value'];

interface Header {
  id: string;
  no: string;
  date: string;
  customerName: string;
  customerId: string;
}
const columnsOf = (noTitle: string, dateTitle: string): LookupColumn<Header>[] => [
  { title: noTitle, width: 130, render: (h) => h.no },
  { title: dateTitle, width: 120, render: (h) => fmtDate(h.date) },
  { title: 'Khách hàng', width: 280, render: (h) => h.customerName },
];
const QUOTE_COLUMNS = columnsOf('Số báo giá', 'Ngày báo giá');
const ORDER_COLUMNS = columnsOf('Số đơn hàng', 'Ngày đơn hàng');
const getId = (h: Header) => h.id;
const getNo = (h: Header) => h.no;

const unique = (headers: Header[]) => [...new Map(headers.map((h) => [h.id, h])).values()];

interface SalesSourceLookupProps {
  disabled: boolean;
  /** Khách đang chọn trên chứng từ; có thì danh sách chỉ còn của khách đó. */
  customerId?: string;
  /** Số đơn hoặc báo giá mà chứng từ đã lập từ đó (theo liên kết thật), để mở lại vẫn thấy nguồn. */
  linked?: { kind: 'quote' | 'order'; nos: string[] };
  onPick: (pick: SalesSourcePick) => void;
}

/**
 * Ô "Lập từ ..." ở đầu chứng từ bán, theo ảnh MISA: chọn nguồn, gõ hoặc chọn số, hoặc bấm kính lúp để
 * mở hộp chọn từng dòng. Nguồn chưa làm báo "chưa làm" và để danh sách trống.
 */
export function SalesSourceLookup({ disabled, customerId, linked, onPick }: SalesSourceLookupProps) {
  const { message } = useAppApi();
  const [source, setSource] = useState<Source>(linked?.kind ?? 'quote');
  const [dialog, setDialog] = useState(false);
  const quotes = useQuoteLines(!disabled);
  const orders = useOpenOrderLines(!disabled);

  const quoteHeaders = unique(
    (quotes.data ?? []).map((l) => ({ id: l.quoteId, no: l.quoteNo, date: l.quoteDate, customerName: l.customerName, customerId: l.customerId })),
  );
  const orderHeaders = unique(
    (orders.data ?? []).map((l) => ({ id: l.orderId, no: l.orderNo, date: l.orderDate, customerName: l.customerName, customerId: l.customerId })),
  );
  const supported = source === 'quote' || source === 'order';
  const headers = (source === 'quote' ? quoteHeaders : source === 'order' ? orderHeaders : []).filter(
    (h) => !customerId || h.customerId === customerId,
  );

  const pickHeader = (id: string | null) => {
    if (source === 'quote') {
      const lines: QuoteSourceLine[] = (quotes.data ?? []).filter((l) => l.quoteId === id);
      if (lines.length > 0) onPick({ kind: 'quote', lines });
    } else if (source === 'order') {
      const lines: OpenSalesOrderLine[] = (orders.data ?? []).filter((l) => l.orderId === id);
      if (lines.length > 0) onPick({ kind: 'order', lines });
    }
  };

  const changeSource = (next: Source) => {
    setSource(next);
    if (next !== 'quote' && next !== 'order') message.info('Nguồn này chưa làm ở bước đầu.');
  };

  return (
    <div className="source-lookup">
      <Select size="small" style={{ width: 190 }} value={source} options={SOURCES} disabled={disabled} onChange={changeSource} />
      <LookupSelect<Header>
        rows={headers}
        columns={source === 'order' ? ORDER_COLUMNS : QUOTE_COLUMNS}
        getValue={getId}
        getLabel={getNo}
        value={null}
        placeholder={source === 'order' ? 'Nhập số đơn hàng' : 'Nhập số báo giá'}
        loading={quotes.isFetching || orders.isFetching}
        disabled={disabled || !supported}
        onChange={pickHeader}
      />
      {linked && linked.nos.length > 0 && (
        <span className="source-linked" title="Chứng từ nguồn đã lập">
          {linked.nos.join(', ')}
        </span>
      )}
      <Button
        size="small"
        icon={<SearchOutlined />}
        title="Chọn từng dòng"
        disabled={disabled || !supported}
        onClick={() => setDialog(true)}
      />
      {dialog && (source === 'quote' || source === 'order') && (
        <PickSalesSourceModal kind={source} initialCustomerId={customerId} onPick={onPick} onClose={() => setDialog(false)} />
      )}
    </div>
  );
}
