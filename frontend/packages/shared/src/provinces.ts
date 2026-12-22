/**
 * Tỉnh/thành và vùng miền, dùng để điền tỉnh từ địa chỉ khách hàng và suy ra vùng miền.
 * `[GIẢ ĐỊNH]` dùng danh sách 63 tỉnh/thành trước sát nhập (khớp với địa chỉ MISA đang có); vùng miền chia 3 theo thông lệ:
 * Bắc = từ Thanh Hóa trở ra; Trung = từ Nghệ An đến Bình Thuận và Tây Nguyên; Nam = từ Đông Nam Bộ trở xuống. Cần người dùng duyệt.
 */
export type RegionName = 'Miền Bắc' | 'Miền Trung' | 'Miền Nam';

const NORTH = [
  'Hà Nội', 'Hải Phòng', 'Quảng Ninh', 'Hải Dương', 'Hưng Yên', 'Thái Bình', 'Hà Nam', 'Nam Định', 'Ninh Bình', 'Vĩnh Phúc', 'Bắc Ninh', 'Bắc Giang', 'Phú Thọ',
  'Thái Nguyên', 'Lạng Sơn', 'Cao Bằng', 'Bắc Kạn', 'Hà Giang', 'Tuyên Quang', 'Lào Cai', 'Yên Bái', 'Lai Châu', 'Điện Biên', 'Sơn La', 'Hòa Bình',
];
const CENTRAL = [
  'Thanh Hóa', 'Nghệ An', 'Hà Tĩnh', 'Quảng Bình', 'Quảng Trị', 'Thừa Thiên Huế', 'Đà Nẵng', 'Quảng Nam', 'Quảng Ngãi', 'Bình Định', 'Phú Yên', 'Khánh Hòa',
  'Ninh Thuận', 'Bình Thuận', 'Kon Tum', 'Gia Lai', 'Đắk Lắk', 'Đắk Nông', 'Lâm Đồng',
];
const SOUTH = [
  'Hồ Chí Minh', 'Bình Dương', 'Đồng Nai', 'Bà Rịa - Vũng Tàu', 'Bình Phước', 'Tây Ninh', 'Long An', 'Tiền Giang', 'Bến Tre', 'Trà Vinh', 'Vĩnh Long', 'Đồng Tháp',
  'An Giang', 'Kiên Giang', 'Cần Thơ', 'Hậu Giang', 'Sóc Trăng', 'Bạc Liêu', 'Cà Mau',
];

/** Thanh Hóa thuộc Bắc Trung Bộ, xếp vào Miền Trung theo thông lệ. */
export const PROVINCES: { name: string; region: RegionName }[] = [
  ...NORTH.map((name) => ({ name, region: 'Miền Bắc' as const })),
  ...CENTRAL.map((name) => ({ name, region: 'Miền Trung' as const })),
  ...SOUTH.map((name) => ({ name, region: 'Miền Nam' as const })),
];

