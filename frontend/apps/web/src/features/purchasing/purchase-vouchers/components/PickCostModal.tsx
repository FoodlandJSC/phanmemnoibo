import { useMemo, useState } from 'react';
import type { ColDef } from 'ag-grid-community';
import type { Dayjs } from 'dayjs';
import type { PurchaseCostVoucher } from '@foodland/shared';
import { DataGrid } from '@/shared/grid';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange, PERIOD_OPTIONS, type PeriodKey } from '@/shared/lib/period';
import { Button, DatePicker, Modal, Select } from '@/shared/ui';
import { useCostVouchers } from '../hooks/usePurchaseVouchers';

const MULTI_SELECT = { mode: 'multiRow' } as const;
const PERIODS = PERIOD_OPTIONS.filter((p) => ['today', 'thisWeek', 'monthToDate', 'thisMonth', 'thisQuarter', 'yearToDate', 'thisYear', 'custom'].includes(p.value));

const day = (p: { value: string | null }) => (p.value ? fmtDate(p.value) : '');
const money = { type: 'rightAligned', valueFormatter: (p: { value: number }) => fmtNumber(p.value) } as const;

const columns: ColDef<PurchaseCostVoucher>[] = [
  { field: 'postingDate', headerName: 'Ngày hạch toán', width: 130, valueFormatter: day },
  { field: 'voucherDate', headerName: 'Ngày chứng từ', width: 130, valueFormatter: day },
  { field: 'voucherNo', headerName: 'Số chứng từ', width: 120 },
  { field: 'invoiceNo', headerName: 'Số hóa đơn', width: 110 },
  { field: 'invoiceDate', headerName: 'Ngày hóa đơn', width: 125, valueFormatter: day },
  { field: 'description', headerName: 'Diễn giải', width: 240 },
  { field: 'supplierName', headerName: 'Nhà cung cấp', width: 240 },
  { field: 'total', headerName: 'Tổng chi phí', width: 125, ...money },
  { headerName: 'Lũy kế số đã phân bổ', width: 165, ...money, valueGetter: (p) => p.data?.allocated ?? 0 },
  { headerName: 'Chưa phân bổ', width: 125, ...money, valueGetter: (p) => (p.data ? p.data.total - p.data.allocated : 0) },
];

interface PickCostModalProps {
  supplierOptions: { value: string; label: string }[];
  /** Chứng từ chi phí đã chọn ở tab Chi phí, không liệt kê lại. */
  pickedIds: string[];
  /** Chứng từ mua đang mở: phần nó đã phân bổ không tính vào "lũy kế". */
  voucherId?: string;
  onPick: (rows: PurchaseCostVoucher[]) => void;
  onClose: () => void;
}

/** Hộp "Chọn chứng từ chi phí" theo ảnh MISA 14/12/2026: lọc theo nhà cung cấp và kỳ, bấm Lấy dữ liệu rồi tích chọn. */
export function PickCostModal({ supplierOptions, pickedIds, voucherId, onPick, onClose }: PickCostModalProps) {
  const [supplierId, setSupplierId] = useState<string | undefined>();
  const [periodKey, setPeriodKey] = useState<PeriodKey>('monthToDate');
  const [range, setRange] = useState<[Dayjs, Dayjs]>(() => getPeriodRange('monthToDate'));
  const [applied, setApplied] = useState<{ supplierId?: string; from: string; to: string } | null>(null);
  const [selected, setSelected] = useState<PurchaseCostVoucher[]>([]);

  const query = useCostVouchers(
    { ...(applied?.supplierId ? { supplierId: applied.supplierId } : {}), from: applied?.from ?? '', to: applied?.to ?? '', ...(voucherId ? { exceptVoucherId: voucherId } : {}) },
    applied !== null,
  );
  const rows = useMemo(() => (applied ? (query.data ?? []) : []).filter((r) => !pickedIds.includes(r.id) && r.total - r.allocated > 0), [applied, query.data, pickedIds]);

  return (
    <Modal
      open
      title="Chọn chứng từ chi phí"
      width="min(1180px, 97vw)"
      okText="Đồng ý"
      cancelText="Hủy bỏ"
      okButtonProps={{ disabled: selected.length === 0 }}
      onCancel={onClose}
      onOk={() => {
        onPick(selected);
        onClose();
      }}
    >
      <div className="cost-pick-filter">
        <label>Nhà cung cấp</label>
        <Select allowClear showSearch optionFilterProp="label" options={supplierOptions} value={supplierId} onChange={setSupplierId} style={{ width: 280 }} />
        <label>Khoảng thời gian</label>
        <Select
          value={periodKey}
          options={PERIODS}
          style={{ width: 200 }}
          onChange={(key) => {
            setPeriodKey(key);
            if (key !== 'custom') setRange(getPeriodRange(key));
          }}
        />
        <label>Từ ngày</label>
        <DatePicker allowClear={false} format="DD/MM/YYYY" value={range[0]} onChange={(d) => d && (setRange([d, range[1]]), setPeriodKey('custom'))} />
        <label>Đến ngày</label>
        <DatePicker allowClear={false} format="DD/MM/YYYY" value={range[1]} onChange={(d) => d && (setRange([range[0], d]), setPeriodKey('custom'))} />
        <Button
          type="primary"
          loading={query.isFetching}
          onClick={() => {
            setSelected([]);
            setApplied({ ...(supplierId ? { supplierId } : {}), from: range[0].format(ISO_DATE), to: range[1].format(ISO_DATE) });
          }}
        >
          Lấy dữ liệu
        </Button>
      </div>
      <div className="group-picker">
        <DataGrid<PurchaseCostVoucher>
          rowData={rows}
          columnDefs={columns}
          loading={query.isFetching}
          getRowId={(p) => p.data.id}
          rowSelection={MULTI_SELECT}
          onSelectionChanged={(e) => setSelected(e.api.getSelectedRows())}
        />
      </div>
      <p className="cost-pick-note">Chỉ liệt kê chứng từ mua hàng không qua kho có dòng hạch toán TK 1562 và còn chưa phân bổ hết.</p>
    </Modal>
  );
}

