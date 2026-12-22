import type { ColDef } from 'ag-grid-community';
import {
  SHIPMENT_STATUS_LABELS,
  type DriverVehicle,
  type Shipment,
  type ShipmentLine,
} from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, fmtNumber } from '@/shared/lib/format';
import { vehicleLabel } from './board';

export type ShipmentRow = Shipment & { totalLabel?: string };

export const fmtDateTime = (value: string | null | undefined) =>
  value ? dayjs(value).format('DD/MM/YYYY HH:mm') : '';

const dateTime = {
  width: 140,
  valueFormatter: (p: { value: unknown }) => fmtDateTime(p.value as string | null),
};

export const shipmentColumns: ColDef<ShipmentRow>[] = [
  {
    colId: 'status',
    headerName: 'Tình trạng',
    width: 145,
    valueGetter: (p) =>
      p.data && !p.data.totalLabel ? SHIPMENT_STATUS_LABELS[p.data.status] : p.data?.totalLabel,
    cellClass: (p) => (p.node.rowPinned ? '' : `delivery-${p.data?.status}`),
  },
  {
    field: 'voucherDate',
    headerName: 'Ngày chứng từ',
    width: 115,
    cellDataType: 'dateString',
    valueFormatter: (p) => fmtDate(p.value as string | null),
  },
  { field: 'voucherNo', headerName: 'Số chứng từ', width: 110 },
  { field: 'customerName', headerName: 'Khách hàng', width: 200 },
  { field: 'deliverer', headerName: 'Người giao', width: 130 },
  {
    field: 'vehicle',
    headerName: 'Phương tiện',
    width: 110,
    valueFormatter: (p) => vehicleLabel(p.value as DriverVehicle | null),
  },
  { field: 'pickedAt', headerName: 'Kho lấy hàng xong', ...dateTime },
  { field: 'shippedAt', headerName: 'Bắt đầu giao', ...dateTime },
  { field: 'deliveredAt', headerName: 'Giao xong', ...dateTime },
  { field: 'confirmedBy', headerName: 'Người xác nhận', width: 135 },
  { field: 'phone', headerName: 'Điện thoại', width: 120 },
  { field: 'address', headerName: 'Địa chỉ giao', width: 220 },
  { field: 'salesPersonName', headerName: 'NV bán hàng', width: 150 },
  { field: 'note', headerName: 'Ghi chú giao', flex: 1, minWidth: 180 },
];

export const shipmentLineColumns: ColDef<ShipmentLine>[] = [
  { field: 'itemCode', headerName: 'Mã hàng', width: 150 },
  { field: 'itemName', headerName: 'Tên hàng', flex: 1, minWidth: 220 },
  { field: 'unit', headerName: 'ĐVT', width: 90 },
  {
    field: 'quantity',
    headerName: 'Số lượng',
    width: 110,
    type: 'rightAligned',
    valueFormatter: (p) => fmtNumber(p.value as number),
  },
  { field: 'warehouseCode', headerName: 'Kho', width: 100 },
  {
    field: 'waiting',
    headerName: 'Tình trạng hàng',
    width: 140,
    valueGetter: (p) => (p.data?.waiting ? 'Chờ hàng về' : 'Có hàng'),
  },
];
