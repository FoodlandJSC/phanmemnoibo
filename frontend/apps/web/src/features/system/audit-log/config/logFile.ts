import { AUDIT_ACTION_LABELS, type AuditEntry } from '@foodland/shared';

const FILE_TYPE = 'foodland-audit-log';

export function saveLogFile(fileName: string, entries: AuditEntry[]) {
  const blob = new Blob([JSON.stringify({ type: FILE_TYPE, entries }, null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const TEXT_FIELDS = ['id', 'userName', 'at', 'object', 'reference', 'detail', 'computer', 'ip'] as const;

const isEntry = (value: unknown): value is AuditEntry => {
  const entry = value as Partial<AuditEntry> | null;
  return Boolean(entry) && TEXT_FIELDS.every((key) => typeof entry![key] === 'string') && String(entry!.action) in AUDIT_ACTION_LABELS;
};

export async function readLogFile(file: File): Promise<AuditEntry[]> {
  const invalid = new Error('Đây không phải tệp nhật ký của phần mềm.');
  let content: { type?: string; entries?: unknown };
  try {
    content = JSON.parse(await file.text()) as typeof content;
  } catch {
    throw invalid;
  }
  if (content?.type !== FILE_TYPE || !Array.isArray(content.entries) || !content.entries.every(isEntry)) throw invalid;
  return content.entries;
}