/** Bỏ dấu, chữ thường, bỏ dấu câu: "TP. Hồ Chí Minh" thành "tp ho chi minh". */
export function normalizeVi(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Tên gọi khác thường gặp trong địa chỉ (đã chuẩn hóa) của từng tỉnh. */
const ALIASES: Record<string, string[]> = {
  'Hà Nội': ['ha noi', 'hn', 'tp ha noi', 'thanh pho ha noi'],
  'Hồ Chí Minh': ['ho chi minh', 'tp hcm', 'tphcm', 'hcm', 'sai gon', 'tp ho chi minh', 'tp hcm', 'ho chi minh city', 'hcmc'],
  'Bà Rịa - Vũng Tàu': ['ba ria vung tau', 'ba ria', 'vung tau', 'brvt', 'br vt'],
  'Thừa Thiên Huế': ['thua thien hue', 'hue', 'tt hue'],
  'Hải Phòng': ['hai phong', 'hp'],
  'Đà Nẵng': ['da nang'],
  'Cần Thơ': ['can tho'],
};

/** Quận, huyện lớn nói tên mà không ghi tỉnh: chỉ dùng khi địa chỉ không có tên tỉnh nào. */
const DISTRICT_HINTS: Record<string, string[]> = {
  'Hà Nội': [
    'cau giay', 'dong da', 'ba dinh', 'hoan kiem', 'hai ba trung', 'thanh xuan', 'hoang mai', 'long bien', 'tay ho', 'nam tu liem', 'bac tu liem', 'ha dong',
    'gia lam', 'dong anh', 'soc son', 'thanh tri', 'hoai duc', 'dan phuong', 'thach that', 'quoc oai', 'me linh', 'thuong tin', 'phu xuyen', 'my duc', 'chuong my', 'ba vi', 'son tay',
  ],
  'Hồ Chí Minh': ['binh thanh', 'go vap', 'tan binh', 'tan phu', 'phu nhuan', 'thu duc', 'binh tan', 'hoc mon', 'cu chi', 'nha be', 'binh chanh'],
  'Khánh Hòa': ['nha trang', 'cam ranh'],
  'Đắk Lắk': ['buon ma thuot', 'buon me thuot'],
  'Lào Cai': ['sapa', 'sa pa'],
  'Lâm Đồng': ['da lat', 'bao loc'],
  'Quảng Ninh': ['ha long', 'cam pha', 'uong bi', 'mong cai', 'mao khe', 'dong trieu'],
  'Đồng Nai': ['bien hoa', 'long khanh', 'nhon trach'],
  'Bình Dương': ['thu dau mot', 'di an', 'thuan an', 'ben cat', 'tan uyen'],
  'Bình Thuận': ['phan thiet'],
  'Bình Định': ['quy nhon'],
  'Gia Lai': ['pleiku'],
  'Nghệ An': ['thanh pho vinh', 'tp vinh'],
};

interface Matcher {
  name: string;
  region: RegionName;
  phrases: string[];
}

const MATCHERS: Matcher[] = PROVINCES.map((p) => ({
  name: p.name,
  region: p.region,
  phrases: [...new Set([normalizeVi(p.name), ...(ALIASES[p.name] ?? [])])],
}));

/** Vị trí cuối cùng của cụm trong chuỗi, chỉ tính khi đứng trọn từ; -1 nếu không có. */
function lastWordIndex(haystack: string, phrase: string): number {
  const padded = ` ${haystack} `;
  const needle = ` ${phrase} `;
  const index = padded.lastIndexOf(needle);
  return index < 0 ? -1 : index;
}

/** Tên chuẩn của tỉnh nếu `text` đúng là một tên tỉnh (có thể viết khác dấu, hoa thường, "TP."); không thì `null`. */
export function canonicalProvince(text: string): string | null {
  const n = normalizeVi(text).replace(/^(tp|thanh pho|tinh) /, '');
  if (!n) return null;
  for (const m of MATCHERS) if (m.phrases.includes(n) || normalizeVi(m.name) === n) return m.name;
  return null;
}

/** Đoán tỉnh từ một dòng địa chỉ: lấy tên tỉnh nhắc đến sau cùng (tỉnh thường ghi ở cuối), không có thì dựa vào tên quận/huyện lớn. */
export function guessProvince(address: string): string | null {
  const n = normalizeVi(address);
  if (!n) return null;
  // Tên đầy đủ trước; viết tắt ngắn ("hn", "hp", "hcm") dễ trùng với từ khác nên chỉ xét khi không có tên đầy đủ nào, và chỉ nhận khi nằm ở cuối địa chỉ.
  const find = (short: boolean) => {
    let best: { name: string; at: number } | null = null;
    for (const m of MATCHERS) {
      for (const phrase of m.phrases) {
        if ((phrase.length <= 3) !== short) continue;
        const at = lastWordIndex(n, phrase);
        if (at < 0) continue;
        if (short && at < ` ${n} `.length - 1 - 16) continue;
        if (!best || at > best.at) best = { name: m.name, at };
      }
    }
    return best;
  };
  const best = find(false) ?? find(true);
  if (best) return best.name;
  for (const [name, hints] of Object.entries(DISTRICT_HINTS)) {
    if (hints.some((h) => lastWordIndex(n, h) >= 0)) return name;
  }
  return null;
}

/** Vùng miền của một tỉnh (tên viết thế nào cũng được); `null` nếu không nhận ra tỉnh. */
export function regionOfProvince(province: string): RegionName | null {
  const name = canonicalProvince(province);
  return name ? (PROVINCES.find((p) => p.name === name)?.region ?? null) : null;
}
