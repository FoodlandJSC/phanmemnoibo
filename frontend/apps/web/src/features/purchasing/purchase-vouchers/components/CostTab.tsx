import { useMemo, useState } from 'react';
import type { CellValueChangedEvent, ColDef } from 'ag-grid-community';
import { PURCHASE_COST_BASIS_LABEL, type PurchaseCostBasis, type PurchaseCostLink, type PurchaseCostVoucher } from '@foodland/shared';
import { DataGrid } from '@/shared/grid';
import { fmtDate, fmtNumber } from '@/shared/lib/format';
import { Button, Modal, Radio } from '@/shared/ui';
import { useCostVouchers } from '../hooks/usePurchaseVouchers';
import { PickCostModal } from './PickCostModal';

type Row = PurchaseCostVoucher & { amount: number };

const SINGLE_SELECT = { mode: 'singleRow', enableClickSelection: true } as const;
const DEFAULT_COL_DEF: ColDef<Row> = { filter: false, floatingFilter: false, sortable: false };
const NO_ROWS: Row[] = [];
const day = (p: { value: string | null }) => (p.value ? fmtDate(p.value) : '');
const money = { type: 'rightAligned', valueFormatter: (p: { value: number }) => fmtNumber(p.value) } as const;

interface CostTabProps {
  links: PurchaseCostLink[];
  basis: PurchaseCostBasis;
  onLinks: (links: PurchaseCostLink[]) => void;
  onBasis: (basis: PurchaseCostBasis) => void;
  readOnly: boolean;
  /** Chỉ chứng từ mua nhập kho mới phân bổ chi phí. */
  enabled: boolean;
  voucherId?: string;
  supplierOptions: { value: string; label: string }[];
}

/**
 * Tab "Chi phí" của chứng từ mua hàng nhập kho (ảnh MISA 14/12/2026): Chọn... chứng từ chi phí, Loại bỏ, Phân bổ CP...
 * `[GIẢ ĐỊNH]` Số phân bổ lần này sửa tay được (mặc định là phần chưa phân bổ), tổng chi phí chia cho các dòng hàng theo
 * cách chọn ở "Phân bổ CP..." và chỉ vào giá vốn lô, không hiện trên dòng chứng từ.
 */
export function CostTab({ links, basis, onLinks, onBasis, readOnly, enabled, voucherId, supplierOptions }: CostTabProps) {
  const [picking, setPicking] = useState(false);
  const [choosingBasis, setChoosingBasis] = useState(false);
  const [draftBasis, setDraftBasis] = useState(basis);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const ids = useMemo(() => links.map((l) => l.costVoucherId), [links]);
  const info = useCostVouchers({ ids, ...(voucherId ? { exceptVoucherId: voucherId } : {}) }, ids.length > 0);

  const rows = useMemo<Row[]>(() => {
    const byId = new Map((info.data ?? []).map((c) => [c.id, c]));
    return links.flatMap((l) => {
      const cost = byId.get(l.costVoucherId);
      return cost ? [{ ...cost, amount: l.amount }] : [];
    });
  }, [links, info.data]);

  const columns = useMemo<ColDef<Row>[]>(
    () => [
      { field: 'postingDate', headerName: 'Ngày hạch toán', width: 130, valueFormatter: day },
      { field: 'voucherDate', headerName: 'Ngày chứng từ', width: 130, valueFormatter: day },
      { field: 'voucherNo', headerName: 'Số chứng từ', width: 120 },
      { field: 'invoiceNo', headerName: 'Số hóa đơn', width: 110 },
      { field: 'description', headerName: 'Diễn giải', width: 220 },
      { field: 'supplierName', headerName: 'Nhà cung cấp', flex: 1, minWidth: 180 },
      { field: 'total', headerName: 'Tổng chi phí', width: 125, ...money },
      {
        field: 'amount',
        headerName: 'Số phân bổ lần này',
        width: 150,
        editable: !readOnly,
        cellEditor: 'agNumberCellEditor',
        cellEditorParams: { min: 0 },
        ...money,
      },
      { headerName: 'Lũy kế số đã phân bổ', width: 165, ...money, valueGetter: (p) => (p.data ? p.data.allocated + p.data.amount : 0) },
    ],
    [readOnly],
  );

  const total = links.reduce((sum, l) => sum + l.amount, 0);
  const changed = (e: CellValueChangedEvent<Row>) => {
    const amount = Math.max(Math.round(Number(e.newValue) || 0), 0);
    onLinks(links.map((l) => (l.costVoucherId === e.data.id ? { ...l, amount } : l)));
  };

  return (
    <>
      <div className="voucher-costs">
        <DataGrid<Row>
          rowData={enabled ? rows : NO_ROWS}
          columnDefs={columns}
          defaultColDef={DEFAULT_COL_DEF}
          getRowId={(p) => p.data.id}
          rowSelection={SINGLE_SELECT}
          onSelectionChanged={(e) => setSelectedId(e.api.getSelectedRows()[0]?.id ?? null)}
          onCellValueChanged={changed}
          loading={info.isFetching && ids.length > 0}
        />
      </div>
      <div className="voucher-cost-actions">
        <Button size="small" disabled={readOnly || !enabled} onClick={() => setPicking(true)}>
          Chọn...
        </Button>
        <Button
          size="small"
          disabled={readOnly || !enabled || !selectedId}
          onClick={() => {
            onLinks(links.filter((l) => l.costVoucherId !== selectedId));
            setSelectedId(null);
          }}
        >
          Loại bỏ
        </Button>
        <Button
          size="small"
          disabled={readOnly || !enabled || links.length === 0}
          onClick={() => {
            setDraftBasis(basis);
            setChoosingBasis(true);
          }}
        >
          Phân bổ CP...
        </Button>
        <span className="voucher-cost-note">
          {enabled
            ? `Chi phí phân bổ vào chứng từ: ${fmtNumber(total)} đ (${PURCHASE_COST_BASIS_LABEL[basis].toLowerCase()}). Chi phí đã trả ở chứng từ chi phí nên không cộng vào tổng thanh toán, chỉ vào giá vốn từng mặt hàng.`
            : 'Chỉ chứng từ mua hàng nhập kho mới phân bổ chi phí mua hàng.'}
        </span>
      </div>
      {picking && (
        <PickCostModal
          supplierOptions={supplierOptions}
          pickedIds={ids}
          {...(voucherId ? { voucherId } : {})}
          onPick={(picked) => onLinks([...links, ...picked.map((c) => ({ costVoucherId: c.id, amount: c.total - c.allocated }))])}
          onClose={() => setPicking(false)}
        />
      )}
      <Modal
        open={choosingBasis}
        title="Phân bổ chi phí mua hàng"
        width={420}
        okText="Đồng ý"
        cancelText="Hủy bỏ"
        onCancel={() => setChoosingBasis(false)}
        onOk={() => {
          onBasis(draftBasis);
          setChoosingBasis(false);
        }}
      >
        <p>Chia chi phí đã chọn cho các mặt hàng của chứng từ:</p>
        <Radio.Group
          value={draftBasis}
          onChange={(e) => setDraftBasis(e.target.value as PurchaseCostBasis)}
          options={Object.entries(PURCHASE_COST_BASIS_LABEL).map(([value, label]) => ({ value, label }))}
        />
      </Modal>
    </>
  );
}
