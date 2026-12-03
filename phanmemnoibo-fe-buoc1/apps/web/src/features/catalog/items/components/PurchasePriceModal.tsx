import { useState } from 'react';
import type { ColDef } from 'ag-grid-community';
import { CURRENCIES, uid, type PurchasePrice } from '@foodland/shared';
import { EditableListGrid } from '@/shared/grid';
import { fmtNumber } from '@/shared/lib/format';
import { Modal, useAppApi } from '@/shared/ui';

const MAIN_ID = '__main__';

const buildColumns = (units: string[]): ColDef<PurchasePrice>[] => [
  {
    field: 'currencyCode',
    headerName: 'Loại tiền',
    width: 100,
    cellEditor: 'agSelectCellEditor',
    cellEditorParams: { values: CURRENCIES },
  },
  {
    field: 'unit',
    headerName: 'Đơn vị tính',
    width: 120,
    cellEditor: 'agSelectCellEditor',
    cellEditorParams: { values: units },
  },
  {
    field: 'price',
    headerName: 'Đơn giá',
    flex: 1,
    type: 'rightAligned',
    cellEditor: 'agNumberCellEditor',
    cellEditorParams: { min: 0 },
    valueFormatter: (p) => fmtNumber(p.value as number | null),
  },
];

interface PurchasePriceModalProps {
  title: string;
  mainUnit: string;
  /** Các đơn vị chọn được: ĐVT chính và đơn vị chuyển đổi. */
  units: string[];
  /** Đơn giá VND theo ĐVT chính. */
  mainPrice: number;
  otherPrices: PurchasePrice[];
  /** Không truyền = chỉ xem. */
  onSave?: (mainPrice: number, otherPrices: PurchasePrice[]) => void;
  onClose: () => void;
}

/** "Danh sách đơn giá mua cố định / gần nhất", theo ảnh MISA. */
export function PurchasePriceModal({
  title,
  mainUnit,
  units,
  mainPrice,
  otherPrices,
  onSave,
  onClose,
}: PurchasePriceModalProps) {
  const { message } = useAppApi();
  const [columns] = useState(() => buildColumns(units.length > 0 ? units : ['']));
  const [rows, setRows] = useState<PurchasePrice[]>(() => [
    { id: MAIN_ID, currencyCode: 'VND', unit: mainUnit, price: mainPrice },
    ...otherPrices,
  ]);

  const confirm = () => {
    const keys = rows.map((r) => `${r.currencyCode}|${r.unit || mainUnit}`);
    if (new Set(keys).size !== keys.length) {
      message.error('Trùng loại tiền và đơn vị tính.');
      return;
    }
    const isMain = (r: PurchasePrice) => r.currencyCode === 'VND' && (!r.unit || r.unit === mainUnit);
    onSave?.(
      rows.find(isMain)?.price ?? 0,
      rows.filter((r) => !isMain(r)),
    );
    onClose();
  };

  return (
    <Modal
      open
      title={title}
      width={420}
      okText="Đồng ý"
      cancelText="Hủy bỏ"
      okButtonProps={{ disabled: !onSave }}
      onOk={confirm}
      onCancel={onClose}
    >
      <EditableListGrid<PurchasePrice>
        rows={rows}
        columns={columns}
        createRow={() => ({ id: uid(), currencyCode: 'VND', unit: '', price: 0 })}
        onChange={setRows}
        readOnly={!onSave}
        height={220}
      />
    </Modal>
  );
}
