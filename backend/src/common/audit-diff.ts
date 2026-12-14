/** Một dòng thay đổi: "Nhãn: cũ → mới" (rỗng thì ghi "(trống)"). */
export const changed = (label: string, before: unknown, after: unknown) => `${label}: ${show(before)} → ${show(after)}`;

const show = (value: unknown) => (value === null || value === undefined || value === '' ? '(trống)' : String(value));

/** So hai bản ghi theo các trường có nhãn; chỉ liệt kê trường đổi. */
export function describeChanges<T extends object>(before: T, after: T, labels: Partial<Record<keyof T, string>>): string {
  return (Object.keys(labels) as (keyof T)[])
    .filter((key) => show(before[key]) !== show(after[key]))
    .map((key) => changed(labels[key]!, before[key], after[key]))
    .join('\n');
}
