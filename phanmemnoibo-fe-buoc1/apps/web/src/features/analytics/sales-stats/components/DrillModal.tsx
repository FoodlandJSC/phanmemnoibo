import { useMemo } from 'react';
import type { ColDef } from 'ag-grid-community';
import { COMPARE_LABELS, comparisonRange, type CustomerStat, type ItemStat, type OrderStat, type SalesAnalyticsParams } from '@foodland/shared';
import { DetailGrid } from '@/shared/grid';
import { fmtDate } from '@/shared/lib/format';
import { Modal, Spin, Tabs } from '@/shared/ui';
import { customerColumns, itemColumns, orderColumns, withoutProfit } from '../config/columns';
import { useCanSeeProfit } from '../hooks/useCanSeeProfit';
import { useSalesDetail } from '../hooks/useSalesStats';

const VIEW_COL_DEF: ColDef = {};
const NONE: never[] = [];
const customerId = (row: CustomerStat) => row.customerId;
const itemId = (row: ItemStat) => row.itemId;
const orderId = (row: OrderStat) => row.voucherId;

export type DrillTab = 'customers' | 'orders' | 'items';

interface DrillModalProps {
  title: string;
  /** Bộ lọc của dòng đang mở, đã gồm kỳ và kỳ so sánh. */
  params: SalesAnalyticsParams;
  tabs: DrillTab[];
  onOpenCustomer: (customer: CustomerStat) => void;
  onOpenOrder: (order: OrderStat) => void;
  onClose: () => void;
}

/**
 * Bấm đúp một dòng thống kê (mặt hàng, vùng miền, kênh khách hàng) thì hiện danh sách phía sau con số đó:
 * khách nào, đơn nào, mặt hàng gì. Bấm đúp tiếp khách để xem hàng hóa khách đã mua, bấm đúp đơn để mở chứng từ.
 */
export function DrillModal({ title, params, tabs, onOpenCustomer, onOpenOrder, onClose }: DrillModalProps) {
  const detail = useSalesDetail(params);
  const [compareFrom, compareTo] = comparisonRange(params.from, params.to, params.compare);
  const customers = detail.data?.customers ?? NONE;
  const items = detail.data?.items ?? NONE;
  const orders = detail.data?.orders ?? NONE;
  const itemRevenue = useMemo(() => items.reduce((sum, i) => sum + i.revenue, 0), [items]);
  const prevItemRevenue = useMemo(() => items.reduce((sum, i) => sum + i.prevRevenue, 0), [items]);
  const canSeeProfit = useCanSeeProfit();
  const itemCols = useMemo(() => withoutProfit(itemColumns(itemRevenue, prevItemRevenue), canSeeProfit), [itemRevenue, prevItemRevenue, canSeeProfit]);
  const customerCols = useMemo(() => withoutProfit(customerColumns, canSeeProfit), [canSeeProfit]);
  const orderCols = useMemo(() => withoutProfit(orderColumns, canSeeProfit), [canSeeProfit]);

  const all = {
    customers: {
      key: 'customers',
      label: `Khách hàng (${customers.length})`,
      children: (
        <div className="stock-history-grid">
          <DetailGrid<CustomerStat>
            rows={customers}
            columns={customerCols}
            labelField="code"
            sumFields={['orders', 'quantity', 'revenue', 'prevRevenue', 'profit']}
            defaultColDef={VIEW_COL_DEF}
            getRowId={customerId}
            onRowDoubleClicked={(e) => e.data && !e.node.rowPinned && onOpenCustomer(e.data)}
          />
        </div>
      ),
    },
    orders: {
      key: 'orders',
      label: `Đơn bán (${orders.length})`,
      children: (
        <div className="stock-history-grid">
          <DetailGrid<OrderStat>
            rows={orders}
            columns={orderCols}
            labelField="number"
            sumFields={['quantity', 'revenue', 'profit']}
            defaultColDef={VIEW_COL_DEF}
            getRowId={orderId}
            onRowDoubleClicked={(e) => e.data && !e.node.rowPinned && onOpenOrder(e.data)}
          />
        </div>
      ),
    },
    items: {
      key: 'items',
      label: `Mặt hàng (${items.length})`,
      children: (
        <div className="stock-history-grid">
          <DetailGrid<ItemStat> rows={items} columns={itemCols} labelField="code" sumFields={['revenue', 'prevRevenue', 'profit']} defaultColDef={VIEW_COL_DEF} getRowId={itemId} />
        </div>
      ),
    },
  };

  return (
    <Modal open width="min(1240px, 97vw)" footer={null} onCancel={onClose} title={title}>
      <p className="analytics-note">
        Kỳ {fmtDate(params.from)} - {fmtDate(params.to)}, so với {COMPARE_LABELS[params.compare ?? 'previous'].toLowerCase()} ({fmtDate(compareFrom)} - {fmtDate(compareTo)}).
        Bấm đúp khách để xem hàng hóa khách đã mua, bấm đúp đơn để mở chứng từ bán.
      </p>
      {detail.isLoading ? <Spin /> : <Tabs size="small" items={tabs.map((key) => all[key])} />}
    </Modal>
  );
}
