import type { PartnerGroup } from '@foodland/shared';

interface SeedGroup {
  code: string;
  name: string;
  description?: string;
  children?: SeedGroup[];
}

const g = (code: string, name = code, description = '', children?: SeedGroup[]): SeedGroup => ({
  code,
  name,
  description,
  children,
});

/**
 * Chép phần nhìn thấy trong ảnh MISA (03/12/2026), CHƯA ĐỦ: MISA đang có 128 nhóm.
 * [GIẢ ĐỊNH] Vài mã bị cắt chữ trong ảnh được đoán nốt (Bia hơi, Phở, Trung quốc, Bar club, Trường dạy nấu ăn).
 */
const TREE: SeedGroup[] = [
  g('BRAND', 'BRAND THUONG HIEU', '', [g('DSHINING', 'DSHINING', 'Nhóm khách hàng của nhãn hiệu D- Shining')]),
  g('N01Hotel Resort TTTM', 'Hotel Resort -TTTM', '', [
    g('Khách sạn Hotel', 'Khách sạn Hotel', 'Khách sạn -> 3 Sao'),
    g('Khu nghỉ dưỡng'),
    g('Khu sinh thái Camp', 'Khu sinh thái cắm trại'),
    g('Nhà nghỉ Homestay'),
    g('Sân Golf Sân bóng'),
    g('Tiệc cưới sự kiện', 'Trung tâm Tiệc Cưới Sự Kiện'),
    g('Trung tâm vui chơi'),
  ]),
  g('N02 Nhà hàng Á ÂU', 'Nhà hàng Á Âu', '', [
    g('Ấn độ nhà hàng', 'Nhà hàng Ấn Độ'),
    g('Bia hơi Beer ClubBar', 'Bia Hoi Beer Club Bar'),
    g('Cơm văn phòng'),
    g('Cửa hàng ăn uống'),
    g('Dimsum & Lẩu'),
    g('Hải sản nhà hàng', 'Nhà hàng Việt Hải Sản'),
    g('Hàn quốc nhà hàng', 'Nhà hàng Hàn Quốc'),
    g('Lẩu nướng', 'Lẩu & Nướng'),
    g('Nẫu cỗ', 'Nấu cỗ phục vụ tại nhà'),
    g('Nhà hàng âu', 'Nhà hàng Âu'),
    g('Nha hang Chay', 'Nhà hàng Chay', 'Chùa bếp - Nhà hàng chay', [g('Chùa đền đình', 'Chùa Đền Đình Miếu')]),
    g('Nhà hàng quán ăn'),
    g('Nhật Nhà Hàng', 'Nhà hàng Nhật'),
    g('Phở bún mỳ cơm rang', 'Pho Bun My Com Rang Banh da Chao', 'Cua hàng phở bò gà truyền thống'),
    g('Pizza chuỗi', 'Pizza Chuỗi'),
    g('Thái Lan nhà hàng', 'Nhà Hàng Thái'),
    g('Trung quốc nhà hàng', 'Nhà hàng Trung Quốc'),
    g('Trung tâm ăn uống', 'Trung tâm ăn uống', '', [g('Ăn uống vặt'), g('Bar club câu lạc bộ', 'Bar club karaoke')]),
    g('Việt nam nhà hàng', 'Nhà hàng Việt nam'),
    g('Vịt gà heo quay'),
  ]),
  g('N03Bếp ăn côngnghiệp', 'Bếp Ăn Công Nghiệp', 'Nhà cung cấp suất ăn', [
    g('Bệnh Viện Căng Tin', 'BỆNH VIỆN BẾP ĂN', 'Nhà ăn, canteen của các Bệnh Viện'),
    g('Bếp ăn trường học', 'Bếp ăn trường học', '', [
      g('Trường đại học', 'Trường Đại Học'),
      g('Trường dạy nấu ăn', 'Trường dạy nghề Nấu Ăn'),
    ]),
  ]),
  g('Nhà cung cấp'),
];

function flatten(nodes: SeedGroup[], parentId: string | null): PartnerGroup[] {
  return nodes.flatMap(({ code, name, description = '', children }, i) => {
    const id = `${parentId ?? 'pg'}-${i + 1}`;
    return [{ id, code, name, description, parentId, isActive: true }, ...flatten(children ?? [], id)];
  });
}

export const PARTNER_GROUPS_SEED: PartnerGroup[] = flatten(TREE, null);
