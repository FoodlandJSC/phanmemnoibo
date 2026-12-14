import { AUDIT_ACTION_LABELS, type AuditEntry } from '@foodland/shared';
import { formatAt } from '../config/columns';

/** Nội dung đầy đủ của dòng đang chọn. */
export function EntryDetail({ entry }: { entry: AuditEntry | undefined }) {
  if (!entry) return <section className="audit-detail audit-detail-empty">Chọn một dòng để xem đầy đủ tham chiếu và nội dung thay đổi.</section>;
  return (
    <section className="audit-detail">
      <header>
        <strong>
          {AUDIT_ACTION_LABELS[entry.action]} · {entry.object}
        </strong>
        <span>
          {entry.userName} · {formatAt(entry.at)} · {entry.computer} ({entry.ip})
        </span>
      </header>
      <div className="audit-detail-body">
        <div>
          <h4>Tham chiếu</h4>
          <p>{entry.reference || '(không có)'}</p>
        </div>
        <div>
          <h4>Mô tả chi tiết</h4>
          <p>{entry.detail || '(không có)'}</p>
        </div>
      </div>
    </section>
  );
}
