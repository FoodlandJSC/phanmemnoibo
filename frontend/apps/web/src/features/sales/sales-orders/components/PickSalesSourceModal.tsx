import { useState } from 'react';
import type { ColDef } from 'ag-grid-community';
import type { ID, OpenSalesOrderLine, QuoteSourceLine } from '@foodland/shared';
import { customerLookupColumns, useCustomers } from '@/features/catalog/customers';
import { DataGrid } from '@/shared/grid';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import { Button, LookupSelect, Modal, PeriodFilterBar, useAppApi, type PeriodValue } from '@/shared/ui';
import { useOpenOrderLines, useQuoteLines } from '../hooks/useSalesOrders';

const MULTI_SELECT = { mode: 'multiRow', selectAll: 'filtered', enableClickSelection: true, enableSelectionWithoutKeys: true } as const;

const number = { type: 'rightAligned', valueFormatter: (p: { value: unknown }) => fmtNumber(p.value as number) };
const date = { width: 130, valueFormatter: (p: { value: unknown }) => fmtDate(p.value as string | null) };

/** Cột theo hộp "Chọn đơn đặt hàng" của MISA; từ "Mã hàng" trở đi là [GIẢ ĐỊNH] vì ảnh bị cắt. */
const orderColumns: ColDef<OpenSalesOrderLine>[] = [
  { field: 'orderDate', headerName: 'Ngày đơn hàng', ...date },
  { field: 'orderNo', headerName: 'Số đơn hàng', width: 120 },
  { field: 'statusLabel', headerName: 'Trạng thái', width: 130 },
  { field: 'customerCode', headerName: 'Mã khách hàng', width: 130 },
  { field: 'customerName', headerName: 'Khách hàng', width: 220 },
  { field: 'description', headerName: 'Diễn giải', width: 180 },
  { field: 'itemCode', headerName: 'Mã hàng', width: 140 },
  { field: 'itemName', headerName: 'Tên hàng', width: 220 },
  { field: 'unit', headerName: 'ĐVT', width: 80 },
  { field: 'quantity', headerName: 'Còn phải giao', width: 130, ...number },
  { field: 'unitPrice', headerName: 'Đơn giá', width: 110, ...number },
];
/** Cột theo hộp "Chọn báo giá"; từ "Mã hàng" trở đi là [GIẢ ĐỊNH]. */
const quoteColumns: ColDef<QuoteSourceLine>[] = [
  { field: 'quoteDate', headerName: 'Ngày báo giá', ...date },
  { field: 'quoteNo', headerName: 'Số báo giá', width: 120 },
  { field: 'validUntil', headerName: 'Hiệu lực đến', ...date },
  { field: 'description', headerName: 'Diễn giải', width: 180 },
  { field: 'currencyCode', headerName: 'Loại tiền', width: 100 },
  { field: 'itemCode', headerName: 'Mã hàng', width: 140 },
  { field: 'itemName', headerName: 'Tên hàng', width: 220 },
  { field: 'unit', headerName: 'ĐVT', width: 80 },
  { field: 'quantity', headerName: 'Số lượng', width: 110, ...number },
  { field: 'unitPrice', headerName: 'Đơn giá', width: 110, ...number },
];

export type SalesSourcePick =
  | { kind: 'order'; lines: OpenSalesOrderLine[] }
  | { kind: 'quote'; lines: QuoteSourceLine[] };

const customerId = (c: { id: ID }) => c.id;
const customerCode = (c: { code: string }) => c.code;

function initialPeriod(): PeriodValue {
  const [from, to] = getPeriodRange('monthToDate');
  return { period: 'monthToDate', from, to };
}

interface PickSalesSourceModalProps {
  kind: SalesSourcePick['kind'];
  /** Khách đang chọn trên chứng từ; để trống thì xem của mọi khách. */
  initialCustomerId?: string;
  onPick: (pick: SalesSourcePick) => void;
  onClose: () => void;
}

