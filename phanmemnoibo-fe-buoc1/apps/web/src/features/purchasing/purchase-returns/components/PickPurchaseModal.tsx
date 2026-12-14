import { useState } from 'react';
import type { ColDef } from 'ag-grid-community';
import type { ID, ReturnSource } from '@foodland/shared';
import { supplierLookupColumns, useSuppliers } from '@/features/catalog/suppliers';
import { DataGrid } from '@/shared/grid';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import { Button, LookupSelect, Modal, PeriodFilterBar, useAppApi, type PeriodValue } from '@/shared/ui';

const MULTI_SELECT = { mode: 'multiRow', selectAll: 'filtered', enableClickSelection: true, enableSelectionWithoutKeys: true } as const;

const number = {
  type: 'rightAligned',
  valueFormatter: (p: { value: unknown }) => fmtNumber(p.value as number),
};
const date = { width: 140, valueFormatter: (p: { value: unknown }) => fmtDate(p.value as string | null) };

/** Cột theo ảnh; từ "ĐVT" trở đi bị khuất trên ảnh nên là [GIẢ ĐỊNH]. */
const columns: ColDef<ReturnSource>[] = [
  { field: 'postingDate', headerName: 'Ngày hạch toán', ...date },
  { field: 'voucherDate', headerName: 'Ngày chứng từ', ...date },
  { field: 'voucherNo', headerName: 'Số chứng từ', width: 130 },
  { field: 'invoiceNo', headerName: 'Số hóa đơn', width: 120 },
  { field: 'currencyCode', headerName: 'Loại tiền', width: 100 },
  { field: 'exchangeRate', headerName: 'Tỷ giá', width: 80, ...number },
  { field: 'itemCode', headerName: 'Mã hàng', width: 140 },
  { field: 'itemName', headerName: 'Tên hàng', width: 220 },
  { field: 'unit', headerName: 'ĐVT', width: 80 },
  { field: 'quantity', headerName: 'Số lượng mua', width: 130, ...number },
  { field: 'available', headerName: 'Còn trả được', width: 130, ...number },
  { field: 'unitPrice', headerName: 'Đơn giá', width: 110, ...number },
];

const supplierId = (s: { id: ID }) => s.id;
const supplierCode = (s: { code: string }) => s.code;

function initialPeriod(): PeriodValue {
  const [from, to] = getPeriodRange('monthToDate');
  return { period: 'monthToDate', from, to };
}

interface PickPurchaseModalProps {
  sources: ReturnSource[];
  loading: boolean;
  /** Nhà cung cấp đang chọn trên chứng từ. */
  initialSupplierId?: string;
  onPick: (sources: ReturnSource[]) => void;
  onClose: () => void;
}

/** "Chọn chứng từ mua hàng". */
export function PickPurchaseModal({ sources, loading, initialSupplierId, onPick, onClose }: PickPurchaseModalProps) {
  const { message } = useAppApi();
  const suppliers = useSuppliers();
  const [supplier, setSupplier] = useState<string | null>(initialSupplierId ?? null);
  const [period, setPeriod] = useState(initialPeriod);
  const [applied, setApplied] = useState(initialPeriod);
  const [picked, setPicked] = useState<ReturnSource[]>([]);

  const from = applied.from.format(ISO_DATE);
  const to = applied.to.format(ISO_DATE);
  const rows = sources.filter(
    (s) => s.postingDate >= from && s.postingDate <= to && (!supplier || s.supplierId === supplier),
  );

  const confirm = () => {
    if (new Set(picked.map((p) => p.supplierId)).size > 1) {
      message.error('Một chứng từ trả lại chỉ của một nhà cung cấp.');
      return;
    }
    onPick(picked);
    onClose();
  };

  return (
    <Modal
      open
      title="Chọn chứng từ mua hàng"
      width="min(1100px, 95vw)"
      onCancel={onClose}
      footer={[
        <Button key="help" onClick={() => message.info('Chức năng này chưa làm ở bước đầu.')}>
          Giúp
        </Button>,
        <Button key="ok" type="primary" disabled={picked.length === 0} onClick={confirm}>
          Đồng ý
        </Button>,
        <Button key="cancel" onClick={onClose}>
          Hủy bỏ
        </Button>,
      ]}
    >
      <div className="return-pick-supplier">
        <label htmlFor="return-pick-supplier">Nhà cung cấp</label>
        <LookupSelect
          id="return-pick-supplier"
          rows={suppliers.data ?? []}
          columns={supplierLookupColumns}
          getValue={supplierId}
          getLabel={supplierCode}
          value={supplier}
          onChange={setSupplier}
        />
      </div>
      <PeriodFilterBar value={period} onChange={setPeriod} onFetch={() => setApplied(period)} loading={loading} />
      <div className="group-picker">
        <DataGrid<ReturnSource>
          rowData={rows}
          columnDefs={columns}
          loading={loading}
          getRowId={(p) => p.data.id}
          rowSelection={MULTI_SELECT}
          onSelectionChanged={(e) => setPicked(e.api.getSelectedRows())}
          onRowDataUpdated={(e) => setPicked(e.api.getSelectedRows())}
        />
      </div>
      <div className="picker-note">Chỉ hiện hàng còn trả được: hàng đã bán hoặc đã trả hết thì không còn.</div>
    </Modal>
  );
}
