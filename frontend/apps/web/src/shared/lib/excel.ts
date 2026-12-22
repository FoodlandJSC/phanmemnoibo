/**
 * Ghi và đọc file .xlsx (thư viện exceljs, chỉ tải khi dùng đến).
 * Bố cục file xuất: tên bảng, tiêu đề cột (một hoặc hai tầng), dữ liệu, dòng cộng.
 */

export type ExcelCell = string | number | Date | null | { value: number; format: string };

export interface ExcelColumn {
  header: string;
  /** Tiêu đề tầng trên; các cột liền nhau cùng `group` được gộp ô. */
  group?: string;
  /** Độ rộng theo điểm ảnh trên màn hình. */
  width?: number;
  align?: 'left' | 'center' | 'right';
}

export interface ExcelRow {
  cells: ExcelCell[];
  /** `group`: dòng tên nhóm, chữ ở ô đầu chiếm cả hàng. `total`: dòng cộng, in đậm. */
  kind?: 'group' | 'total';
}

export interface ExcelSheet {
  fileName: string;
  title: string;
  subtitle?: string;
  columns: ExcelColumn[];
  rows: ExcelRow[];
}

export const excelNumber = (value: number): ExcelCell => ({ value, format: Number.isInteger(value) ? '#,##0' : '#,##0.00' });

/** Ngày yyyy-mm-dd thành ô ngày của Excel (giờ UTC để không lệch ngày theo múi giờ). */
export const excelDate = (iso: string): ExcelCell => new Date(`${iso.slice(0, 10)}T00:00:00Z`);

const loadExcel = async () => (await import('exceljs')).default;

function save(fileName: string, data: ArrayBuffer) {
  const blob = new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const FONT = { name: 'Times New Roman', size: 11 };
const LINE = { style: 'thin' as const, color: { argb: 'FFBFBFBF' } };
const BORDER = { top: LINE, left: LINE, bottom: LINE, right: LINE };
const fill = (argb: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb } });

export async function downloadExcel({ fileName, title, subtitle, columns, rows }: ExcelSheet) {
  try {
    const ExcelJS = await loadExcel();
    const book = new ExcelJS.Workbook();
    // Tên trang tính tối đa 31 ký tự và không chứa : \ / ? * [ ]
    const sheet = book.addWorksheet(title.replace(/[:\\/?*[\]]/g, ' ').slice(0, 31) || 'Du lieu');
    const last = Math.max(columns.length, 1);
    columns.forEach((c, i) => {
      sheet.getColumn(i + 1).width = Math.min(Math.max(Math.round((c.width ?? 120) / 7), 8), 70);
    });

    const banner = (text: string, size: number, bold: boolean) => {
      const row = sheet.addRow([text]);
      if (last > 1) sheet.mergeCells(row.number, 1, row.number, last);
      row.getCell(1).font = { ...FONT, size, bold, italic: !bold };
      row.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
    };
    banner(title.toUpperCase(), 14, true);
    if (subtitle) banner(subtitle, 11, false);

    const twoLevels = columns.some((c) => c.group);
    const headerStart = sheet.rowCount + 1;
    if (twoLevels) sheet.addRow(columns.map((c) => c.group ?? c.header));
    sheet.addRow(columns.map((c) => c.header));
    const headerEnd = sheet.rowCount;
    for (let r = headerStart; r <= headerEnd; r++) {
      for (let i = 1; i <= columns.length; i++) {
        const cell = sheet.getCell(r, i);
        cell.font = { ...FONT, bold: true };
        cell.fill = fill('FFDDEFE0');
        cell.border = BORDER;
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      }
    }
    if (twoLevels) {
      for (let i = 0; i < columns.length; i++) {
        const group = columns[i]!.group;
        if (!group) {
          sheet.mergeCells(headerStart, i + 1, headerEnd, i + 1);
          continue;
        }
        let end = i;
        while (columns[end + 1]?.group === group) end++;
        if (end > i) sheet.mergeCells(headerStart, i + 1, headerStart, end + 1);
        i = end;
      }
    }

    for (const { cells, kind } of rows) {
      const row = sheet.addRow([]);
      for (let i = 0; i < columns.length; i++) {
        const value = cells[i] ?? null;
        const cell = row.getCell(i + 1);
        if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
          cell.value = value.value;
          cell.numFmt = value.format;
        } else {
          cell.value = value;
          if (value instanceof Date) cell.numFmt = 'dd/mm/yyyy';
        }
        cell.font = { ...FONT, bold: !!kind };
        cell.border = BORDER;
        cell.alignment = { horizontal: columns[i]!.align, vertical: 'top' };
        if (kind) cell.fill = fill('FFF2F2F2');
      }
      if (kind === 'group' && columns.length > 1) {
        // Tên nhóm chiếm các ô trống liền sau nó.
        let end = 1;
        while (end < columns.length && (cells[end] ?? '') === '') end++;
        if (end > 1) sheet.mergeCells(row.number, 1, row.number, end);
      }
    }

    sheet.views = [{ state: 'frozen', ySplit: headerEnd }];
    sheet.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
    save(fileName, await book.xlsx.writeBuffer());
  } catch (error) {
    console.error(error);
    window.alert('Không xuất được file Excel. Tải lại trang rồi thử lại.');
  }
}

export interface ReadSheet {
  /** Mọi dòng của trang tính đầu tiên, ô trống là chuỗi rỗng; ngày trả dạng yyyy-mm-dd. */
  rows: string[][];
}

/** Đọc trang tính đầu tiên của file .xlsx. */
export async function readExcel(file: File): Promise<ReadSheet> {
  const ExcelJS = await loadExcel();
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await file.arrayBuffer());
  const sheet = book.worksheets[0];
  if (!sheet) return { rows: [] };
  const text = (value: unknown): string => {
    if (value === null || value === undefined) return '';
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    if (typeof value === 'object') {
      const v = value as { result?: unknown; richText?: { text: string }[]; text?: unknown; error?: unknown };
      if (v.richText) return v.richText.map((part) => part.text).join('');
      if ('result' in v) return text(v.result);
      if ('text' in v) return text(v.text);
      return '';
    }
    return String(value).trim();
  };
  const rows: string[][] = [];
  for (let r = 1; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    const cells: string[] = [];
    for (let i = 1; i <= sheet.columnCount; i++) {
      const cell = row.getCell(i);
      // Ô gộp chỉ lấy ở ô đầu, tránh lặp chữ.
      cells.push(cell.isMerged && cell.master !== cell ? '' : text(cell.value));
    }
    rows.push(cells);
  }
  return { rows };
}
