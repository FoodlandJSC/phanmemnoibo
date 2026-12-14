import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

interface DashCardProps {
  title: string;
  /** Trang xem chi tiết; bỏ trống khi người dùng không vào được. */
  to?: string | undefined;
  note?: ReactNode;
  children: ReactNode;
}

/** Một khung trên Bàn làm việc. */
export function DashCard({ title, to, note, children }: DashCardProps) {
  return (
    <section className="dash-card">
      <header>
        <h3>{title}</h3>
        {note && <small>{note}</small>}
        {to && <Link to={to}>Xem chi tiết</Link>}
      </header>
      {children}
    </section>
  );
}
