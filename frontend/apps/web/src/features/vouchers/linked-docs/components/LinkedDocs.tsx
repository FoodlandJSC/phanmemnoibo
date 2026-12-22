import type { DocLink, DocLinkKind } from '@foodland/shared';
import { fmtDate } from '@/shared/lib/format';
import { useOpenLinkedDoc } from '@/shared/lib/docOpener';
import { useLinkedDocs } from '../hooks/useLinkedDocs';

interface LinkedDocsProps {
  kind: DocLinkKind;
  /** Mã chứng từ đang xem; chưa lưu thì chưa có liên kết. */
  id: string | null | undefined;
}

/** Các chứng từ liên quan (đơn, báo giá, phiếu xuất, phiếu thu, hóa đơn, trả lại...); bấm vào số để mở chứng từ đó. */
export function LinkedDocs({ kind, id }: LinkedDocsProps) {
  const links = useLinkedDocs(kind, id);
  const open = useOpenLinkedDoc();
  const rows = links.data ?? [];
  if (!id) return null;
  if (links.isLoading) return <span className="linked-docs-empty">Đang tìm chứng từ liên quan...</span>;
  if (rows.length === 0) return <span className="linked-docs-empty">Không có chứng từ liên quan</span>;
  return (
    <span className="linked-docs">
      {rows.map((link: DocLink) => {
        const title = `${link.typeName} ${link.no}${link.date ? ` - ${fmtDate(link.date)}` : ''}`;
        return link.kind === 'invoice' ? (
          <span key={`${link.kind}:${link.id}:${link.typeName}`} className="linked-doc linked-doc-plain" title={title}>
            {link.typeName} {link.no}
          </span>
        ) : (
          <a key={`${link.kind}:${link.id}:${link.typeName}`} className="linked-doc" role="button" tabIndex={0} title={`Mở ${title}`} onClick={() => open(link)}>
            {link.typeName} {link.no}
          </a>
        );
      })}
    </span>
  );
}
