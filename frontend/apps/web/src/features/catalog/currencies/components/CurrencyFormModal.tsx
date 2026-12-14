import { useMemo, useState } from 'react';
import { InfoCircleOutlined } from '@ant-design/icons';
import {
  amountInWords,
  defaultReading,
  uid,
  type Currency,
  type CurrencyDenomination,
  type ExchangeRate,
  type MoneyReading,
} from '@foodland/shared';
import type { ColDef } from 'ag-grid-community';
import { AccountSelect } from '@/features/catalog/accounts';
import { CatalogFormModal, type CatalogFormMode } from '@/shared/catalog';
import { EditableListGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { Button, Form, Input, InputNumber, Radio, Select, Tabs, useAppApi } from '@/shared/ui';
import { currenciesApi, RATE_BANKS, type RateBank } from '../api/currenciesApi';
import { currencyHooks } from '../hooks/currencyHooks';

type Values = Omit<Currency, 'id' | 'isActive'>;

const number = { type: 'rightAligned', cellEditor: 'agNumberCellEditor', cellEditorParams: { min: 0 }, valueFormatter: (p: { value?: unknown }) => fmtNumber(p.value as number | null) } as const;

const denominationColumns: ColDef<CurrencyDenomination>[] = [
  { colId: 'index', headerName: 'STT', width: 80, editable: false, valueGetter: (p) => (p.node?.rowIndex ?? 0) + 1 },
  { field: 'value', headerName: 'Mệnh giá', width: 200, ...number },
  { field: 'note', headerName: 'Diễn giải', flex: 1, minWidth: 220 },
];
const rateColumns: ColDef<ExchangeRate>[] = [
  { field: 'buy', headerName: 'Tỷ giá mua', width: 130, ...number },
  { field: 'sell', headerName: 'Tỷ giá bán', width: 130, ...number },
  {
    field: 'effectiveDate',
    headerName: 'Ngày hiệu lực',
    width: 140,
    cellEditor: 'agDateStringCellEditor',
    valueFormatter: (p) => fmtDate((p.value as string) || null),
    valueSetter: (p) => {
      p.data.effectiveDate = p.newValue ? dayjs(p.newValue as string).format(ISO_DATE) : '';
      return true;
    },
  },
  { field: 'updatedAt', headerName: 'Thời gian cập nhật', width: 170, editable: false },
  { field: 'note', headerName: 'Ghi chú', flex: 1, minWidth: 160 },
];

function DenominationField({ value = [], onChange }: { value?: CurrencyDenomination[]; onChange?: (rows: CurrencyDenomination[]) => void }) {
  return <EditableListGrid<CurrencyDenomination> rows={value} columns={denominationColumns} createRow={() => ({ id: uid(), value: 0, note: '' })} onChange={onChange} height={300} />;
}

function RateField({ value = [], onChange }: { value?: ExchangeRate[]; onChange?: (rows: ExchangeRate[]) => void }) {
  return (
    <EditableListGrid<ExchangeRate>
      rows={value}
      columns={rateColumns}
      createRow={() => ({ id: uid(), buy: 0, sell: 0, effectiveDate: dayjs().format(ISO_DATE), updatedAt: dayjs().format('DD/MM/YYYY HH:mm'), note: '' })}
      onChange={(rows, edited) => onChange?.(edited ? rows.map((r) => (r.id === edited.id ? { ...r, updatedAt: dayjs().format('DD/MM/YYYY HH:mm') } : r)) : rows)}
      height={260}
    />
  );
}

/**
 * Cách lấy tỷ giá: tự nhập, hoặc tự động lấy từ ngân hàng. Lấy tự động thêm dòng tỷ giá của hôm nay (thay dòng cùng ngày),
 * vẫn sửa tay được ở bảng bên dưới.
 */
function RateSource() {
  const { message } = useAppApi();
  const form = Form.useFormInstance<Values>();
  const code = Form.useWatch('code', form) ?? '';
  const [mode, setMode] = useState<'auto' | 'manual'>('manual');
  const [bank, setBank] = useState<RateBank>(RATE_BANKS[0]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const rate = await currenciesApi.fetchRate(code, bank);
      const rates = (form.getFieldValue('rates') ?? []) as ExchangeRate[];
      form.setFieldsValue({ rates: [rate, ...rates.filter((r) => r.effectiveDate !== rate.effectiveDate)] });
      message.success(`Đã lấy tỷ giá ${code.toUpperCase()} từ ${bank}.`);
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lấy được tỷ giá.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rate-source">
      <Radio.Group
        value={mode}
        onChange={(e) => setMode(e.target.value as 'auto' | 'manual')}
        options={[
          { value: 'auto', label: 'Tự động lấy tỷ giá theo ngân hàng' },
          { value: 'manual', label: 'Tự nhập tỷ giá' },
        ]}
      />
      {mode === 'auto' && (
        <span className="rate-source-bank">
          <Select size="small" value={bank} options={RATE_BANKS.map((b) => ({ value: b, label: b }))} onChange={setBank} style={{ width: 150 }} />
          <Button size="small" type="primary" loading={loading} onClick={() => void load()}>
            Lấy tỷ giá
          </Button>
          <span className="rate-source-note">Tỷ giá mô phỏng, chưa kết nối ngân hàng thật.</span>
        </span>
      )}
    </div>
  );
}

/** Một cột "Cách đọc số tiền bằng chữ". */
function ReadingFields({ field, title, language }: { field: 'readingVi' | 'readingEn'; title: string; language: 'vi' | 'en' }) {
  const form = Form.useFormInstance<Values>();
  return (
    <div>
      <div className="form-section">{title}</div>
      <Form.Item name={[field, 'prefix']} label="Ký hiệu bắt đầu">
        <Input />
      </Form.Item>
      <Form.Item name={[field, 'name']} label="Đọc tên loại tiền">
        <Input />
      </Form.Item>
      <Form.Item name={[field, 'separator']} label="Đọc phần cách thập phân">
        <Input />
      </Form.Item>
      <Form.Item name={[field, 'subUnit']} label="Đọc số tiền sau thập phân">
        <Input />
      </Form.Item>
      <Form.Item name={[field, 'ratio']} label="Tỷ lệ chuyển đổi">
        <InputNumber min={1} style={{ width: '100%' }} />
      </Form.Item>
      <Form.Item name={[field, 'suffix']} label="Ký hiệu kết thúc">
        <Input />
      </Form.Item>
      <div className="reading-default">
        <Button
          size="small"
          onClick={() => form.setFieldsValue({ [field]: defaultReading(form.getFieldValue('code') ?? '', form.getFieldValue('name') ?? '', language) })}
        >
          Lấy ngầm định
        </Button>
      </div>
    </div>
  );
}

/** Khung "Ví dụ": nhập số tiền, bấm Đọc để xem bằng chữ theo cách đọc đang khai. */
function ReadingExample() {
  const form = Form.useFormInstance<Values>();
  const [amount, setAmount] = useState<number | null>(123);
  const [shown, setShown] = useState(123);
  const vi = Form.useWatch('readingVi', form) as MoneyReading | undefined;
  const en = Form.useWatch('readingEn', form) as MoneyReading | undefined;
  return (
    <>
      <div className="form-section">Ví dụ</div>
      <div className="reading-example">
        <span>Nhập số tiền</span>
        <InputNumber aria-label="Nhập số tiền" min={0} value={amount} onChange={setAmount} style={{ width: 200 }} />
        <Button size="small" onClick={() => setShown(amount ?? 0)}>
          Đọc
        </Button>
        <span>Bằng chữ tiếng Việt</span>
        <b className="reading-words">{vi ? amountInWords(shown, vi, 'vi') : ''}</b>
        <span>Bằng chữ tiếng Anh</span>
        <b className="reading-words">{en ? amountInWords(shown, en, 'en') : ''}</b>
      </div>
    </>
  );
}

/** "Thêm Loại tiền" theo ảnh MISA: Thông tin chung, Mệnh giá, Tỷ giá. */
export function CurrencyFormModal({ mode, source, initialTab = 'info', onClose }: { mode: CatalogFormMode; source?: Currency; initialTab?: 'info' | 'rates'; onClose: () => void }) {
  const save = currencyHooks.useSave();
  const empty = useMemo<Values>(
    () => ({
      code: '',
      name: '',
      operator: '*',
      cashAccount: '1111',
      bankAccount: '1121',
      readingVi: defaultReading('', '', 'vi'),
      readingEn: defaultReading('', '', 'en'),
      denominations: [],
      rates: [],
    }),
    [],
  );

  return (
    <CatalogFormModal<Values>
      noun="Loại tiền"
      mode={mode}
      width={820}
      labelWidth={180}
      onClose={onClose}
      initialValues={(current) => {
        if (current === 'create' || !source) return empty;
        const { code, name, operator, cashAccount, bankAccount, readingVi, readingEn, denominations, rates } = source;
        return { code: current === 'copy' ? '' : code, name, operator, cashAccount, bankAccount, readingVi, readingEn, denominations, rates };
      }}
      onSave={(values, current) =>
        save.mutateAsync({
          id: current === 'edit' ? source?.id : undefined,
          input: {
            ...values,
            code: values.code.trim().toUpperCase(),
            name: values.name.trim(),
            cashAccount: values.cashAccount ?? '',
            bankAccount: values.bankAccount ?? '',
            denominations: values.denominations.filter((d) => d.value > 0),
            isActive: current === 'edit' ? (source?.isActive ?? true) : true,
          },
        })
      }
    >
      <Tabs
        size="small"
        defaultActiveKey={initialTab}
        items={[
          {
            key: 'info',
            label: '1. Thông tin chung',
            forceRender: true,
            children: (
              <>
                <div className="tool-fields">
                  <div>
                    <Form.Item name="code" label="Mã (*)" rules={[{ required: true, whitespace: true, message: 'Nhập mã' }]}>
                      <Input style={{ width: 120 }} />
                    </Form.Item>
                    <Form.Item name="name" label="Tên (*)" rules={[{ required: true, whitespace: true, message: 'Nhập tên' }]}>
                      <Input />
                    </Form.Item>
                    <Form.Item name="operator" label="Phép tính quy đổi">
                      <Select style={{ width: 120 }} options={[{ value: '*', label: '*' }, { value: '/', label: '/' }]} />
                    </Form.Item>
                  </div>
                  <div>
                    <Form.Item name="cashAccount" label="TK tiền mặt">
                      <AccountSelect />
                    </Form.Item>
                    <Form.Item name="bankAccount" label="TK tiền gửi">
                      <AccountSelect />
                    </Form.Item>
                  </div>
                </div>
                <div className="tool-fields">
                  <ReadingFields field="readingVi" title="Cách đọc số tiền bằng chữ tiếng Việt" language="vi" />
                  <ReadingFields field="readingEn" title="Cách đọc số tiền bằng chữ tiếng Anh" language="en" />
                </div>
                <ReadingExample />
              </>
            ),
          },
          {
            key: 'denominations',
            label: '2. Mệnh giá',
            forceRender: true,
            children: (
              <Form.Item name="denominations" wrapperCol={{ span: 24 }}>
                <DenominationField />
              </Form.Item>
            ),
          },
          {
            key: 'rates',
            label: '3. Tỷ giá',
            forceRender: true,
            children: (
              <>
                <RateSource />
                <Form.Item name="rates" wrapperCol={{ span: 24 }}>
                  <RateField />
                </Form.Item>
                <div className="picker-note">
                  <InfoCircleOutlined /> Hệ thống tự động lấy tỷ giá lên chứng từ theo ngày hiệu lực tỷ giá gần nhất so với ngày chứng từ.
                </div>
              </>
            ),
          },
        ]}
      />
    </CatalogFormModal>
  );
}
