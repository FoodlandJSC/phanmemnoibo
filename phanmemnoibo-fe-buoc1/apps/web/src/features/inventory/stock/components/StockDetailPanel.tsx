import type { ColDef } from 'ag-grid-community';
import type { StockDetail } from '@foodland/shared';
import { DetailGrid } from '@/shared/grid';
import { Tabs } from '@/shared/ui';
import { lotColumns, movementColumns, pendingColumns, purchaseColumns, quoteColumns, salesColumns, warehouseColumns } from '../config/columns';

const VIEW_COL_DEF = { filter: false, floatingFilter: false };
const NONE: never[] = [];
const rowId = (row: { id: string }) => row.id;

function Grid<T extends { id: string }>({ rows, columns, labelField, sumFields, averages }: { rows: T[]; columns: ColDef<T>[]; labelField: keyof T & string; sumFields?: (keyof T & string)[]; averages?: { field: keyof T & string; weight: keyof T & string }[] }) {
  return (
    <div className="stock-detail-grid">
      <DetailGrid<T> rows={rows} columns={columns} labelField={labelField} {...(sumFields ? { sumFields } : {})} {...(averages ? { averages } : {})} defaultColDef={VIEW_COL_DEF} getRowId={rowId} tooltipShowDelay={300} />
    </div>
  );
}

/** Mọi thông tin của mặt hàng đang chọn, thay cho việc mở nhiều báo cáo. */
export function StockDetailPanel({ detail, title }: { detail?: StockDetail; title: string }) {
  return (
    <Tabs
      size="small"
      className="item-info-tabs"
      tabBarExtraContent={<span className="stock-detail-title">{title}</span>}
      items={[
        {
          key: 'warehouses',
          label: 'Theo kho',
          children: <Grid rows={detail?.warehouses ?? NONE} columns={warehouseColumns} labelField="warehouseCode" sumFields={['quantity', 'waitingQuantity', 'value']} />,
        },
        {
          key: 'lots',
          label: 'Theo lô',
          children: <Grid rows={detail?.lots ?? NONE} columns={lotColumns} labelField="receiptNo" sumFields={['quantity', 'remaining', 'value']} />,
        },
        {
          key: 'movements',
          label: 'Thẻ kho',
          children: <Grid rows={detail?.movements ?? NONE} columns={movementColumns} labelField="docNo" sumFields={['inQuantity', 'outQuantity']} />,
        },
        {
          key: 'purchases',
          label: 'Đơn mua',
          children: (
            <Grid
              rows={detail?.purchases ?? NONE}
              columns={purchaseColumns}
              labelField="docNo"
              sumFields={['quantity', 'amount']}
              averages={[
                { field: 'costBeforeTax', weight: 'quantity' },
                { field: 'costTax', weight: 'quantity' },
                { field: 'costShipping', weight: 'quantity' },
                { field: 'cost', weight: 'quantity' },
              ]}
            />
          ),
        },
        { key: 'quotes', label: 'Báo giá khách', children: <Grid rows={detail?.quotes ?? NONE} columns={quoteColumns} labelField="quoteNo" /> },
        {
          key: 'sales',
          label: 'Đơn bán',
          children: <Grid rows={detail?.sales ?? NONE} columns={salesColumns} labelField="docNo" sumFields={['quantity', 'amount']} averages={[{ field: 'salePrice', weight: 'quantity' }]} />,
        },
        // Đang về và khách đặt là hai loại khác nhau nên không cộng số lượng.
        { key: 'pending', label: 'Đang về / Khách đặt', children: <Grid rows={detail?.pending ?? NONE} columns={pendingColumns} labelField="orderNo" /> },
      ]}
    />
  );
}
