import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DASH_AGING_LABELS, type AgingKey, type Dashboard, type DashboardParams, type DebtSummary, type FunctionKey } from '@foodland/shared';
import { KpiCard, deltaOf, useCanSeeProfit } from '@/features/analytics/sales-stats';
import { usePermissions } from '@/shared/auth/access';
import { GroupedBars, HBars } from '@/shared/charts';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import { PeriodFilterBar, type PeriodValue } from '@/shared/ui';
import { BcgCard } from '../components/BcgCard';
import { DashCard } from '../components/DashCard';
import { useDashboard } from '../hooks/useDashboard';

/** Màu đã kiểm bằng bộ kiểm tra mù màu: tiền vào, tiền ra, kết quả. */
const IN = '#1baf7a';
const OUT = '#eb6834';
const RESULT = '#2a78d6';

/** Số tiền ghi đủ đến đồng vì dùng để đối chiếu sổ sách; triệu chỉ dùng cho vạch chia trục biểu đồ. */
const millions = (value: number) => `${(value / 1_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} tr`;
const money = (value: number) => fmtNumber(Math.round(value));

function initialPeriod(): PeriodValue {
  const [from, to] = getPeriodRange('yearToDate');
  return { period: 'yearToDate', from, to };
}
const toParams = (value: PeriodValue): DashboardParams => ({ from: value.from.format(ISO_DATE), to: value.to.format(ISO_DATE) });

/** `[GIẢ ĐỊNH]` mỗi số chỉ hiện cho người có quyền xem chức năng tạo ra nó. */
function useCan() {
  const { levelOf } = usePermissions();
  return (fn: FunctionKey) => levelOf(fn) !== 'none';
}

/** Bàn làm việc → Tổng quan. */
export function DashboardPage() {
  const [period, setPeriod] = useState<PeriodValue>(initialPeriod);
  const [applied, setApplied] = useState(() => toParams(initialPeriod()));
  const dashboard = useDashboard(applied);
  const data = dashboard.data;

  const fetch = () => {
    const next = toParams(period);
    if (JSON.stringify(next) === JSON.stringify(applied)) void dashboard.refetch();
    else setApplied(next);
  };

  return (
    <div className="page">
      <PeriodFilterBar value={period} onChange={setPeriod} onFetch={fetch} loading={dashboard.isFetching}>
        {data && <span className="filter-note">Số dư tính đến {fmtDate(data.asOf)}</span>}
      </PeriodFilterBar>
      <div className="dash">{data && <DashboardBody data={data} />}</div>
    </div>
  );
}

