import { useMemo } from 'react';
import type { ColDef } from 'ag-grid-community';
import type { ISODate, PurchaseLine } from '@foodland/shared';
import { DetailGrid } from '@/shared/grid';
import { fmtDate } from '@/shared/lib/format';
import { Modal, Spin, Tabs } from '@/shared/ui';
import { purchaseByItemColumns, purchaseLineColumns, type PurchaseByItem } from '../config/columns';
import { useCustomerHistory } from '../hooks/useSalesStats';

const VIEW_COL_DEF: ColDef = { filter: false, floatingFilter: false };
const lineId = (row: PurchaseLine) => row.id;
const itemId = (row: PurchaseByItem) => row.id;

function groupByItem(lines: PurchaseLine[]): PurchaseByItem[] {
  const byItem = new Map<string, PurchaseByItem>();
  for (const line of lines) {
    const entry = byItem.get(line.itemCode) ?? { id: line.itemCode, itemCode: line.itemCode, itemName: line.itemName, unit: line.unit, times: 0, quantity: 0, revenue: 0, lastDate: '' };
    if (!line.isReturn) entry.times += 1;
    entry.quantity += line.quantity;
    entry.revenue += line.revenue;
    if (!line.isReturn && line.date > entry.lastDate) entry.lastDate = line.date;
    byItem.set(line.itemCode, entry);
  }
  return [...byItem.values()];
}

interface CustomerHistoryModalProps {
  customerId: string;
  customerName: string;
  from: ISODate;
  to: ISODate;
  onClose: () => void;
}

/** "Khách mua những gì, trong khoảng thời gian nào": từng dòng hàng, và gộp theo mặt hàng. */
export function CustomerHistoryModal({ customerId, customerName, from, to, onClose }: CustomerHistoryModalProps) {
  const history = useCustomerHistory(customerId, from, to);
  const lines = useMemo(() => history.data ?? [], [history.data]);
  const byItem = useMemo(() => groupByItem(lines), [lines]);

  return (
    <Modal open width="min(1000px, 96vw)" footer={null} onCancel={onClose} title={`Hàng hóa đã mua: ${customerName} (${fmtDate(from)} - ${fmtDate(to)})`}>
      {history.isLoading ? (
        <Spin />
      ) : (
        <Tabs
          size="small"
          items={[
            {
              key: 'time',
              label: 'Theo thời gian',
              children: (
                <div className="stock-history-grid">
                  <DetailGrid<PurchaseLine> rows={lines} columns={purchaseLineColumns} labelField="number" sumFields={['revenue']} defaultColDef={VIEW_COL_DEF} getRowId={lineId} />
                </div>
              ),
            },
            {
              key: 'item',
              label: 'Theo mặt hàng',
              children: (
                <div className="stock-history-grid">
                  <DetailGrid<PurchaseByItem> rows={byItem} columns={purchaseByItemColumns} labelField="itemCode" sumFields={['revenue']} defaultColDef={VIEW_COL_DEF} getRowId={itemId} />
                </div>
              ),
            },
          ]}
        />
      )}
    </Modal>
  );
}
