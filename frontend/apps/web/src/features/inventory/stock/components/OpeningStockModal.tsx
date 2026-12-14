import { useEffect, useMemo, useState } from 'react';
import { CloseCircleOutlined, PlusOutlined, SaveOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import { openingMainQuantity, uid, type ItemRow, type OpeningStockLine } from '@foodland/shared';
import { useItemCategories } from '@/features/catalog/item-categories';
import { itemLookup, useItems } from '@/features/catalog/items';
import { EmployeeSelect, useEmployees } from '@/features/catalog/employees';
import { useAllWarehouses } from '@/features/catalog/warehouses';
import { EditableListGrid, expiryDateColumn } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { Button, Modal, Select, useAppApi, SaveButton } from '@/shared/ui';
import { useOpeningStock, useSaveOpeningStock } from '../hooks/useStock';

type Row = OpeningStockLine & { totalLabel?: string };

/** [GIẢ ĐỊNH] Ngày nhập kho mặc định của tồn đầu kỳ: 31/12 năm trước. */
const defaultDate = () => dayjs().subtract(1, 'year').endOf('year').format(ISO_DATE);

const number = (field: keyof OpeningStockLine, headerName: string, width = 120): ColDef<Row> => ({
  field,
  headerName,
  width,
  type: 'rightAligned',
  cellEditor: 'agNumberCellEditor',
  valueFormatter: (p) => fmtNumber(p.value as number | null),
  // Số âm được (dữ liệu MISA có dòng tồn âm); xóa trống ô thì coi là 0.
  valueSetter: (p) => {
    (p.data as unknown as Record<string, unknown>)[field] = Number(p.newValue ?? 0);
    return true;
  },
});

/** "Nhập tồn kho vật tư, hàng hóa": tồn đầu kỳ, mỗi dòng thành một lô nhập của trang Tồn kho. */
export function OpeningStockModal({ warehouseCode, onClose }: { warehouseCode: string | null; onClose: () => void }) {
  const { message } = useAppApi();
  const entries = useOpeningStock();
  const save = useSaveOpeningStock();
  const items = useItems();
  const warehouses = useAllWarehouses();
  const categories = useItemCategories();
  const [lines, setLines] = useState<Row[]>([]);
  const [kho, setKho] = useState<string | null>(warehouseCode);
  const [performerId, setPerformerId] = useState<string | null>(null);
  const employees = useEmployees();

  useEffect(() => {
    setLines((entries.data ?? []).map((l) => ({ ...l })));
  }, [entries.data]);

  const goods = useMemo(() => (items.data ?? []).filter((i) => i.type === 'goods' || i.type === 'product'), [items.data]);
  const shown = useMemo(() => (kho ? lines.filter((l) => l.warehouseCode === kho) : lines), [lines, kho]);

  const columns = useMemo<ColDef<Row>[]>(() => {
    const itemOf = (row: Row | undefined): ItemRow | undefined => goods.find((i) => i.id === row?.itemId);
    const groupNames = (row: Row | undefined) =>
      (itemOf(row)?.categoryCodes ?? []).map((code) => categories.data?.find((c) => c.code === code)?.name ?? code).join('; ');
    return [
      {
        field: 'receiptDate',
        headerName: 'Ngày nhập kho',
        width: 125,
        cellEditor: 'agDateStringCellEditor',
        valueFormatter: (p) => p.data?.totalLabel ?? fmtDate(p.value as string | null),
        valueSetter: (p) => {
          const value = p.newValue ? dayjs(p.newValue as string).format(ISO_DATE) : '';
          if (value === p.data.receiptDate) return false;
          p.data.receiptDate = value;
          return true;
        },
      },
      { field: 'receiptNo', headerName: 'Số phiếu nhập', width: 120 },
      { field: 'itemCode', headerName: 'Mã hàng', width: 130, ...itemLookup(goods) },
      { field: 'itemName', headerName: 'Tên hàng', width: 200, editable: false },
      { colId: 'group', headerName: 'Nhóm VTHH', width: 130, editable: false, valueGetter: (p) => groupNames(p.data) },
      {
        field: 'unit',
        headerName: 'ĐVT',
        width: 75,
        cellEditor: 'agSelectCellEditor',
        cellEditorParams: (p: { data: Row }) => {
          const item = itemOf(p.data);
          return { values: item ? [item.unit, ...item.unitConversions.map((u) => u.unit)] : [p.data.unit] };
        },
      },
      {
        field: 'warehouseCode',
        headerName: 'Mã kho',
        width: 90,
        cellEditor: 'agSelectCellEditor',
        cellEditorParams: { values: (warehouses.data ?? []).filter((w) => w.isActive).map((w) => w.code) },
      },
      number('quantity', 'Số lượng', 100),
      number('unitPrice', 'Đơn giá', 100),
      number('value', 'Giá trị tồn', 120),
      { field: 'lotNo', headerName: 'Số lô', width: 120 },
      expiryDateColumn<Row>(true),
      {
        colId: 'spec',
        headerName: 'Mã quy cách',
        width: 160,
        editable: false,
        cellRenderer: (p: { node: { rowPinned?: unknown }; data?: Row }) =>
          p.node.rowPinned || !p.data?.itemId ? null : <a onClick={() => message.info('Nhập mã quy cách chưa làm (chưa có ảnh màn hình này).')}>Nhập mã quy cách</a>,
      },
      { colId: 'mainUnit', headerName: 'Đơn vị chính (ĐVC)', width: 160, editable: false, valueGetter: (p) => itemOf(p.data)?.unit ?? '' },
      { ...number('rate', 'Tỷ lệ chuyển đổi', 140), editable: false },
      { field: 'operator', headerName: 'Phép tính', width: 100, editable: false },
      {
        colId: 'mainQuantity',
        headerName: 'Số lượng theo ĐVC',
        width: 160,
        editable: false,
        type: 'rightAligned',
        valueGetter: (p) => (p.data ? (p.data.totalLabel ? p.data.quantity : openingMainQuantity(p.data)) : 0),
        valueFormatter: (p) => fmtNumber(p.value as number),
      },
      {
        colId: 'performer',
        headerName: 'Người thực hiện',
        width: 200,
        editable: false,
        // Dòng mới chưa cất hiện người đang chọn ở đầu hộp.
        valueGetter: (p) => (p.data?.totalLabel ? '' : (employees.data?.find((e) => e.id === (p.data?.performerId ?? performerId))?.name ?? '')),
      },
    ];
  }, [goods, categories.data, warehouses.data, employees.data, performerId, message]);

  /** Sửa mã hàng, ĐVT, số lượng, đơn giá, giá trị thì tính lại các ô liên quan. */
  const apply = (row: Row, field: string): Row => {
    const item = goods.find((i) => (field === 'itemCode' ? i.code === row.itemCode : i.id === row.itemId));
    if (field === 'itemCode') {
      return {
        ...row,
        itemId: item?.id ?? null,
        itemName: item?.name ?? '',
        unit: item?.unit ?? '',
        rate: 1,
        operator: '*',
        warehouseCode: row.warehouseCode || (item?.warehouseCode ?? ''),
      };
    }
    if (field === 'unit') {
      const conversion = item?.unitConversions.find((u) => u.unit === row.unit);
      return { ...row, rate: conversion?.rate ?? 1, operator: conversion?.operator ?? '*' };
    }
    if (field === 'quantity' || field === 'unitPrice') return { ...row, value: Math.round((row.quantity || 0) * (row.unitPrice || 0)) };
    if (field === 'value') return { ...row, unitPrice: row.quantity ? row.value / row.quantity : 0 };
    return row;
  };

  const handleChange = (next: Row[], edited?: { id: string; field: string }) => {
    const changed = edited ? next.map((r) => (r.id === edited.id ? apply(r, edited.field) : r)) : next;
    setLines((current) => {
      const hidden = kho ? current.filter((l) => l.warehouseCode !== kho && !changed.some((r) => r.id === l.id)) : [];
      return [...hidden, ...changed];
    });
  };

  const createRow = (): Row => ({
    id: `lot-opening-${uid()}`,
    receiptDate: defaultDate(),
    receiptNo: 'OPN',
    itemId: null,
    itemCode: '',
    itemName: '',
    warehouseCode: kho ?? '',
    unit: '',
    quantity: 0,
    unitPrice: 0,
    value: 0,
    lotNo: '',
    expiryDate: null,
    rate: 1,
    operator: '*',
    performerId: null,
  });

  const totalRow = useMemo(
    () => [
      {
        id: '__total__',
        totalLabel: `Số dòng = ${shown.length}`,
        quantity: shown.reduce((s, l) => s + (l.quantity || 0), 0),
        value: shown.reduce((s, l) => s + (l.value || 0), 0),
      } as Row,
    ],
    [shown],
  );

  const handleSave = async () => {
    if (!performerId) {
      message.error('Chọn người thực hiện.');
      return;
    }
    try {
      await save.mutateAsync({ lines, performerId });
      message.success('Đã cất tồn đầu kỳ.');
      onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không cất được.');
    }
  };

  return (
    <Modal
      open
      title="Nhập tồn kho vật tư, hàng hóa"
      width="min(1400px, 97vw)"
      maskClosable={false}
      onCancel={onClose}
      footer={[
        <Button key="add" icon={<PlusOutlined />} disabled={!entries.data} onClick={() => handleChange([...shown, createRow()])}>
          Thêm dòng
        </Button>,
        <SaveButton key="save" icon={<SaveOutlined />} loading={save.isPending} disabled={!entries.data} onClick={() => void handleSave()}>
          Cất
        </SaveButton>,
        <Button key="close" icon={<CloseCircleOutlined />} onClick={onClose}>
          Đóng
        </Button>,
      ]}
    >
      <div className="filter-bar">
        <label>Kho</label>
        <Select
          size="small"
          allowClear
          showSearch
          placeholder="<<Tất cả>>"
          style={{ width: 160 }}
          value={kho}
          options={(warehouses.data ?? []).map((w) => ({ value: w.code }))}
          onChange={(value: string | undefined) => setKho(value ?? null)}
        />
        <span>({kho ? (warehouses.data?.find((w) => w.code === kho)?.name ?? '') : 'Tất cả'})</span>
        <label htmlFor="opening-performer">Người thực hiện (*)</label>
        <div style={{ width: 300 }}>
          <EmployeeSelect id="opening-performer" value={performerId} onChange={setPerformerId} />
        </div>
      </div>
      <EditableListGrid<Row> rows={shown} columns={columns} totalRow={totalRow} createRow={createRow} onChange={handleChange} height={440} />
    </Modal>
  );
}
