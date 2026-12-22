import { DEBT_LEVEL_LABELS, DEBT_LEVEL_ORDER, type DebtKind, type DebtLevel } from '@foodland/shared';
import { fmtNumber } from '@/shared/lib/format';
import type { DebtGridRow } from '../config/columns';

/** Gợi ý việc nên làm, hiện khi rê chuột vào từng ô. */
const ADVICE: Record<DebtKind, Record<DebtLevel, string>> = {
  receivable: {
    late: 'Đòi nợ ngay, cân nhắc dừng bán hàng cho khách này',
    warn: 'Nhắc nợ, theo dõi sát',
    ok: 'Không cần xử lý',
  },
  payable: {
    late: 'Ưu tiên trả ngay kẻo bị cắt hàng',
    warn: 'Lên lịch trả trong tuần',
    ok: 'Chưa đến lượt trả',
  },
};

/** Số tiền rút gọn cho ô tóm tắt: 9,21 tỷ, 844 triệu. */
function fmtShort(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${(value / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tỷ`;
  if (abs >= 1e6) return `${Math.round(value / 1e6).toLocaleString('vi-VN')} triệu`;
  return fmtNumber(value);
}

interface DebtLevelTilesProps {
  rows: DebtGridRow[];
  kind: DebtKind;
  value: DebtLevel | null;
  onChange: (next: DebtLevel | null) => void;
}

/** Ba ô đỏ, vàng, xanh trên đầu lưới công nợ: số đối tượng và số tiền theo mức độ quá hạn; bấm một ô để lọc, bấm lại để bỏ lọc. */
export function DebtLevelTiles({ rows, kind, value, onChange }: DebtLevelTilesProps) {
  const noun = kind === 'receivable' ? 'khách hàng' : 'nhà cung cấp';
  return (
    <div className="debt-tiles">
      {DEBT_LEVEL_ORDER.map((level) => {
        const inLevel = rows.filter((row) => row.level === level);
        const balance = inLevel.reduce((sum, row) => sum + row.balance, 0);
        const overdue = inLevel.reduce((sum, row) => sum + row.overdueAmount, 0);
        return (
          <button
            key={level}
            type="button"
            className={`debt-tile debt-tile-${level}`}
            title={ADVICE[kind][level]}
            aria-pressed={value === level}
            onClick={() => onChange(value === level ? null : level)}
          >
            <span className="debt-tile-title">{DEBT_LEVEL_LABELS[level]}</span>
            <span className="debt-tile-body">
              <strong className="debt-tile-count">
                {fmtNumber(inLevel.length)}
                <small>{noun}</small>
              </strong>
              <span className="debt-tile-meta">
                <span>
                  Còn nợ <b>{fmtShort(balance)}</b>
                </span>
                {level !== 'ok' && (
                  <span>
                    Đã quá hạn <b>{fmtShort(overdue)}</b>
                  </span>
                )}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
