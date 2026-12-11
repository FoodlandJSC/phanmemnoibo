import type { ReactNode } from 'react';
import { UserOutlined } from '@ant-design/icons';

/** Ảnh đại diện; chưa có ảnh thì hiện chữ cái đầu của tên. */
export function Avatar({ src, name }: { src: string; name?: string }) {
  const initial = name?.trim().charAt(0).toUpperCase();
  return <span className="account-avatar">{src ? <img src={src} alt="Ảnh đại diện" /> : initial || <UserOutlined />}</span>;
}

export function Card({ title, note, action, children }: { title?: string; note?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="account-card">
      {title && (
        <header>
          <div>
            <h3>{title}</h3>
            {note && <p>{note}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

/** Một dòng thiết lập; các cột tên, giá trị, trạng thái, nút thẳng hàng giữa mọi dòng. */
export function SettingRow({ icon, label, children, status, action }: { icon: ReactNode; label: string; children: ReactNode; status?: ReactNode; action?: ReactNode }) {
  return (
    <div className="account-setting">
      <span className="account-setting-icon">{icon}</span>
      <div className="account-setting-text">
        <b>{label}</b>
        <span>{children}</span>
      </div>
      <div>{status}</div>
      <div>{action}</div>
    </div>
  );
}
