import { useMemo, useState } from 'react';
import { CloseCircleOutlined, QuestionCircleOutlined, SaveOutlined } from '@ant-design/icons';
import type { ColDef, ValueFormatterParams, ValueSetterParams } from 'ag-grid-community';
import { uid, type PartnerOpeningDetail, type PartnerOpeningInvoice, type PartnerOpeningRow } from '@foodland/shared';
import { useDepartments } from '@/features/catalog/departments';
import { useEmployees } from '@/features/catalog/employees';
import { EditableListGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { Button, Modal, Tabs, useAppApi, SaveButton } from '@/shared/ui';
import { openingApi } from '../api/openingApi';
import { KIND_TEXT } from '../config/kinds';
import { useOpeningMutation } from '../hooks/useOpening';

type DetailRow = PartnerOpeningDetail & { totalLabel?: string };
type InvoiceRow = PartnerOpeningInvoice & { totalLabel?: string };

const createDetail = (amounts = { debit: 0, credit: 0 }): DetailRow => ({
  id: `od-${uid()}`,
  employeeId: null,
  departmentCode: '',
  purchaseOrder: '',
  salesOrder: '',
  purchaseContract: '',
  salesContract: '',
  loanNo: '',
  ...amounts,
});

const createInvoice = (): InvoiceRow => ({ id: `oi-${uid()}`, date: '', docNo: '', dueDate: null, amount: 0, outstanding: 0, prepaid: 0, employeeId: null });

function money<T>(field: string, headerName: string): ColDef<T> {
  return {
    field: field as ColDef<T>['field'],
    headerName,
    width: 140,
    type: 'rightAligned',
    cellEditor: 'agNumberCellEditor',
    cellEditorParams: { min: 0 },
    valueFormatter: (p: ValueFormatterParams) => fmtNumber(p.value as number | null),
    valueSetter: (p: ValueSetterParams<T>) => {
      (p.data as Record<string, unknown>)[field] = Number(p.newValue ?? 0);
      return true;
    },
  };
}

function date<T>(field: string, headerName: string): ColDef<T> {
  return {
    field: field as ColDef<T>['field'],
    headerName,
    width: 160,
    cellEditor: 'agDateStringCellEditor',
    // Ngày hóa đơn là cột đầu nên mang chữ "Số dòng" của dòng tổng.
    valueFormatter: (p) => (field === 'date' ? (p.data as { totalLabel?: string }).totalLabel : undefined) ?? fmtDate(p.value as string | null),
    valueSetter: (p: ValueSetterParams<T>) => {
      const value = p.newValue ? dayjs(p.newValue as string).format(ISO_DATE) : field === 'date' ? '' : null;
      (p.data as Record<string, unknown>)[field] = value;
      return true;
    },
  };
}

const total = <T,>(rows: T[], of: (row: T) => number) => rows.reduce((sum, r) => sum + (of(r) || 0), 0);

/** "Nhập chi tiết công nợ khách hàng / nhà cung cấp / nhân viên". */
export function PartnerDetailModal({ row, onSaved, onClose }: { row: PartnerOpeningRow; onSaved: (next: PartnerOpeningRow) => void; onClose: () => void }) {
  const { message } = useAppApi();
  const employees = useEmployees();
  const departments = useDepartments();
  const save = useOpeningMutation(openingApi.savePartnerDetail);
  const { kind } = row;
  const text = KIND_TEXT[kind];

  // Chưa có chi tiết thì đưa số dư đang gõ vào một dòng, để không bị mất.
  const [details, setDetails] = useState<DetailRow[]>(() =>
    row.details.length > 0 || row.invoices.length > 0 ? row.details.map((d) => ({ ...d })) : [createDetail({ debit: row.debit, credit: row.credit })],
  );
  const [invoices, setInvoices] = useState<InvoiceRow[]>(() => row.invoices.map((v) => ({ ...v })));

  const { detailColumns, invoiceColumns } = useMemo(() => {
    const list = employees.data ?? [];
    const departmentCodes = (departments.data ?? []).filter((d) => d.isActive).map((d) => d.code);
    const employee = <T,>(first = false): ColDef<T> => ({
      field: 'employeeId' as ColDef<T>['field'],
      headerName: 'Nhân viên',
      width: 130,
      cellEditor: 'agSelectCellEditor',
      cellEditorParams: { values: [null, ...list.filter((e) => e.isActive).map((e) => e.id)] },
      valueFormatter: (p) => (first ? (p.data as { totalLabel?: string } | undefined)?.totalLabel : undefined) ?? list.find((e) => e.id === p.value)?.code ?? '',
    });
    const textColumn = (field: keyof PartnerOpeningDetail, headerName: string): ColDef<DetailRow> => ({ field, headerName, width: 140 });
    const department: ColDef<DetailRow> = {
      field: 'departmentCode',
      headerName: 'Đơn vị',
      width: 120,
      cellEditor: 'agSelectCellEditor',
      cellEditorParams: { values: ['', ...departmentCodes] },
      // Cột đầu của công nợ nhân viên nên mang luôn chữ "Số dòng".
      valueFormatter: (p) => (kind === 'employee' ? (p.data?.totalLabel ?? (p.value as string)) : (p.value as string)),
    };
    const detailColumns: ColDef<DetailRow>[] = [
      ...(kind === 'employee' ? [] : [employee<DetailRow>(true)]),
      department,
      ...(kind !== 'customer' ? [textColumn('purchaseOrder', 'Đơn mua hàng')] : []),
      ...(kind !== 'vendor' ? [textColumn('salesOrder', 'Đơn đặt hàng')] : []),
      ...(kind !== 'customer' ? [textColumn('purchaseContract', 'Hợp đồng mua')] : []),
      ...(kind !== 'vendor' ? [textColumn('salesContract', 'Hợp đồng bán')] : []),
      textColumn('loanNo', 'Số khế ước'),
      money<DetailRow>('debit', 'Dư Nợ'),
      money<DetailRow>('credit', 'Dư Có'),
    ];
    const invoiceColumns: ColDef<InvoiceRow>[] = [
      date<InvoiceRow>('date', 'Ngày hóa đơn/chứng từ'),
      { field: 'docNo', headerName: 'Số hóa đơn/chứng từ', width: 170 },
      date<InvoiceRow>('dueDate', 'Hạn thanh toán'),
      money<InvoiceRow>('amount', 'Giá trị hóa đơn'),
      money<InvoiceRow>('outstanding', kind === 'vendor' ? 'Số còn phải trả' : 'Số còn phải thu'),
      money<InvoiceRow>('prepaid', kind === 'vendor' ? 'Số trả trước' : 'Số thu trước'),
      employee<InvoiceRow>(),
    ];
    return { detailColumns, invoiceColumns };
  }, [employees.data, departments.data, kind]);

  const detailTotal = useMemo(
    () => [{ ...createDetail({ debit: total(details, (d) => d.debit), credit: total(details, (d) => d.credit) }), id: '__total__', totalLabel: `Số dòng = ${details.length}` }],
    [details],
  );
  const invoiceTotal = useMemo(
    () => [
      {
        ...createInvoice(),
        id: '__total__',
        totalLabel: `Số dòng = ${invoices.length}`,
        amount: total(invoices, (v) => v.amount),
        outstanding: total(invoices, (v) => v.outstanding),
        prepaid: total(invoices, (v) => v.prepaid),
      },
    ],
    [invoices],
  );

  const handleSave = async () => {
    try {
      onSaved(await save.mutateAsync({ ...row, details, invoices }));
      message.success('Đã cất chi tiết công nợ.');
      onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không cất được.');
    }
  };

  const detailGrid = (
    <EditableListGrid<DetailRow> rows={details} columns={detailColumns} totalRow={detailTotal} createRow={() => createDetail()} onChange={setDetails} height={360} />
  );

  return (
    <Modal
      open
      title={`Nhập chi tiết công nợ ${text.noun}`}
      width="min(1200px, 96vw)"
      maskClosable={false}
      onCancel={onClose}
      footer={
        <div className="balance-footer">
          <span>
            <Button icon={<QuestionCircleOutlined />} onClick={() => message.info('Chức năng này chưa làm ở bước đầu.')}>
              Giúp
            </Button>
          </span>
          <SaveButton icon={<SaveOutlined />} loading={save.isPending} onClick={() => void handleSave()}>
            Cất
          </SaveButton>
          <Button icon={<CloseCircleOutlined />} onClick={onClose}>
            Hủy bỏ
          </Button>
        </div>
      }
    >
      <div className="partner-detail-head">
        <div>
          Số tài khoản: <b>{row.accountNo}</b>
          <span>
            Loại tiền: <b>VND</b>
          </span>
        </div>
        <div>
          {kind === 'employee' ? 'Tên nhân viên' : kind === 'vendor' ? 'Nhà cung cấp' : 'Khách hàng'}: <b>{`${row.code} - ${row.name}`}</b>
        </div>
      </div>
      {kind === 'employee' ? (
        detailGrid
      ) : (
        <Tabs
          size="small"
          items={[
            { key: 'detail', label: '1. Chi tiết theo nhân viên, đơn vị, công trình, đơn hàng, hợp đồng', children: detailGrid },
            {
              key: 'invoice',
              label: '2. Chi tiết theo Hóa đơn',
              children: (
                <EditableListGrid<InvoiceRow> rows={invoices} columns={invoiceColumns} totalRow={invoiceTotal} createRow={createInvoice} onChange={setInvoices} height={360} />
              ),
            },
          ]}
        />
      )}
    </Modal>
  );
}
