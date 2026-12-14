import { uid, type ISODate, type ToolStocktake, type ToolStocktakeInput, type ToolStocktakeLine } from '@foodland/shared';
import { clone, delay } from './delay';
import { nextNumber } from './numbering';
import { usageOf } from './toolDecreasesDb';
import { toolStore } from './toolStore';

/**
 * Mô phỏng backend của Kiểm kê CCDC. Dòng đề xuất lấy từ số lượng đang dùng ở từng đơn vị đến ngày kiểm kê
 * (số ghi tăng trừ số đã ghi giảm). Kiểm kê chỉ ghi nhận kết quả, không tự đổi số lượng trên sổ: muốn giảm thì lập Ghi giảm.
 */
function find(id: string): ToolStocktake {
  const found = toolStore.stocktakes.find((s) => s.id === id);
  if (!found) throw new Error('Không tìm thấy phiếu kiểm kê.');
  return found;
}

const others = (exceptId?: string) => toolStore.stocktakes.filter((s) => s.id !== exceptId);

function assertValid(input: ToolStocktakeInput, exceptId?: string) {
  const no = input.voucherNo.trim();
  if (!no) throw new Error('Nhập số chứng từ.');
  if (others(exceptId).some((s) => s.voucherNo.toLowerCase() === no.toLowerCase())) throw new Error(`Số chứng từ "${no}" đã tồn tại.`);
  if (!input.countDate) throw new Error('Chọn ngày kiểm kê.');
  if (input.lines.length === 0) throw new Error('Không có CCDC nào để kiểm kê.');
  for (const line of input.lines) {
    const label = `${line.code} (${line.departmentName || 'chưa khai đơn vị'})`;
    if (!(line.counted >= 0)) throw new Error(`${label}: số lượng kiểm kê không được âm.`);
    if (line.bad < 0 || line.bad > line.counted) throw new Error(`${label}: số lượng hỏng phải từ 0 đến số kiểm kê.`);
    if (line.handledQuantity < 0 || line.handledQuantity > line.bookQuantity) throw new Error(`${label}: số lượng xử lý phải từ 0 đến số trên sổ.`);
    if (line.action !== 'none' && !(line.handledQuantity > 0)) throw new Error(`${label}: nhập số lượng xử lý cho kiến nghị.`);
  }
}

export const toolStocktakesDb = {
  async list(): Promise<ToolStocktake[]> {
    await delay(80);
    return clone([...toolStore.stocktakes].sort((a, b) => b.voucherDate.localeCompare(a.voucherDate) || b.voucherNo.localeCompare(a.voucherNo)));
  },
  async get(id: string): Promise<ToolStocktake> {
    await delay(60);
    return clone(find(id));
  },
  /** Dòng đề xuất khi mở phiếu mới: số kiểm kê mặc định bằng số trên sổ. */
  async propose(countDate: ISODate): Promise<ToolStocktakeLine[]> {
    await delay();
    return clone(
      toolStore.tools
        .filter((t) => t.recordDate <= countDate)
        .sort((a, b) => a.code.localeCompare(b.code))
        .flatMap((tool) =>
          usageOf(tool, toolStore.decreases, countDate)
            .filter((u) => u.quantity > 0)
            .map(
              (u): ToolStocktakeLine => ({
                id: uid(),
                toolId: tool.id,
                code: tool.code,
                name: tool.name,
                departmentCode: u.departmentCode,
                departmentName: u.departmentName,
                unit: tool.unit,
                bookQuantity: u.quantity,
                counted: u.quantity,
                bad: 0,
                action: 'none',
                handledQuantity: 0,
                note: '',
              }),
            ),
        ),
    );
  },
  async create(input: ToolStocktakeInput): Promise<ToolStocktake> {
    await delay();
    assertValid(input);
    const created: ToolStocktake = { ...input, voucherNo: input.voucherNo.trim(), id: `kk-${uid()}` };
    toolStore.stocktakes = [created, ...toolStore.stocktakes];
    return clone(created);
  },
  async update(id: string, input: ToolStocktakeInput): Promise<ToolStocktake> {
    await delay();
    find(id);
    assertValid(input, id);
    const updated: ToolStocktake = { ...input, voucherNo: input.voucherNo.trim(), id };
    toolStore.stocktakes = toolStore.stocktakes.map((s) => (s.id === id ? updated : s));
    return clone(updated);
  },
  async remove(id: string): Promise<void> {
    await delay();
    const stocktake = find(id);
    const used = toolStore.decreases.find((v) => v.stocktakeId === id);
    if (used) throw new Error(`Phiếu kiểm kê đã sinh chứng từ ghi giảm ${used.voucherNo}, xóa chứng từ đó trước.`);
    toolStore.stocktakes = others(stocktake.id);
  },
  /** [GIẢ ĐỊNH] Số tự sinh KKCC + 5 chữ số (ảnh: KKCC00001); sửa tay được. */
  async nextNo(): Promise<string> {
    await delay(60);
    return nextNumber('KKCC', 5, 0, toolStore.stocktakes.map((s) => s.voucherNo));
  },
};
