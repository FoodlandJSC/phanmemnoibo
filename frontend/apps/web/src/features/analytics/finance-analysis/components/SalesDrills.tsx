import { useMemo, useState } from 'react';
import type { BreakdownRow, CustomerStat, ItemStat, SalesAnalyticsParams } from '@foodland/shared';
import { useCustomerStats, useItemStats } from '@/features/analytics/sales-stats';
import { full } from '@/shared/charts/ec';
import { Segmented } from '@/shared/ui';
import { customerColumns, itemColumns } from '../lib/drillColumns';
import { DrillModal } from './DrillModal';

const itemId = (r: ItemStat) => r.itemId;
const customerId = (r: CustomerStat) => r.customerId;

/** Những gì một khách hàng đã mua trong kỳ. */
export function CustomerItemsDrill({ params, customer, canProfit, onClose, onBack }: { params: SalesAnalyticsParams; customer: Pick<CustomerStat, 'customerId' | 'name'>; canProfit: boolean; onClose: () => void; onBack?: () => void }) {
  const items = useItemStats({ ...params, customerId: customer.customerId });
  const rows = useMemo(() => [...(items.data ?? [])].filter((i) => i.revenue !== 0).sort((a, b) => b.revenue - a.revenue), [items.data]);
  const total = rows.reduce((sum, r) => sum + r.revenue, 0);
  return (
    <DrillModal
      title={`${customer.name} đã mua những gì`}
      note="Mặt hàng khách này mua trong kỳ đang xem, xếp theo doanh thu."
      onClose={onClose}
      onBack={onBack}
      loading={items.isFetching}
      columns={itemColumns(canProfit)}
      rows={rows}
      rowKey={itemId}
      footer={`${full(rows.length)} mặt hàng, tổng bán ${full(total)} đ`}
    />
  );
}

/**
 * Một phạm vi bán hàng (một kênh, một vùng miền, một nhóm hàng trong kênh...): danh sách khách (bấm vào khách để xem khách đó mua gì)
 * hoặc mặt hàng cả phạm vi đã bán. `itemFilter` lọc thêm mặt hàng ở phía trình duyệt (ví dụ đúng nhóm hàng đầu tiên của mặt hàng).
 */
export function ScopeDrill({ params, scope, title, note, canProfit, onClose, itemFilter }: { params: SalesAnalyticsParams; scope: Partial<SalesAnalyticsParams>; title: string; note?: string; canProfit: boolean; onClose: () => void; itemFilter?: (item: ItemStat) => boolean }) {
  const [view, setView] = useState<'customers' | 'items'>('customers');
  const [customer, setCustomer] = useState<CustomerStat | null>(null);
  const scoped = useMemo(() => ({ ...params, ...scope }), [params, scope]);
  const customers = useCustomerStats(scoped);
  const items = useItemStats(scoped);
  const customerRows = useMemo(() => [...(customers.data ?? [])].filter((c) => c.revenue > 0).sort((a, b) => b.revenue - a.revenue), [customers.data]);
  const itemRows = useMemo(() => [...(items.data ?? [])].filter((i) => i.revenue !== 0 && (!itemFilter || itemFilter(i))).sort((a, b) => b.revenue - a.revenue), [items.data, itemFilter]);

  if (customer) return <CustomerItemsDrill params={{ ...params, ...scope }} customer={customer} canProfit={canProfit} onClose={onClose} onBack={() => setCustomer(null)} />;
  const picker = (
    <Segmented
      size="small"
      value={view}
      onChange={(v) => setView(v as 'customers' | 'items')}
      options={[
        { value: 'customers', label: `Khách hàng (${full(customerRows.length)})` },
        { value: 'items', label: `Mặt hàng đã mua (${full(itemRows.length)})` },
      ]}
    />
  );
  return view === 'customers' ? (
    <DrillModal
      title={title}
      note={note ?? 'Khách hàng có mua trong kỳ. Bấm vào một khách để xem khách đó mua những gì.'}
      extra={picker}
      onClose={onClose}
      loading={customers.isFetching}
      columns={customerColumns(canProfit)}
      rows={customerRows}
      rowKey={customerId}
      onRowClick={setCustomer}
    />
  ) : (
    <DrillModal title={title} note="Mặt hàng đã bán trong kỳ, xếp theo doanh thu." extra={picker} onClose={onClose} loading={items.isFetching} columns={itemColumns(canProfit)} rows={itemRows} rowKey={itemId} footer={`${full(itemRows.length)} mặt hàng, tổng bán ${full(itemRows.reduce((sum, r) => sum + r.revenue, 0))} đ`} />
  );
}

/** Một kênh khách hàng: danh sách khách hoặc mặt hàng cả kênh mua. */
export function ChannelDrill({ params, channel, canProfit, onClose }: { params: SalesAnalyticsParams; channel: Pick<BreakdownRow, 'label' | 'groupCode'>; canProfit: boolean; onClose: () => void }) {
  const scope = useMemo(() => ({ groupCodeExact: channel.groupCode }), [channel.groupCode]);
  return <ScopeDrill params={params} scope={scope} title={`Kênh ${channel.label}`} note="Khách hàng của kênh có mua trong kỳ. Bấm vào một khách để xem khách đó mua những gì." canProfit={canProfit} onClose={onClose} />;
}

/** Danh sách khách đã có sẵn (ví dụ nhóm khách mua 2–3 lần); bấm vào khách để xem khách đó mua gì. */
export function CustomerListDrill({ params, title, note, customers, canProfit, onClose }: { params: SalesAnalyticsParams; title: string; note: string; customers: CustomerStat[]; canProfit: boolean; onClose: () => void }) {
  const [customer, setCustomer] = useState<CustomerStat | null>(null);
  const rows = useMemo(() => [...customers].sort((a, b) => b.revenue - a.revenue), [customers]);
  if (customer) return <CustomerItemsDrill params={params} customer={customer} canProfit={canProfit} onClose={onClose} onBack={() => setCustomer(null)} />;
  return (
    <DrillModal
      title={title}
      note={note}
      onClose={onClose}
      columns={customerColumns(canProfit)}
      rows={rows}
      rowKey={customerId}
      onRowClick={setCustomer}
      footer={`${full(rows.length)} khách, tổng doanh thu ${full(rows.reduce((sum, r) => sum + r.revenue, 0))} đ`}
    />
  );
}

/** Mặt hàng của một nhóm hàng (đã có sẵn trong số liệu mặt hàng của kỳ, không gọi thêm). */
export function CategoryItemsDrill({ name, items, canProfit, onClose, title, note }: { name: string; items: ItemStat[]; canProfit: boolean; onClose: () => void; title?: string; note?: string }) {
  const rows = useMemo(() => [...items].sort((a, b) => (canProfit ? (b.profit ?? -Infinity) - (a.profit ?? -Infinity) : b.revenue - a.revenue)), [items, canProfit]);
  return (
    <DrillModal
      title={title ?? `Nhóm hàng ${name}`}
      note={note ?? `Các mặt hàng của nhóm đã bán trong kỳ, xếp theo ${canProfit ? 'lợi nhuận' : 'doanh thu'}.`}
      onClose={onClose}
      columns={itemColumns(canProfit)}
      rows={rows}
      rowKey={itemId}
      footer={`${full(rows.length)} mặt hàng, tổng bán ${full(rows.reduce((sum, r) => sum + r.revenue, 0))} đ`}
    />
  );
}