function DashboardBody({ data }: { data: Dashboard }) {
  const can = useCan();
  const sales = can('salesAnalytics');
  const cash = can('cash');
  const bank = can('bank');
  const money_ = cash || bank;
  const receivable = can('receivables');
  const payable = can('payables');
  const stock = can('stock');
  const canSeeProfit = useCanSeeProfit();
  const navigate = useNavigate();
  const costedRevenue = data.revenue - data.uncostedRevenue;
  const profit = costedRevenue - data.cogs;

  const categories = useMemo(() => {
    const years = new Set(data.months.map((m) => m.key.slice(0, 4)));
    return data.months.map((m) => ({ key: m.key, label: years.size > 1 ? `${m.key.slice(5)}/${m.key.slice(2, 4)}` : `T${Number(m.key.slice(5))}` }));
  }, [data.months]);

  const debtNote = (debt: DebtSummary) =>
    [debt.overdue > 0 ? `Quá hạn ${money(debt.overdue)}` : 'Không quá hạn', debt.prepaid > 0 && `Trả trước ${money(debt.prepaid)}`].filter(Boolean).join(' · ');
  const debtSides = [
    ...(receivable ? [{ key: 'in', label: 'Phải thu', color: IN, debt: data.receivable }] : []),
    ...(payable ? [{ key: 'out', label: 'Phải trả', color: OUT, debt: data.payable }] : []),
  ];
  const agingKeys = Object.keys(DASH_AGING_LABELS) as AgingKey[];
  const otherRevenue = data.revenue - data.topItems.reduce((sum, i) => sum + i.revenue, 0);

  return (
    <>
      <div className="dash-kpis">
        {sales && <KpiCard label="Doanh thu" value={money(data.revenue)} {...kpiDelta(data)} />}
        {sales && canSeeProfit && (
          <KpiCard
            label="Lợi nhuận"
            value={money(profit)}
            note={costedRevenue > 0 ? `${((profit / costedRevenue) * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}% doanh thu` : undefined}
          />
        )}
        {money_ && (
          <KpiCard
            label="Tiền"
            value={money((cash ? data.cash : 0) + (bank ? data.bank : 0))}
            note={[cash && `Mặt ${money(data.cash)}`, bank && `Gửi ${money(data.bank)}`].filter(Boolean).join(' · ')}
          />
        )}
        {receivable && <KpiCard label="Phải thu theo hóa đơn" value={money(data.receivable.total)} note={debtNote(data.receivable)} onClick={() => navigate('/ban-hang/cong-no')} {...(data.receivable.overdue > 0 ? { tone: 'down' as const } : {})} />}
        {payable && <KpiCard label="Phải trả theo hóa đơn" value={money(data.payable.total)} note={debtNote(data.payable)} onClick={() => navigate('/mua-hang/cong-no')} {...(data.payable.overdue > 0 ? { tone: 'down' as const } : {})} />}
        {stock && (
          <KpiCard
            label="Giá trị tồn kho"
            value={money(data.stock.value)}
            onClick={() => navigate('/kho/ton-kho')}
            note={`Hết ${data.stock.out} · Âm ${data.stock.negative} · Dưới mức ${data.stock.belowMin}`}
          />
        )}
      </div>

      <div className="dash-grid">
        {sales && (
          <DashCard
            title={canSeeProfit ? 'Doanh thu, giá nhập, lợi nhuận theo tháng' : 'Doanh thu theo tháng'}
            to="/ban-lam-viec/thong-ke-ban-hang"
            note={
              canSeeProfit && (
                <>
                  Lợi nhuận = giá bán − giá nhập · Giá nhập hàng đã bán {money(data.cogs)}
                  {data.uncostedRevenue > 0 && ` · ${money(data.uncostedRevenue)} doanh thu chưa xuất kho, chưa tính lãi`}
                </>
              )
            }
          >
            <GroupedBars
              categories={categories}
              format={money}
              formatTick={millions}
              series={[
                { key: 'revenue', label: 'Doanh thu', color: IN, values: data.months.map((m) => m.revenue) },
                ...(canSeeProfit
                  ? [
                      { key: 'cost', label: 'Giá nhập', color: OUT, values: data.months.map((m) => m.cogs) },
                      { key: 'profit', label: 'Lợi nhuận', color: RESULT, values: data.months.map((m) => m.revenue - m.uncosted - m.cogs) },
                    ]
                  : []),
              ]}
            />
          </DashCard>
        )}

        {sales && (
          <DashCard title="Mặt hàng doanh thu cao nhất" to="/ban-lam-viec/thong-ke-ban-hang?tab=items">
            <HBars
              format={money}
              total={data.revenue}
              bars={[
                ...data.topItems.map((i) => ({ key: i.itemId, label: i.name, value: i.revenue })),
                ...(otherRevenue > 0 ? [{ key: 'other', label: 'Mặt hàng khác', value: otherRevenue }] : []),
              ]}
            />
          </DashCard>
        )}

        {sales && <BcgCard />}

        {money_ && (
          <DashCard
            title="Dòng tiền theo tháng"
            to={cash ? '/quy/thu-chi-tien' : '/ngan-hang/thu-chi-tien'}
            note={`Thu ${money(sumOf(data, 'receipts'))} · Chi ${money(sumOf(data, 'payments'))} · Cả tiền mặt và tiền gửi`}
          >
            <GroupedBars
              categories={categories}
              format={money}
              formatTick={millions}
              series={[
                { key: 'in', label: 'Thu', color: IN, values: data.months.map((m) => m.receipts) },
                { key: 'out', label: 'Chi', color: OUT, values: data.months.map((m) => m.payments) },
                { key: 'net', label: 'Thu − chi', color: RESULT, values: data.months.map((m) => m.receipts - m.payments) },
              ]}
            />
          </DashCard>
        )}

        {debtSides.length > 0 && (
          <DashCard title="Công nợ theo tuổi nợ" to={receivable ? '/ban-hang/cong-no' : '/mua-hang/cong-no'}>
            <GroupedBars
              categories={agingKeys.map((key) => ({ key, label: DASH_AGING_LABELS[key] }))}
              format={money}
              formatTick={millions}
              series={debtSides.map((side) => ({ key: side.key, label: side.label, color: side.color, values: agingKeys.map((key) => side.debt.aging[key]) }))}
            />
          </DashCard>
        )}

        {debtSides.map((side) => (
          <DashCard
            key={side.key}
            title={`${side.label} quá hạn nhiều nhất`}
            to={side.key === 'in' ? '/ban-hang/cong-no' : '/mua-hang/cong-no'}
            note={side.debt.prepaid > 0 && `${side.key === 'in' ? 'Khách trả trước' : 'Đã trả trước'}, giảm trừ: ${money(side.debt.prepaid)}`}
          >
            {side.debt.topOverdue.length === 0 ? (
              <p className="hbars-empty">Không có khoản quá hạn</p>
            ) : (
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>{side.key === 'in' ? 'Khách hàng' : 'Nhà cung cấp'}</th>
                    <th>Quá hạn lâu nhất</th>
                    <th>Số tiền quá hạn</th>
                  </tr>
                </thead>
                <tbody>
                  {side.debt.topOverdue.map((r) => (
                    <tr key={r.partnerId}>
                      <td>{r.name}</td>
                      <td>{r.days} ngày</td>
                      <td>{money(r.overdue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </DashCard>
        ))}

      </div>
    </>
  );
}

const sumOf = (data: Dashboard, key: 'receipts' | 'payments') => data.months.reduce((sum, m) => sum + m[key], 0);

function kpiDelta(data: Dashboard) {
  const delta = deltaOf(data.revenue, data.prevRevenue, 'kỳ trước');
  return delta ? { note: delta.text, tone: delta.tone } : {};
}
