import { useState } from 'react';
import { FileSearchOutlined } from '@ant-design/icons';
import type { ReportParams } from '@foodland/shared';
import { usePermissions } from '@/shared/auth/access';
import { ParamsModal } from '../components/ParamsModal';
import { ReportView } from '../components/ReportView';
import { REPORT_MODULES, type ReportDef, type ReportModuleKey } from '../config/reports';
import { useReportOptions } from '../hooks/useReports';

/** Danh sách báo cáo → hộp tham số → kết quả. `modules`: trang của phân hệ nào; nhiều phân hệ thì có thẻ để chọn. */
export function ReportsPage({ companyName, modules }: { companyName: string; modules: ReportModuleKey[] }) {
  const options = useReportOptions();
  const { levelOf } = usePermissions();
  const allowed = REPORT_MODULES.filter((m) => modules.includes(m.key) && levelOf(m.permission) !== 'none');
  const canSee = (def: ReportDef) => !def.needs?.some((fn) => levelOf(fn) === 'none');
  const [tab, setTab] = useState<ReportModuleKey | null>(null);
  const current = allowed.find((m) => m.key === tab) ?? allowed[0];
  const [picking, setPicking] = useState<ReportDef | null>(null);
  const [shown, setShown] = useState<{ def: ReportDef; params: ReportParams; run: number } | null>(null);

  return (
    <>
      {shown ? (
        <ReportView
          // Đổi tham số thì dựng lại để bỏ bộ lọc cột cũ.
          key={shown.run}
          def={shown.def}
          params={shown.params}
          companyName={companyName}
          onParams={() => setPicking(shown.def)}
          onClose={() => setShown(null)}
        />
      ) : (
        <div className="report-list">
          {allowed.length > 1 && (
            <div className="report-modules">
              {allowed.map((m) => (
                <button key={m.key} type="button" aria-pressed={m === current} onClick={() => setTab(m.key)}>
                  {m.title}
                </button>
              ))}
            </div>
          )}
          <h2>{current?.title}</h2>
          {current?.groups.map((group) => (
            <section key={group.title}>
              {group.title && <h3>{group.title}</h3>}
              <ul>
                {group.reports.filter(canSee).map((def) => (
                  <li key={def.id}>
                    <button type="button" onClick={() => setPicking(def)}>
                      <span>{def.title}</span>
                      <FileSearchOutlined />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      {picking && (
        <ParamsModal
          def={picking}
          initial={shown?.def.id === picking.id ? shown.params : null}
          options={options.data}
          onClose={() => setPicking(null)}
          onSubmit={(params) => {
            setShown((prev) => ({ def: picking, params, run: (prev?.run ?? 0) + 1 }));
            setPicking(null);
          }}
        />
      )}
    </>
  );
}
