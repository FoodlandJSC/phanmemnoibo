import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ColDef } from 'ag-grid-community';
import type { ReferenceDoc } from '@foodland/shared';
import { DataGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, ISO_DATE } from '@/shared/lib/format';
import { toSlug } from '@/shared/lib/slug';
import { AutoComplete, Modal, PeriodFilterBar, Select, type PeriodValue } from '@/shared/ui';
import { referenceApi } from '../api/referenceApi';

const MULTI_SELECT = { mode: 'multiRow' } as const;

type SearchBy = 'typeName' | 'voucherNo' | 'invoiceNo' | 'objectName';
const SEARCH_OPTIONS: { value: SearchBy; label: string }[] = [
  { value: 'typeName', label: 'Loại chứng từ' },
  { value: 'voucherNo', label: 'Số chứng từ' },
  { value: 'invoiceNo', label: 'Số hóa đơn' },
  { value: 'objectName', label: 'Đối tượng' },
];

const date = { width: 140, valueFormatter: (p: { value: unknown }) => fmtDate(p.value as string | null) };
const columns: ColDef<ReferenceDoc>[] = [
  { field: 'postingDate', headerName: 'Ngày hạch toán', ...date },
  { field: 'voucherDate', headerName: 'Ngày chứng từ', ...date },
  { field: 'voucherNo', headerName: 'Số chứng từ', width: 130 },
  { field: 'description', headerName: 'Diễn giải', flex: 1, minWidth: 220 },
];

function thisMonth(): PeriodValue {
  return { period: 'thisMonth', from: dayjs().startOf('month'), to: dayjs().endOf('month') };
}

interface ReferencePickerModalProps {
  /** Số chứng từ đã tham chiếu. */
  picked: string[];
  onPick: (voucherNos: string[]) => void;
  onClose: () => void;
}

/** "Chọn chứng từ tham chiếu" theo ảnh MISA. */
export function ReferencePickerModal({ picked, onPick, onClose }: ReferencePickerModalProps) {
  const docs = useQuery({ queryKey: ['reference-docs'], queryFn: referenceApi.list, staleTime: 0 });
  const [period, setPeriod] = useState<PeriodValue>(thisMonth);
  const [searchBy, setSearchBy] = useState<SearchBy>('typeName');
  const [value, setValue] = useState('');
  const [applied, setApplied] = useState(() => ({ period: thisMonth(), searchBy: 'typeName' as SearchBy, value: '' }));
  const [selected, setSelected] = useState<ReferenceDoc[]>([]);

  const rows = useMemo(() => {
    const from = applied.period.from.format(ISO_DATE);
    const to = applied.period.to.format(ISO_DATE);
    const needle = toSlug(applied.value);
    return (docs.data ?? []).filter(
      (d) =>
        d.postingDate >= from &&
        d.postingDate <= to &&
        !picked.includes(d.voucherNo) &&
        (!needle || toSlug(d[applied.searchBy]).includes(needle)),
    );
  }, [docs.data, applied, picked]);

  const suggestions = [...new Set((docs.data ?? []).map((d) => d[searchBy]).filter(Boolean))]
    .slice(0, 200)
    .map((text) => ({ value: text }));

  return (
    <Modal
      open
      title="Chọn chứng từ tham chiếu"
      width="min(900px, 95vw)"
      okText="Đồng ý"
      cancelText="Hủy bỏ"
      okButtonProps={{ disabled: selected.length === 0 }}
      onCancel={onClose}
      onOk={() => {
        onPick(selected.map((d) => d.voucherNo));
        onClose();
      }}
    >
      <div className="filter-bar">
        <label>Tìm theo</label>
        <Select
          size="small"
          style={{ width: 160 }}
          value={searchBy}
          options={SEARCH_OPTIONS}
          onChange={(next: SearchBy) => {
            setSearchBy(next);
            setValue('');
          }}
        />
        <label>Giá trị</label>
        <AutoComplete size="small" style={{ width: 300 }} value={value} options={suggestions} onChange={setValue} />
      </div>
      <PeriodFilterBar value={period} onChange={setPeriod} onFetch={() => setApplied({ period, searchBy, value })} />
      <div className="group-picker">
        <DataGrid<ReferenceDoc>
          rowData={rows}
          columnDefs={columns}
          loading={docs.isFetching}
          getRowId={(p) => p.data.id}
          rowSelection={MULTI_SELECT}
          onSelectionChanged={(e) => setSelected(e.api.getSelectedRows())}
        />
      </div>
    </Modal>
  );
}
