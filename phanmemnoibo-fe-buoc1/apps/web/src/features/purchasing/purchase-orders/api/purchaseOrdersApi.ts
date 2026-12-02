import { purchaseOrdersDb } from '@/mocks/purchaseOrdersDb';

/**
 * Lớp gọi API của Đơn mua hàng. Hiện trỏ vào dữ liệu giả (src/mocks).
 * Khi có backend: thay phần thân bằng lời gọi HTTP, giữ nguyên chữ ký để hooks/trang không phải sửa.
 */
export const purchaseOrdersApi = {
  list: purchaseOrdersDb.list,
  get: purchaseOrdersDb.get,
  create: purchaseOrdersDb.create,
  update: purchaseOrdersDb.update,
  remove: purchaseOrdersDb.remove,
  nextOrderNo: purchaseOrdersDb.nextOrderNo,
};
