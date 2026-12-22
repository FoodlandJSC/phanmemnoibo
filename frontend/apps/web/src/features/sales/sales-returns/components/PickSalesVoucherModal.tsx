import { useState } from 'react';
import type { ColDef } from 'ag-grid-community';
import type { ID, SalesReturnSource } from '@foodland/shared';
import { customerLookupColumns, useCustomers } from '@/features/catalog/customers';
import { DataGrid } from '@/shared/grid';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import { Button, LookupSelect, Modal, PeriodFilterBar, useAppApi, type PeriodValue } from '@/shared/ui';

/** Chỉ tích ô chọn; bấm vào ô số lượng để sửa. */
const MULTI_SELECT = { mode: 'multiRow', selectAll: 'filtered', enableClickSelection: false } as const;
const number = { type: 'rightAligned', valueFormatter: (p: { value: unknown }) => fmtNumber(p.value as number) };
const date = { width: 130, valueFormatter: (p: { value: unknown }) => fmtDate(p.value as string | null) };

type PickRow = SalesReturnSource & { returnQuantity: number; currencyCode: string; lineAmount: number };

const columns: ColDef<PickRow>[] = [
  { field: 'postingDate', headerName: 'Ngày hạch toán', ...date },
  { field: 'voucherDate', headerName: 'Ngày chứng từ', ...date },
  { field: 'voucherNo', headerName: 'Số chứng từ', width: 130 },
  { field: 'invoiceNo', headerName: 'Số hóa đơn', width: 120 },
  { field: 'currencyCode', headerName: 'Loại tiền', width: 100 },
  { field: 'itemCode', headerName: 'Mã hàng', width: 140 },
  { field: 'itemName', headerName: 'Tên hàng', width: 240 },
  { field: 'unit', headerName: 'ĐVT', width: 80 },
  { field: 'quantity', headerName: 'Số lượng', width: 110, ...number },
  { field: 'unitPrice', headerName: 'Đơn giá', width: 110, ...number },
  { field: 'lineAmount', headerName: 'Thành tiền', width: 130, ...number },
  {
    field: 'returnQuantity',
    headerName: 'Số lượng trả lại',
    width: 140,
    editable: true,
    cellClass: 'cell-editable',
    cellEditor: 'agNumberCellEditor',
    cellEditorParams: { min: 0 },
    ...number,
  },
  { field: 'salesOrderNo', headerName: 'Số đơn hàng', width: 130 },
];

const customerId = (c: { id: ID }) => c.id;
const customerCode = (c: { code: string }) => c.code;

function initialPeriod(): PeriodValue {
  const [from, to] = getPeriodRange('monthToDate');
  return { period: 'monthToDate', from, to };
}

interface PickSalesVoucherModalProps {
  sources: SalesReturnSource[];
  loading: boolean;
  /** Khách đang chọn trên chứng từ. */
  initialCustomerId?: string;
  onPick: (sources: SalesReturnSource[]) => void;
  onClose: () => void;
}

/** Chọn dòng chứng từ bán để nhận lại. */
export function PickSalesVoucherModal({ sources, loading, initialCustomerId, onPick, onClose }: PickSalesVoucherModalProps) {
  const { message } = useAppApi();
  const customers = useCustomers();
  const [customer, setCustomer] = useState<string | null>(initialCustomerId ?? null);
  const [period, setPeriod] = useState(initialPeriod);
  const [applied, setApplied] = useState(initialPeriod);
  const [picked, setPicked] = useState<PickRow[]>([]);
  // Số lượng trả lại người dùng đã sửa, giữ khi lọc lại.
  const [edited, setEdited] = useState<Record<ID, number>>({});

  const from = applied.from.format(ISO_DATE);
  const to = applied.to.format(ISO_DATE);
  const rows = sources
    .filter((s) => s.postingDate >= from && s.postingDate <= to && (!customer || s.customerId === customer))
    .map((s): PickRow => {
      const returnQuantity = Math.min(edited[s.id] ?? s.available, s.available);
      return { ...s, returnQuantity, currencyCode: 'VND', lineAmount: Math.round(returnQuantity * s.unitPrice) };
    });

  const confirm = () => {
    if (new Set(picked.map((p) => p.customerId)).size > 1) {
      message.error('Một chứng từ trả lại chỉ của một khách hàng.');
      return;
    }
    // Số lượng trả lại thay cho số còn nhận lại khi đưa vào chứng từ.
    const lines = picked.filter((p) => p.returnQuantity > 0).map(({ returnQuantity, currencyCode: _c, lineAmount: _a, ...source }) => ({ ...source, available: returnQuantity }));
    if (lines.length === 0) {
      message.error('Nhập số lượng trả lại lớn hơn 0.');
      return;
    }
    onPick(lines);
    onClose();
  };

  return (
    <Modal
      open
      title="Chọn chứng từ bán hàng"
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
        <label htmlFor="return-customer">Khách hàng</label>
        <div style={{ width: 300 }}>
          <LookupSelect
            id="return-customer"
            rows={customers.data ?? []}
            columns={customerLookupColumns}
            getValue={customerId}
            getLabel={customerCode}
            value={customer}
            onChange={setCustomer}
          />
        </div>
      </div>
      <PeriodFilterBar value={period} onChange={setPeriod} onFetch={() => setApplied(period)} loading={loading} />
      <div className="group-picker">
        <DataGrid<PickRow>
          rowData={rows}
          columnDefs={columns}
          loading={loading}
          getRowId={(p) => p.data.id}
          rowSelection={MULTI_SELECT}
          onCellValueChanged={(e) => {
            const quantity = Math.min(Math.max(Number(e.newValue) || 0, 0), e.data.available);
            setEdited((current) => ({ ...current, [e.data.id]: quantity }));
          }}
          onSelectionChanged={(e) => setPicked(e.api.getSelectedRows())}
          onRowDataUpdated={(e) => setPicked(e.api.getSelectedRows())}
        />
      </div>
      <div className="picker-note">Sửa cột "Số lượng trả lại" nếu nhận lại ít hơn số còn nhận lại được. Hàng đang "Chờ hàng về" thì chưa giao nên không có ở đây.</div>
    </Modal>
  );
}
