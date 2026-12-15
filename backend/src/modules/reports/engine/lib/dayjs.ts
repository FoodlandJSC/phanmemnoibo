import dayjs from 'dayjs';
// Phải có đuôi .js: bản build chạy bằng ESM của Node, không tự dò đuôi tệp.
import 'dayjs/locale/vi.js';

// Tuần bắt đầu từ thứ Hai, tên thứ/tháng tiếng Việt.
dayjs.locale('vi');

export default dayjs;
