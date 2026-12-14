import { useState } from 'react';
import type { ColDef } from 'ag-grid-community';
import type { OpenOrderLine } from '@foodland/shared';
import { DataGrid } from '@/shared/grid';
import { fmtDate, fmtNumber } from '@/shared/lib/format';
import { Modal } from '@/shared/ui';

const MULTI_SELECT = { mode: 'multiRow' } as const;

const columns: ColDef<OpenOrderLine>[] = [
  { field: 'orderNo', headerName: 'Số đơn mua', width: 130 },
  { field: 'orderDate', headerName: 'Ngày đơn', width: 110, valueFormatter: (p) => fmtDate(p.value as string) },
  { field: 'supplierName', headerName: 'Nhà cung cấp', width: 200 },
  { field: 'itemCode', headerName: 'Mã hàng', width: 140 },
  { field: 'itemName', headerName: 'Tên hàng', flex: 1, minWidth: 180 },
  { field: 'quantity', headerName: 'SL chưa nhận', width: 120, type: 'rightAligned', valueFormatter: (p) => fmtNumber(p.value as number) },
  { field: 'unitPrice', headerName: 'Đơn giá', width: 110, type: 'rightAligned', valueFormatter: (p) => fmtNumber(p.value as number) },
];

interface PickOrderModalProps {
  lines: OpenOrderLine[];
  loading: boolean;
  onPick: (lines: OpenOrderLine[]) => void;
  onClose: () => void;
}

/** [GIẢ ĐỊNH] Chọn dòng đơn mua còn thiếu hàng để đưa vào chứng từ (chưa có ảnh hộp thoại của MISA). */
export function PickOrderModal({ lines, loading, onPick, onClose }: PickOrderModalProps) {
  const [picked, setPicked] = useState<OpenOrderLine[]>([]);
  // Một chứng từ mua chỉ của một nhà cung cấp.
  const mixed = new Set(picked.map((l) => l.supplierId)).size > 1;
  return (
    <Modal
      open
      title="Chọn đơn mua hàng"
      width="min(1180px, 97vw)"
      okText="Đồng ý"
      cancelText="Hủy bỏ"
      okButtonProps={{ disabled: picked.length === 0 || mixed }}
      onCancel={onClose}
      onOk={() => {
        onPick(picked);
        onClose();
      }}
    >
      <div className="group-picker">
        <DataGrid<OpenOrderLine>
          rowData={lines}
          columnDefs={columns}
          loading={loading}
          getRowId={(p) => p.data.id}
          rowSelection={MULTI_SELECT}
          onSelectionChanged={(e) => setPicked(e.api.getSelectedRows())}
        />
      </div>
      {mixed && <p className="report-params-error">Đang chọn đơn của nhiều nhà cung cấp. Một chứng từ chỉ lấy đơn của một nhà cung cấp.</p>}
    </Modal>
  );
}
