import { useMemo, useState } from 'react';
import { CloseCircleOutlined, SaveOutlined } from '@ant-design/icons';
import {
  createEmptyToolAllocation,
  createEmptyToolUsage,
  toolPeriodAmount,
  uid,
  type ToolAllocation,
  type ToolBulkRow,
  type ToolSource,
  type ToolSourceLine,
  type ToolUsage,
} from '@foodland/shared';
import { useToolTypes } from '@/features/ccdc/tool-types';
import { useAccounts } from '@/features/catalog/accounts';
import { useDepartments } from '@/features/catalog/departments';
import { useExpenseItems } from '@/features/catalog/expense-items';
import { EditableListGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { Button, Modal, Tabs, useAppApi, withAccess } from '@/shared/ui';
import { toolsApi } from '../api/toolsApi';
import { bulkColumns } from '../config/bulkColumns';
import { allocationColumns, usageColumns } from '../config/gridColumns';
import { useCreateManyTools } from '../hooks/useTools';
import { DecreasedAssetsModal, SourceLinesModal } from './SourcePickers';

const newRow = (): ToolBulkRow => ({
  id: uid(),
  voucherNo: '',
  recordDate: dayjs().format(ISO_DATE),
  code: '',
  name: '',
  typeId: null,
  groupName: '',
  reason: '',
  unit: '',
  quantity: 1,
  unitPrice: 0,
  amount: 0,
  periods: 1,
  periodAmount: 0,
  pendingAccount: '242',
  usages: [],
  allocations: [],
  sources: [],
});

/** Đơn giá, thành tiền, số kỳ và số tiền phân bổ tính qua lại, giống form Ghi tăng một CCDC. */
function recompute(row: ToolBulkRow, field: string): ToolBulkRow {
  let { amount, unitPrice } = row;
  const periods = Number(row.periods) || 0;
  if (field === 'quantity' || field === 'unitPrice') {
    amount = (Number(row.quantity) || 0) * (Number(row.unitPrice) || 0);
    return { ...row, amount, periodAmount: toolPeriodAmount(amount, periods) };
  }
  if (field === 'amount') {
    unitPrice = row.quantity > 0 ? Math.round((Number(row.amount) || 0) / row.quantity) : 0;
    return { ...row, unitPrice, periodAmount: toolPeriodAmount(Number(row.amount) || 0, periods) };
  }
  if (field === 'periods') return { ...row, periodAmount: toolPeriodAmount(Number(row.amount) || 0, periods) };
  return row;
}

/** Menu trái "Ghi tăng CCDC hàng loạt" (ảnh MISA 14/12/2026): nhiều CCDC cùng lúc, mỗi dòng một chứng từ ghi tăng. */
function BulkIncreaseModalView({ onClose }: { onClose: () => void }) {
  const { message } = useAppApi();
  const types = useToolTypes();
  const departments = useDepartments();
  const accounts = useAccounts();
  const expenseItems = useExpenseItems();
  const save = useCreateManyTools();
  const [rows, setRows] = useState<ToolBulkRow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [picker, setPicker] = useState<'lines' | 'assets' | null>(null);

  const typeList = useMemo(() => (types.data ?? []).filter((t) => t.isActive), [types.data]);
  const departmentCodes = useMemo(() => (departments.data ?? []).filter((d) => d.isActive).map((d) => d.code), [departments.data]);
  const departmentName = (code: string) => departments.data?.find((d) => d.code === code)?.name ?? '';
  const expenseAccounts = useMemo(() => (accounts.data ?? []).map((a) => a.code).filter((c) => /^(6|154|241|242|811)/.test(c)), [accounts.data]);
  const expenseCodes = useMemo(() => (expenseItems.data ?? []).filter((x) => x.isActive).map((x) => x.code), [expenseItems.data]);
  const pendingAccounts = useMemo(() => (accounts.data ?? []).map((a) => a.code).filter((c) => /^(242|142|1421)/.test(c)).concat(['242']).filter((c, i, all) => all.indexOf(c) === i), [accounts.data]);

  const columns = useMemo(() => bulkColumns(typeList, pendingAccounts), [typeList, pendingAccounts]);
  const usageCols = useMemo(() => usageColumns(true, departmentCodes), [departmentCodes]);
  const allocationCols = useMemo(() => allocationColumns(true, departmentCodes, expenseAccounts, expenseCodes), [departmentCodes, expenseAccounts, expenseCodes]);

  const selected = rows.find((r) => r.id === selectedId);
  const patch = (id: string, change: Partial<ToolBulkRow>) => setRows((current) => current.map((r) => (r.id === id ? { ...r, ...change } : r)));

  /** Các ô số của dòng vừa sửa tính lại. */
  const changeRows = (next: ToolBulkRow[], edited?: { id: string; field: string }) =>
    setRows(next.map((row) => (edited && row.id === edited.id ? recompute(row, edited.field) : row)));

  const withDepartment =
    <T extends { id: string }>(key: 'usages' | 'allocations', codeField: keyof T, nameField: keyof T) =>
    (next: T[], edited?: { id: string; field: string }) => {
      if (!selected) return;
      const rowsOf = edited?.field === codeField ? next.map((r) => (r.id === edited.id ? { ...r, [nameField]: departmentName(String(r[codeField])) } : r)) : next;
      patch(selected.id, { [key]: rowsOf } as Partial<ToolBulkRow>);
    };

  const pickLines = (lines: ToolSourceLine[]) => {
    const added = lines.map((line): ToolBulkRow => {
      const sources: ToolSource[] = (line.parts ?? [line]).map((l) => ({
        id: uid(),
        voucherDate: l.voucherDate,
        voucherNo: l.voucherNo,
        description: l.itemName,
        debitAccount: l.debitAccount,
        creditAccount: l.creditAccount,
        amount: l.amount,
      }));
      return {
        ...newRow(),
        name: line.itemName,
        unit: line.unit,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        amount: line.amount,
        periodAmount: toolPeriodAmount(line.amount, 1),
        sources,
      };
    });
    setRows((current) => [...current, ...added]);
  };

  const takenCodes = () => ({ codes: rows.map((r) => r.code).filter(Boolean), voucherNos: rows.map((r) => r.voucherNo).filter(Boolean) });

  /** "Sinh mã CCDC" / "Sinh số CT": chỉ điền cho dòng còn trống, không đè số đã nhập. */
  const generate = async (field: 'code' | 'voucherNo') => {
    const blanks = rows.filter((r) => !r[field].trim());
    if (blanks.length === 0) {
      message.info('Các dòng đã có đủ số.');
      return;
    }
    const made = await toolsApi.nextCodes(blanks.length, takenCodes());
    const values = field === 'code' ? made.codes : made.voucherNos;
    const byId = new Map(blanks.map((r, i) => [r.id, values[i]!]));
    setRows((current) => current.map((r) => (byId.has(r.id) ? { ...r, [field]: byId.get(r.id)! } : r)));
  };

  const submit = async () => {
    try {
      const made = await save.mutateAsync(rows);
      message.success(`Đã ghi tăng ${made.length} công cụ dụng cụ.`);
      onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không ghi tăng được.');
    }
  };

  return (
    <Modal open title="Ghi tăng CCDC hàng loạt" width="min(1240px, 97vw)" footer={null} maskClosable={false} onCancel={onClose} style={{ top: 12 }}>
      <div className="tool-sources">
        <span>Lấy CCDC từ chứng từ xuất kho/ mua hàng</span>
        <Button size="small" aria-label="Chọn từ chứng từ xuất kho, mua hàng" onClick={() => setPicker('lines')}>
          ...
        </Button>
        <span>Lấy CCDC từ chứng từ ghi giảm TSCĐ</span>
        <Button size="small" aria-label="Chọn từ chứng từ ghi giảm tài sản cố định" onClick={() => setPicker('assets')}>
          ...
        </Button>
        <Button size="small" onClick={() => void generate('code')}>
          Sinh mã CCDC
        </Button>
        <Button size="small" onClick={() => void generate('voucherNo')}>
          Sinh số CT ghi tăng
        </Button>
      </div>
      <EditableListGrid<ToolBulkRow>
        rows={rows}
        columns={columns}
        createRow={newRow}
        onChange={changeRows}
        onSelect={setSelectedId}
        height={300}
      />
      <Tabs
        size="small"
        items={[
          {
            key: 'usage',
            label: '1. Đơn vị sử dụng',
            children: (
              <EditableListGrid<ToolUsage>
                key={selected?.id ?? 'none'}
                rows={selected?.usages ?? []}
                columns={usageCols}
                createRow={createEmptyToolUsage}
                onChange={withDepartment<ToolUsage>('usages', 'departmentCode', 'departmentName')}
                readOnly={!selected}
                height={170}
              />
            ),
          },
          {
            key: 'allocation',
            label: '2. Thiết lập phân bổ',
            children: (
              <EditableListGrid<ToolAllocation>
                key={selected?.id ?? 'none'}
                rows={selected?.allocations ?? []}
                columns={allocationCols}
                createRow={createEmptyToolAllocation}
                onChange={withDepartment<ToolAllocation>('allocations', 'objectCode', 'objectName')}
                readOnly={!selected}
                height={170}
              />
            ),
          },
        ]}
      />
      <p className="cost-pick-note">
        Bấm một dòng ở lưới trên để khai đơn vị sử dụng và thiết lập phân bổ cho dòng đó. Nút "Sinh mã CCDC" và "Sinh số CT ghi tăng" chỉ điền cho các dòng còn trống. Cả lô được ghi tăng cùng lúc; một dòng sai thì không dòng nào được ghi.
      </p>
      <div className="form-footer">
        <Button type="primary" icon={<SaveOutlined />} loading={save.isPending} disabled={rows.length === 0} onClick={() => void submit()}>
          Ghi tăng
        </Button>
        <Button icon={<CloseCircleOutlined />} onClick={onClose}>
          Hủy bỏ
        </Button>
      </div>
      {picker === 'lines' && <SourceLinesModal allowMerge onPick={pickLines} onClose={() => setPicker(null)} />}
      {picker === 'assets' && <DecreasedAssetsModal onClose={() => setPicker(null)} />}
    </Modal>
  );
}

export const BulkIncreaseModal = withAccess(['tools'], BulkIncreaseModalView);