/** "Chọn báo giá" và "Chọn đơn đặt hàng" ở chứng từ bán: chọn từng dòng còn dùng được. */
export function PickSalesSourceModal({ kind, initialCustomerId, onPick, onClose }: PickSalesSourceModalProps) {
  const { message } = useAppApi();
  const customers = useCustomers();
  const orders = useOpenOrderLines();
  const quotes = useQuoteLines();
  const [customer, setCustomer] = useState<string | null>(initialCustomerId ?? null);
  const [period, setPeriod] = useState(initialPeriod);
  const [applied, setApplied] = useState(initialPeriod);
  const [picked, setPicked] = useState<(OpenSalesOrderLine | QuoteSourceLine)[]>([]);

  const from = applied.from.format(ISO_DATE);
  const to = applied.to.format(ISO_DATE);
  const inRange = (day: string) => day >= from && day <= to;
  const match = (row: { customerId: string }) => !customer || row.customerId === customer;
  const orderRows = (orders.data ?? []).filter((r) => inRange(r.orderDate) && match(r));
  const quoteRows = (quotes.data ?? []).filter((r) => inRange(r.quoteDate) && match(r));
  const isOrder = kind === 'order';

  const confirm = () => {
    if (new Set(picked.map((p) => p.customerId)).size > 1) {
      message.error('Một chứng từ bán chỉ của một khách hàng.');
      return;
    }
    onPick(isOrder ? { kind: 'order', lines: picked as OpenSalesOrderLine[] } : { kind: 'quote', lines: picked as QuoteSourceLine[] });
    onClose();
  };

  return (
    <Modal
      open
      title={isOrder ? 'Chọn đơn đặt hàng' : 'Chọn báo giá'}
      width="min(1100px, 95vw)"
      onCancel={onClose}
      footer={[
        <Button key="ok" type="primary" disabled={picked.length === 0} onClick={confirm}>
          Đồng ý
        </Button>,
        <Button key="cancel" onClick={onClose}>
          Hủy bỏ
        </Button>,
      ]}
    >
      <div className="source-pick-search">
        <label htmlFor="source-pick-customer">Khách hàng</label>
        <div style={{ width: 300 }}>
          <LookupSelect
            id="source-pick-customer"
            rows={customers.data ?? []}
            columns={customerLookupColumns}
            getValue={customerId}
            getLabel={customerCode}
            value={customer}
            onChange={setCustomer}
          />
        </div>
      </div>
      <PeriodFilterBar
        value={period}
        onChange={setPeriod}
        onFetch={() => setApplied(period)}
        loading={isOrder ? orders.isFetching : quotes.isFetching}
      />
      <div className="group-picker">
        {isOrder ? (
          <DataGrid<OpenSalesOrderLine>
            key="order"
            rowData={orderRows}
            columnDefs={orderColumns}
            loading={orders.isFetching}
            getRowId={(p) => p.data.id}
            rowSelection={MULTI_SELECT}
            onSelectionChanged={(e) => setPicked(e.api.getSelectedRows())}
            onRowDataUpdated={(e) => setPicked(e.api.getSelectedRows())}
          />
        ) : (
          <DataGrid<QuoteSourceLine>
            key="quote"
            rowData={quoteRows}
            columnDefs={quoteColumns}
            loading={quotes.isFetching}
            getRowId={(p) => p.data.id}
            rowSelection={MULTI_SELECT}
            onSelectionChanged={(e) => setPicked(e.api.getSelectedRows())}
            onRowDataUpdated={(e) => setPicked(e.api.getSelectedRows())}
          />
        )}
      </div>
      <div className="picker-note">
        {isOrder
          ? 'Chỉ hiện phần còn phải giao của đơn chưa hoàn thành, chưa hủy. Dòng lập từ đơn thì số đã giao của đơn tự tăng khi cất chứng từ bán.'
          : 'Lấy số lượng và đơn giá trên báo giá; báo giá hết hạn vẫn lấy được.'}
      </div>
    </Modal>
  );
}

