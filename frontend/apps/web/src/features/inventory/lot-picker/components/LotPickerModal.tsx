import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ColDef } from 'ag-grid-community';
import { allocateLots, type AvailableLot, type LotPick } from '@foodland/shared';
import { DataGrid } from '@/shared/grid';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { fmtDate, fmtNumber } from '@/shared/lib/format';
import { Button, InputNumber, Modal, useAppApi } from '@/shared/ui';
import { lotPickerApi, type LotHolderKind } from '../api/lotPickerApi';

/** Bấm vào dòng hay ô tích đều là tích thêm hoặc bỏ tích, không làm mất phiếu đã tích. */
const MULTI_SELECT = { mode: 'multiRow', enableClickSelection: true, enableSelectionWithoutKeys: true } as const;
/** Chỉ có một phiếu (đã tích sẵn): bấm vào dòng không làm bỏ tích. */
const ONLY_LOT = { mode: 'multiRow', enableClickSelection: true } as const;

const number = {
  type: 'rightAligned',
  valueFormatter: (p: { value: unknown }) => fmtNumber(p.value as number),
};
const date = { valueFormatter: (p: { value: unknown }) => fmtDate(p.value as string | null) };

type LotRow = AvailableLot & { picked?: number };

const columns: ColDef<LotRow>[] = [
  { field: 'receiptNo', headerName: 'Số phiếu nhập', width: 140 },
  { field: 'picked', headerName: 'Số lượng lấy', width: 130, ...number, cellClass: 'ag-right-aligned-cell picker-taken' },
  { field: 'receiptDate', headerName: 'Ngày chứng từ', width: 130, ...date },
  { field: 'warehouseCode', headerName: 'Kho', width: 90 },
  { field: 'unit', headerName: 'Đơn vị tính', width: 110 },
  { field: 'receivedQuantity', headerName: 'Số lượng nhập', width: 130, ...number },
  { field: 'remaining', headerName: 'Số lượng tồn', width: 130, ...number },
  { field: 'costBeforeTax', headerName: 'Giá gốc', width: 110, ...number },
  { field: 'costTax', headerName: 'Tiền thuế', width: 100, ...number },
  { field: 'costShipping', headerName: 'Phí vận chuyển', width: 130, ...number },
  { field: 'unitCost', headerName: 'Giá nhập', width: 110, ...number },
  { field: 'value', headerName: 'Giá trị tồn', width: 130, ...number },
  { field: 'lotNo', headerName: 'Số lô', width: 100 },
  { field: 'expiryDate', headerName: 'Hạn dùng', width: 110, ...date },
  // Chưa có đơn vị chuyển đổi nên theo đơn vị chính cũng là số trên.
  { field: 'unit', colId: 'mainUnit', headerName: 'Đơn vị chính', width: 120 },
  { field: 'remaining', colId: 'mainRemaining', headerName: 'Số lượng tồn theo ĐVC', width: 190, ...number },
  { field: 'unitCost', colId: 'mainCost', headerName: 'Giá nhập theo ĐVC', width: 160, ...number },
];

interface LotPickerModalProps {
  itemId: string;
  itemCode: string;
  itemName: string;
  /** Phiếu dòng đang lấy, chọn sẵn khi mở lại. */
  currentLotId?: string | null;
  /** Không lấy được từ phiếu nào (hoặc chưa muốn) thì đánh dấu chờ hàng. Bỏ trống = không được chờ. */
  onWaiting?: (quantity: number) => void;
  /** Số cần xuất của dòng. */
  needed: number;
  /** Số các dòng khác trên chứng từ đang lập đã lấy của từng phiếu nhập. */
  taken: Record<string, number>;
  /** Chứng từ đang sửa: số nó đang giữ được coi là còn tồn. */
  exceptVoucherId?: string;
  exceptKind?: LotHolderKind;
  onPick: (picks: LotPick[], shortfall: number) => void;
  onClose: () => void;
}

/**
 * "Chọn chứng từ nhập": chọn đích danh một hoặc nhiều phiếu nhập để xuất. F8 chọn, Ctrl+F2 xem số tồn.
 */
