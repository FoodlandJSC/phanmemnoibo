import { useMemo, useState } from 'react';
import {
  FileExcelOutlined,
  FilterOutlined,
  HistoryOutlined,
  PlusOutlined,
  ReloadOutlined,
  ShoppingCartOutlined,
  SwapOutlined,
} from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import {
  buildGroupTree,
  codesInGroup,
  compareStockAlert,
  EXPIRY_WARNING_MONTHS,
  flattenGroupTree,
  stockAlertOf,
  type StockWarning,
} from '@foodland/shared';
import { useItemCategories } from '@/features/catalog/item-categories';
import { useAllWarehouses } from '@/features/catalog/warehouses';
import { TransferFormModal, type TransferDraft, type TransferFormMode } from '@/features/inventory/transfers';
import { DataGrid, useListGrid } from '@/shared/grid';
import { fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange, PERIOD_OPTIONS, type PeriodKey } from '@/shared/lib/period';
import { toSlug } from '@/shared/lib/slug';
import { Input, Radio, Select, Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import { ItemHistoryModal } from '../components/ItemHistoryModal';
import { OpeningStockModal } from '../components/OpeningStockModal';
import { StockDetailPanel } from '../components/StockDetailPanel';
import { priceColumns, stockColumns, type StockGridRow } from '../config/columns';
import { useStockDetail, useStockOverview } from '../hooks/useStock';
import { exportGrid } from '@/shared/grid/exportGrid';

const CARDS: { key: StockWarning; label: string }[] = [
  { key: 'out', label: 'Hết hàng' },
  { key: 'negative', label: 'Tồn âm' },
  { key: 'waiting', label: 'Chờ hàng về' },
  { key: 'belowMin', label: 'Dưới mức tối thiểu' },
  { key: 'expiring', label: `Hạn còn dưới ${EXPIRY_WARNING_MONTHS} tháng` },
  { key: 'expired', label: 'Đã hết hạn' },
];

const GRID_DEFAULT_COL_DEF: ColDef = {};
const PRICE_PERIODS = PERIOD_OPTIONS.filter((option) => option.value !== 'custom');
const VIEWS = [
  { value: 'quantity', label: 'Số lượng' },
  { value: 'price', label: 'Giá' },
];
const valueOf = (row: StockGridRow) => row.value;

/** Trang Tồn kho: một dòng cho mỗi mặt hàng, chọn dòng để xem chi tiết. */
export function StockPage() {
  const { message } = useAppApi();
  const [warehouseCodes, setWarehouseCodes] = useState<string[]>([]);
  const [categoryCode, setCategoryCode] = useState<string | null>(null);
  const [keyword, setKeyword] = useState('');
  const [warning, setWarning] = useState<StockWarning | null>(null);
  const [openingStock, setOpeningStock] = useState(false);
  const [historyItemId, setHistoryItemId] = useState<string | null>(null);
  const [transfer, setTransfer] = useState<{ mode: TransferFormMode; id: string | null; draft?: TransferDraft } | null>(null);

  const [view, setView] = useState<'quantity' | 'price'>('quantity');
  const [pricePeriod, setPricePeriod] = useState<PeriodKey>('thisYear');
  const priceRange = useMemo(() => {
    const [from, to] = getPeriodRange(pricePeriod);
    return { from: from.format(ISO_DATE), to: to.format(ISO_DATE) };
  }, [pricePeriod]);

  const list = useStockOverview(warehouseCodes, priceRange);
  const warehouses = useAllWarehouses();
  const categories = useItemCategories();
  const { apiRef, selectedId, stats, gridProps } = useListGrid<StockGridRow>(valueOf);
  const detail = useStockDetail(selectedId, warehouseCodes);

  const categoryOptions = useMemo(
    () => flattenGroupTree(buildGroupTree(categories.data ?? [])).map((c) => ({ value: c.code, label: c.name })),
    [categories.data],
  );

  // Số trên các ô cảnh báo tính theo bộ lọc kho, nhóm, từ khóa.
  // Hàng cần xử lý nhất lên đầu: đỏ, vàng, bình thường, cuối cùng là hàng hết, chưa có mức tối thiểu; cùng mức thì hàng nặng hơn đứng trước.
  const scored = useMemo<StockGridRow[]>(
    () =>
      (list.data ?? [])
        .map((row) => ({ ...row, alert: stockAlertOf(row) }))
        .sort((a, b) => compareStockAlert(a.alert, b.alert) || b.value - a.value || a.code.localeCompare(b.code)),
    [list.data],
  );
  const scoped = useMemo(() => {
    const codes = categoryCode ? codesInGroup(categories.data ?? [], categoryCode) : null;
    const search = toSlug(keyword);
    return scored.filter(
      (row) =>
        (!codes || row.categoryCodes.some((c) => codes.has(c))) &&
        (!search || toSlug(`${row.code} ${row.name}`).includes(search)),
    );
  }, [scored, categories.data, categoryCode, keyword]);
  const rows = useMemo(
    () => (warning ? scoped.filter((r) => r.warnings.includes(warning)) : scoped),
    [scoped, warning],
  );
  const totalValue = useMemo(() => scoped.reduce((total, r) => total + r.value, 0), [scoped]);
  const selected = list.data?.find((r) => r.id === selectedId);

  const totalRow = useMemo(
    () => [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}`, value: stats.sum, warnings: [] } as unknown as StockGridRow],
    [stats.count, stats.sum],
  );

  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');
  const handleExport = () => {
    const api = apiRef.current;
    if (api) exportGrid(api, view === 'price' ? 'gia-hang-hoa' : 'ton-kho', view === 'price' ? 'Giá hàng hóa' : 'Tồn kho');
  };

  const actions: ToolbarAction[] = [
    { key: 'opening', label: 'Nhập tồn đầu kỳ', icon: <PlusOutlined />, onClick: () => setOpeningStock(true) },
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, title: 'Tải lại', onClick: () => void list.refetch() },
    { key: 'buy', label: 'Đặt mua', icon: <ShoppingCartOutlined />, disabled: !selected, onClick: notReady },
    {
      key: 'transfer',
      label: 'Chuyển kho',
      icon: <SwapOutlined />,
      title: 'Chuyển mặt hàng đang chọn sang kho khác',
      disabled: !selected,
      onClick: () => selected && setTransfer({ mode: 'create', id: null, draft: { lines: [{ itemCode: selected.code }], pickLot: true } }),
    },
    { key: 'history', label: 'Lịch sử mua bán', icon: <HistoryOutlined />, title: 'Hoặc bấm đúp vào dòng', disabled: !selected, onClick: () => setHistoryItemId(selectedId) },
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất bảng đang hiện ra file Excel', onClick: handleExport },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
  ];

  return (
    <div className="page">
      <h1 className="page-title">Tồn kho</h1>
      <Toolbar actions={actions} />
      <div className="stock-cards">
        <div className="stock-card">
          <span>Giá trị tồn</span>
          <strong>{fmtNumber(totalValue)}</strong>
        </div>
        {CARDS.map((card) => {
          const count = scoped.filter((r) => r.warnings.includes(card.key)).length;
          return (
            <button
              key={card.key}
              type="button"
              className={`stock-card stock-card-${card.key}`}
              aria-pressed={warning === card.key}
              onClick={() => setWarning((current) => (current === card.key ? null : card.key))}
            >
              <span>{card.label}</span>
              <strong>{count}</strong>
            </button>
          );
        })}
      </div>
      <div className="filter-bar">
        <Radio.Group size="small" optionType="button" buttonStyle="solid" options={VIEWS} value={view} onChange={(e) => setView(e.target.value as 'quantity' | 'price')} />
        <label>Kho</label>
        <Select
          mode="multiple"
          size="small"
          allowClear
          placeholder="Tất cả"
          style={{ minWidth: 220 }}
          value={warehouseCodes}
          options={(warehouses.data ?? []).map((w) => ({ value: w.code, label: w.name }))}
          onChange={setWarehouseCodes}
        />
        <label>Nhóm VTHH</label>
        <Select
          size="small"
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder="Tất cả"
          style={{ width: 240 }}
          value={categoryCode}
          options={categoryOptions}
          onChange={(value: string | undefined) => setCategoryCode(value ?? null)}
        />
        <Input
          size="small"
          allowClear
          placeholder="Tìm mã, tên hàng, mã vạch"
          style={{ width: 260 }}
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
        />
        {view === 'price' && (
          <>
            <label>Giá bán trong</label>
            <Select size="small" style={{ width: 170 }} value={pricePeriod} options={PRICE_PERIODS} onChange={setPricePeriod} />
          </>
        )}
      </div>

      <div className="page-grid">
        <DataGrid<StockGridRow>
          {...gridProps}
          rowData={rows}
          columnDefs={view === 'price' ? priceColumns : stockColumns}
          defaultColDef={GRID_DEFAULT_COL_DEF}
          pinnedBottomRowData={totalRow}
          loading={list.isLoading}
          tooltipShowDelay={300}
          onRowDoubleClicked={(event) => {
            if (event.data && !event.node.rowPinned) setHistoryItemId(event.data.id);
          }}
        />
      </div>

      <StockDetailPanel
        detail={selected ? detail.data : undefined}
        title={selected ? `${selected.code} - ${selected.name} · bấm đúp dòng để xem lịch sử` : 'Chọn một mặt hàng để xem chi tiết'}
      />
      {historyItemId && (() => {
        const item = list.data?.find((r) => r.id === historyItemId);
        return item ? (
          <ItemHistoryModal itemId={item.id} title={`${item.code} - ${item.name}`} warehouseCodes={warehouseCodes} onClose={() => setHistoryItemId(null)} />
        ) : null;
      })()}
      {transfer && (
        <TransferFormModal
          mode={transfer.mode}
          id={transfer.id}
          draft={transfer.draft}
          onNavigate={(id) => setTransfer((current) => current && { mode: current.mode, id })}
          onModeChange={(mode) => setTransfer((current) => current && { mode, id: mode === 'create' ? null : current.id })}
          onClose={() => setTransfer(null)}
        />
      )}
      {openingStock && (
        <OpeningStockModal warehouseCode={warehouseCodes.length === 1 ? warehouseCodes[0]! : null} onClose={() => setOpeningStock(false)} />
      )}
    </div>
  );
}
