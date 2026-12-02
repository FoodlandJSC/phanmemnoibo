import type { Item, Supplier } from '@foodland/shared';

/** Dữ liệu mẫu (giá trị giả, không phải dữ liệu thật của công ty). */
export const ITEMS_SEED: Item[] = [
  { id: 'it-01', code: 'GAO-ST25', name: 'Gạo ST25 túi 5kg', unit: 'Túi', purchasePrice: 145000, vatRate: 5 },
  { id: 'it-02', code: 'DAU-AN-1L', name: 'Dầu ăn thực vật chai 1L', unit: 'Chai', purchasePrice: 48000, vatRate: 8 },
  { id: 'it-03', code: 'NUOC-MAM-500', name: 'Nước mắm 500ml', unit: 'Chai', purchasePrice: 36000, vatRate: 8 },
  { id: 'it-04', code: 'DUONG-1KG', name: 'Đường tinh luyện 1kg', unit: 'Gói', purchasePrice: 24000, vatRate: 5 },
  { id: 'it-05', code: 'MUOI-500', name: 'Muối i-ốt gói 500g', unit: 'Gói', purchasePrice: 6000, vatRate: 5 },
  { id: 'it-06', code: 'MI-GOI-30', name: 'Mì gói thùng 30 gói', unit: 'Thùng', purchasePrice: 118000, vatRate: 8 },
  { id: 'it-07', code: 'SUA-TUOI-1L', name: 'Sữa tươi hộp 1L (thùng 12)', unit: 'Thùng', purchasePrice: 360000, vatRate: 8 },
  { id: 'it-08', code: 'TRUNG-GA-10', name: 'Trứng gà vỉ 10 quả', unit: 'Vỉ', purchasePrice: 32000, vatRate: 0 },
  { id: 'it-09', code: 'THIT-BA-CHI', name: 'Thịt ba chỉ heo', unit: 'Kg', purchasePrice: 128000, vatRate: 0 },
  { id: 'it-10', code: 'CA-BASA-FILLET', name: 'Cá basa phi lê', unit: 'Kg', purchasePrice: 62000, vatRate: 0 },
  { id: 'it-11', code: 'RAU-CAI', name: 'Rau cải xanh', unit: 'Kg', purchasePrice: 18000, vatRate: 0 },
  { id: 'it-12', code: 'CA-CHUA', name: 'Cà chua', unit: 'Kg', purchasePrice: 25000, vatRate: 0 },
  { id: 'it-13', code: 'HANH-TAY', name: 'Hành tây', unit: 'Kg', purchasePrice: 22000, vatRate: 0 },
  { id: 'it-14', code: 'BOT-MI-1KG', name: 'Bột mì đa dụng 1kg', unit: 'Gói', purchasePrice: 21000, vatRate: 5 },
  { id: 'it-15', code: 'XUC-XICH-500', name: 'Xúc xích que gói 500g', unit: 'Gói', purchasePrice: 58000, vatRate: 8 },
  { id: 'it-16', code: 'NUOC-NGOT-24', name: 'Nước ngọt lon thùng 24', unit: 'Thùng', purchasePrice: 195000, vatRate: 10 },
  { id: 'it-17', code: 'NUOC-SUOI-24', name: 'Nước suối 500ml thùng 24', unit: 'Thùng', purchasePrice: 78000, vatRate: 8 },
  { id: 'it-18', code: 'BANH-QUY-400', name: 'Bánh quy hộp 400g', unit: 'Hộp', purchasePrice: 52000, vatRate: 8 },
  { id: 'it-19', code: 'CAFE-HOA-TAN', name: 'Cà phê hòa tan hộp 20 gói', unit: 'Hộp', purchasePrice: 64000, vatRate: 8 },
  { id: 'it-20', code: 'TRA-TUI-LOC', name: 'Trà túi lọc hộp 25 gói', unit: 'Hộp', purchasePrice: 39000, vatRate: 8 },
];

export const SUPPLIERS_SEED: Supplier[] = [
  { id: 'sp-01', code: 'NCC001', name: 'Công ty Thực phẩm Hòa Bình (mẫu)', address: 'Địa chỉ mẫu 01' },
  { id: 'sp-02', code: 'NCC002', name: 'Công ty Nông sản Xanh (mẫu)', address: 'Địa chỉ mẫu 02' },
  { id: 'sp-03', code: 'NCC003', name: 'Công ty Thủy sản Biển Đông (mẫu)', address: 'Địa chỉ mẫu 03' },
  { id: 'sp-04', code: 'NCC004', name: 'Cửa hàng Gạo Ba Sáu (mẫu)', address: 'Địa chỉ mẫu 04' },
  { id: 'sp-05', code: 'NCC005', name: 'Công ty Đồ uống Sao Mai (mẫu)', address: 'Địa chỉ mẫu 05' },
  { id: 'sp-06', code: 'NCC006', name: 'Công ty Bánh kẹo An Lạc (mẫu)', address: 'Địa chỉ mẫu 06' },
  { id: 'sp-07', code: 'NCC007', name: 'Trang trại Trứng sữa Việt (mẫu)', address: 'Địa chỉ mẫu 07' },
  { id: 'sp-08', code: 'NCC008', name: 'Công ty Gia vị Đại Phát (mẫu)', address: 'Địa chỉ mẫu 08' },
];