export function LotPickerModal({
  itemId,
  itemCode,
  itemName,
  needed: initialNeeded,
  currentLotId,
  taken,
  exceptVoucherId,
  exceptKind,
  onPick,
  onWaiting,
  onClose,
}: LotPickerModalProps) {
  const { message } = useAppApi();
  const lots = useQuery({
    queryKey: ['stock', 'lots', itemId, exceptVoucherId, exceptKind],
    queryFn: () => lotPickerApi.availableLots(itemId, exceptVoucherId, exceptKind),
    staleTime: 0,
  });
  const rows = useMemo(
    () =>
      (lots.data ?? [])
        .map((lot) => {
          const remaining = lot.remaining - (taken[lot.id] ?? 0);
          return { ...lot, remaining, value: remaining * lot.unitCost };
        })
        .filter((lot) => lot.remaining > 0),
    [lots.data, taken],
  );
  // Thứ tự người dùng tích.
  const [order, setOrder] = useState<string[]>([]);
  const selected = order.flatMap((id) => rows.find((lot) => lot.id === id) ?? []);
  // Vừa chọn mã hàng thì số lượng chưa nhập, gõ ngay tại đây.
  const [needed, setNeeded] = useState(initialNeeded);
  // Phiếu không đủ số cần được lấy hết trước, phần còn lại mới lấy từ phiếu đủ `[XÁC NHẬN]` 04/12/2026.
  // Cùng loại thì theo thứ tự tích.
  const partialFirst = [
    ...selected.filter((lot) => lot.remaining < needed),
    ...selected.filter((lot) => lot.remaining >= needed),
  ];
  const { picks, shortfall } = allocateLots(needed, partialFirst);
  const gridRows: LotRow[] = rows.map((lot) => ({ ...lot, picked: picks.find((p) => p.lot.id === lot.id)?.quantity }));
  const quantityInput = useRef<HTMLDivElement>(null);

  const confirm = () => {
    if (picks.length === 0) return;
    onPick(picks, shortfall);
    onClose();
  };
  const showTotal = () => {
    const total = rows.reduce((sum, l) => sum + l.remaining, 0);
    void message.info(`${itemCode}: còn tồn ${fmtNumber(total)} ở các phiếu nhập.`);
  };
  useHotkey('f8', confirm);
  const sum = (of: (lot: AvailableLot) => number) => rows.reduce((total, lot) => total + of(lot), 0);
  const totalRow = [
    {
      id: '__total__',
      receiptNo: `Số dòng = ${rows.length}`,
      receivedQuantity: sum((l) => l.receivedQuantity),
      remaining: sum((l) => l.remaining),
      value: sum((l) => l.value),
      picked: picks.length > 0 ? needed - shortfall : undefined,
      unitCost: null,
      costBeforeTax: null,
      costTax: null,
      costShipping: null,
    } as unknown as LotRow,
  ];
  useHotkey('ctrl+f2', showTotal);

  return (
    <Modal
      open
      title="Chọn chứng từ mua, nhập VTHH"
      width="min(1180px, 95vw)"
      onCancel={onClose}
      // Mở xong thì đặt con trỏ vào ô số lượng để gõ luôn.
      afterOpenChange={(open) => open && quantityInput.current?.querySelector('input')?.focus()}
      footer={[
        onWaiting && (
          <Button
            key="waiting"
            disabled={!(needed > 0)}
            onClick={() => {
              onWaiting(needed);
              onClose();
            }}
          >
            Chờ hàng về
          </Button>
        ),
        <Button key="cancel" onClick={onClose}>
          Hủy bỏ
        </Button>,
        <Button key="ok" type="primary" disabled={picks.length === 0} onClick={confirm}>
          Đồng ý (F8)
        </Button>,
      ]}
    >
      <div className="picker-head">
        <span>
          Mã hàng: <b>{itemCode}</b>
        </span>
        <span>
          Tên hàng: <b>{itemName}</b>
        </span>
        <div ref={quantityInput}>
          Số lượng cần xuất{' '}
          <InputNumber
            min={0}
            value={needed}
            aria-label="Số lượng cần xuất"
            onFocus={(event) => event.target.select()}
            onChange={(value) => setNeeded(Number(value) || 0)}
            onPressEnter={confirm}
          />
        </div>
      </div>
      <div className="group-picker">
        <DataGrid<LotRow>
          rowData={gridRows}
          columnDefs={columns}
          loading={lots.isFetching}
          getRowId={(p) => p.data.id}
          rowSelection={rows.length > 1 ? MULTI_SELECT : ONLY_LOT}
          pinnedBottomRowData={totalRow}
          onRowSelected={(e) => {
            const id = e.data?.id;
            if (!id || e.node.rowPinned) return;
            const checked = e.node.isSelected();
            setOrder((current) =>
              checked ? (current.includes(id) ? current : [...current, id]) : current.filter((x) => x !== id),
            );
          }}
          // Bấm đúp khi chưa tích phiếu nào khác: lấy ngay phiếu đó.
          onRowDoubleClicked={(e) => {
            if (!e.data || e.node.rowPinned || order.some((id) => id !== e.data!.id)) return;
            const single = allocateLots(needed, [e.data]);
            if (single.picks.length === 0) return;
            onPick(single.picks, single.shortfall);
            onClose();
          }}
          // Chỉ tích sẵn phiếu dòng đang lấy, hoặc khi chỉ có một phiếu; còn lại để người dùng tự chọn.
          onFirstDataRendered={(e) => {
            const only = e.api.getDisplayedRowCount() === 1 ? e.api.getDisplayedRowAtIndex(0) : undefined;
            ((currentLotId && e.api.getRowNode(currentLotId)) || only)?.setSelected(true);
          }}
        />
      </div>
      <div className="picker-note">
        {!lots.isFetching && rows.length === 0 ? (
          <span className="picker-short">
            Mặt hàng này không còn tồn.{onWaiting && ' Bấm "Chờ hàng về" nếu vẫn bán.'}
          </span>
        ) : (
          <>
            Đã chọn đủ <b>{fmtNumber(needed - shortfall)}</b>
            {shortfall > 0 && (
              <span className="picker-short">
                {' '}
                · còn thiếu <b>{fmtNumber(shortfall)}</b>
              </span>
            )}
            {picks.length > 1 && (
              <span> · tách thành {picks.length} dòng: {picks.map((p) => `${p.lot.receiptNo} (${fmtNumber(p.quantity)})`).join(', ')}</span>
            )}
          </>
        )}
      </div>
      <div className="picker-note">Phiếu không đủ số được lấy hết trước, phần còn thiếu lấy từ phiếu tích thêm. Phiếu có hàng hết hạn sớm nhất ở trên cùng. Ctrl+F2: xem tổng số tồn.</div>
    </Modal>
  );
}
