import { useState } from 'react';
import { EmployeeSelect } from '@/features/catalog/employees';
import { ImportExcelModal } from '@/shared/import';
import { ISO_DATE } from '@/shared/lib/format';
import { DatePicker, Radio } from '@/shared/ui';
import type { Dayjs } from 'dayjs';

/** "Nhập từ Excel" của tồn đầu kỳ: cần thêm người thực hiện và ngày nhập kho cho dòng không ghi ngày. */
export function OpeningStockImport({ defaultDate, performer, onClose }: { defaultDate: Dayjs; performer: string | null; onClose: () => void }) {
  const [performerId, setPerformerId] = useState<string | null>(performer);
  const [date, setDate] = useState<Dayjs | null>(defaultDate);
  // File MISA ghi giá trị chưa thuế; file xuất từ trang Tồn kho của phần mềm là giá đã gồm thuế.
  const [valuesIncludeVat, setValuesIncludeVat] = useState(false);
  return (
    <ImportExcelModal
      entity="opening-stock"
      onClose={onClose}
      params={{ performerId: performerId ?? undefined, receiptDate: date?.format(ISO_DATE), valuesIncludeVat }}
      missing={!performerId || !date ? 'Chọn ngày nhập kho và người thực hiện để kiểm tra file.' : undefined}
      extra={
        <>
          <div className="filter-bar">
            <label htmlFor="import-date">Ngày nhập kho (*)</label>
            <DatePicker id="import-date" size="small" format="DD/MM/YYYY" value={date} onChange={setDate} />
            <label htmlFor="import-performer">Người thực hiện (*)</label>
            <div style={{ width: 300 }}>
              <EmployeeSelect id="import-performer" value={performerId} onChange={setPerformerId} />
            </div>
          </div>
          <div className="filter-bar">
            <label>Giá trị trong file</label>
            <Radio.Group
              value={valuesIncludeVat}
              onChange={(e) => setValuesIncludeVat(e.target.value as boolean)}
              options={[
                { value: false, label: 'Chưa gồm thuế GTGT (file MISA)' },
                { value: true, label: 'Đã gồm thuế' },
              ]}
            />
          </div>
        </>
      }
    />
  );
}
