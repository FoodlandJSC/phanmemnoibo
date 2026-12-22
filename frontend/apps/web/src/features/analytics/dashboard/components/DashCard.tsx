import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

interface DashCardProps {
  title: string;
  /** Trang xem chi tiết; bỏ trống khi người dùng không vào được. */
  to?: string | undefined;
  note?: ReactNode;
  /** Chiếm cả hàng (hai cột). */
  wide?: boolean;
  children: ReactNode;
}

/** Một khung trên Bàn làm việc. */
export function DashCard({ title, to, note, wide, children }: DashCardProps) {
  return (
    <section className={wide ? 'dash-card dash-card-wide' : 'dash-card'}>
      <header>
        <h3>{title}</h3>
        {note && <small>{note}</small>}
        {to && <Link to={to}>Xem chi tiết</Link>}
      </header>
      {children}
    </section>
  );
}
