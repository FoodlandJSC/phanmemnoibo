import { useMemo, useState } from 'react';
import type { ColDef } from 'ag-grid-community';
import type { StockDetail } from '@foodland/shared';
import { DetailGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import { Modal, PeriodFilterBar, Tabs, type PeriodValue } from '@/shared/ui';
import { movementColumns, purchaseColumns, salesColumns } from '../config/columns';
import { useStockDetail } from '../hooks/useStock';

interface Props {
  itemId: string;
  title: string;
  warehouseCodes: string[];
  onClose: () => void;
}

const NONE: never[] = [];
const GRID_COL_DEF = {};
const rowId = (row: { id: string }) => row.id;

function defaultPeriod(): PeriodValue {
  const [from, to] = getPeriodRange('thisYear');
  return { period: 'thisYear', from, to };
}

type Tab<T> = { rows: T[]; columns: ColDef<T>[]; label: keyof T & string; sums: (keyof T & string)[]; averages?: { field: keyof T & string; weight: keyof T & string }[] };

function HistoryGrid<T extends { id: string }>({ rows, columns, label, sums, averages }: Tab<T>) {
  return (
    <div className="stock-history-grid">
      <DetailGrid<T>
        rows={rows}
        columns={columns}
        labelField={label}
        sumFields={sums}
        {...(averages ? { averages } : {})}
        defaultColDef={GRID_COL_DEF}
        getRowId={rowId}
        tooltipShowDelay={300}
      />
    </div>
  );
}

const between = (from: string, to: string) => (row: { date: string }) => row.date >= from && row.date <= to;

/** Lịch sử mua bán, nhập xuất của một mặt hàng: lưới rộng, lọc theo kỳ và theo cột. Mở bằng bấm đúp dòng ở Tồn kho. */
export function ItemHistoryModal({ itemId, title, warehouseCodes, onClose }: Props) {
  const detail = useStockDetail(itemId, warehouseCodes);
  const [period, setPeriod] = useState<PeriodValue>(defaultPeriod);
  const [applied, setApplied] = useState<PeriodValue>(period);

  const data = detail.data;
  const inRange = useMemo(() => between(applied.from.format(ISO_DATE), applied.to.format(ISO_DATE)), [applied]);
  const purchases = useMemo(() => (data?.purchases ?? NONE).filter(inRange), [data, inRange]);
  const sales = useMemo(() => (data?.sales ?? NONE).filter(inRange), [data, inRange]);
  const movements = useMemo(() => (data?.movements ?? NONE).filter(inRange), [data, inRange]);

  return (
    <Modal open title={`Lịch sử mua bán - ${title}`} width="min(1200px, 94vw)" footer={null} onCancel={onClose}>
      <PeriodFilterBar
        value={period}
        onChange={setPeriod}
        onFetch={() => {
          setApplied(period);
          void detail.refetch();
        }}
        loading={detail.isFetching}
      >
        <span className="filter-note">
          {warehouseCodes.length ? `Kho: ${warehouseCodes.join(', ')}` : 'Tất cả kho'}
          {' · '}
          {dayjs(applied.from).format('DD/MM/YYYY')} - {dayjs(applied.to).format('DD/MM/YYYY')}
        </span>
      </PeriodFilterBar>
      <Tabs
        size="small"
        items={[
          {
            key: 'purchases',
            label: `Đơn mua (${purchases.length})`,
            children: (
              <HistoryGrid<StockDetail['purchases'][number]>
                rows={purchases}
                columns={purchaseColumns}
                label="docNo"
                sums={['quantity', 'amount']}
                averages={[
                  { field: 'costBeforeTax', weight: 'quantity' },
                  { field: 'costTax', weight: 'quantity' },
                  { field: 'costShipping', weight: 'quantity' },
                  { field: 'cost', weight: 'quantity' },
                ]}
              />
            ),
          },
          {
            key: 'sales',
            label: `Đơn bán (${sales.length})`,
            children: (
              <HistoryGrid<StockDetail['sales'][number]>
                rows={sales}
                columns={salesColumns}
                label="docNo"
                sums={['quantity', 'amount']}
                averages={[{ field: 'salePrice', weight: 'quantity' }]}
              />
            ),
          },
          {
            key: 'movements',
            label: `Nhập xuất kho (${movements.length})`,
            children: <HistoryGrid<StockDetail['movements'][number]> rows={movements} columns={movementColumns} label="docNo" sums={['inQuantity', 'outQuantity']} />,
          },
        ]}
      />
    </Modal>
  );
}
