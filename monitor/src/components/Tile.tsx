import type { ReactNode } from 'react';
import { TONE } from './format';

interface Props {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: keyof typeof TONE;
}

/** Ô số liệu: nhãn nhỏ, số lớn, ghi chú. Có màu trạng thái thì đi kèm biểu tượng. */
export function Tile({ label, value, hint, tone }: Props) {
  const t = tone ? TONE[tone] : null;
  return (
    <div style={{ background: t ? t.bg : '#fff', border: `1px solid ${t ? t.color : 'var(--fl-border)'}`, borderRadius: 6, padding: '8px 12px', minWidth: 150 }}>
      <div style={{ fontSize: 11, color: 'var(--fl-muted)' }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 600, color: 'var(--fl-text)', lineHeight: '26px' }}>
        {t && <span aria-hidden style={{ color: t.color, fontSize: 13, marginRight: 6 }}>{t.icon}</span>}
        {value}
      </div>
      {hint && <div style={{ fontSize: 11, color: 'var(--fl-muted)' }}>{hint}</div>}
    </div>
  );
}

export const Tiles = ({ children }: { children: ReactNode }) => <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>{children}</div>;
