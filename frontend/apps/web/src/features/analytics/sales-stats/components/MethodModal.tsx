import { COMPARE_LABELS, comparisonRange, type SalesAnalyticsParams } from '@foodland/shared';
import { fmtDate } from '@/shared/lib/format';
import { Modal } from '@/shared/ui';

/** Giải thích cách tính các con số và cách chọn kỳ so sánh, kèm đúng các ngày đang dùng. */
export function MethodModal({ params, onClose }: { params: SalesAnalyticsParams; onClose: () => void }) {
  const [compareFrom, compareTo] = comparisonRange(params.from, params.to, params.compare);
  const mode = params.compare ?? 'previous';
  return (
    <Modal open width="min(760px, 96vw)" footer={null} onCancel={onClose} title="Cách tính các con số">
      <div className="analytics-method">
        <h4>Các kỳ đang dùng</h4>
        <ul>
          <li>
            Kỳ đang xem: <b>{fmtDate(params.from)} - {fmtDate(params.to)}</b>.
          </li>
          <li>
            Kỳ so sánh: <b>{fmtDate(compareFrom)} - {fmtDate(compareTo)}</b> ({COMPARE_LABELS[mode]}).
          </li>
          <li>
            <b>Kỳ liền trước</b> tính theo lịch: tháng 11 so với cả tháng 10; quý 4 so với quý 3; từ đầu tháng đến hôm nay (01/12 - 09/12) so với
            01/11 - 09/11; đầu năm đến hiện tại so với đúng khoảng đó năm trước; tuần, ngày hoặc khoảng tự chọn khác so với khoảng liền trước cùng số
            ngày. <b>Cùng kỳ năm trước</b>: đúng khoảng đó của năm trước. Chọn ở ô "So sánh với".
          </li>
        </ul>
        <h4>Doanh thu và tăng giảm</h4>
        <ul>
          <li>Doanh thu = tiền hàng chưa thuế, sau chiết khấu, trừ hàng bán bị trả lại. Số lượng cũng trừ hàng trả lại.</li>
          <li>Tăng giảm = số của kỳ đang xem trừ số của kỳ so sánh. Tăng giảm % = chênh lệch chia số của kỳ so sánh; "Mới" là kỳ so sánh chưa bán.</li>
          <li>% doanh thu = doanh thu của dòng chia tổng doanh thu của kỳ đang xem. % kỳ so sánh tính cùng cách trên kỳ so sánh, để thấy mặt hàng đó nặng hơn hay nhẹ hơn trong cơ cấu bán.</li>
          <li>Danh sách đơn bán chỉ gồm đơn bán; hàng trả lại không có dòng riêng trong danh sách đơn, nhưng đã được trừ vào doanh thu ở các bảng tổng hợp.</li>
          <li>Lợi nhuận = giá bán (chưa thuế, sau chiết khấu) trừ giá nhập (giá gốc + thuế + phí vận chuyển − chiết khấu), chỉ tính các dòng đã xuất kho đúng lô. Hàng trả lại nhập kho được trừ cả giá bán và giá nhập.</li>
        </ul>
        <h4>Phân loại hàng (lãi cao, bán đều, đang tăng trưởng, không bán được / lãi thấp / bán ít)</h4>
        <ul>
          <li>Tính theo <b>lợi nhuận</b> của từng mặt hàng ở kỳ đang xem so với kỳ so sánh. Mặt hàng chưa dòng nào có giá nhập (ở cả hai kỳ) thì chưa phân loại được.</li>
          <li><b>Lợi nhuận cao</b>: nằm trong 20% mặt hàng có lợi nhuận lớn nhất kỳ này (và lợi nhuận lớn hơn 0). <b>Tăng</b>: lợi nhuận kỳ này lớn hơn kỳ so sánh.</li>
          <li><b>Sản phẩm lãi cao</b>: lợi nhuận cao và tăng. <b>Sản phẩm bán đều</b>: lợi nhuận cao nhưng không tăng. <b>Sản phẩm đang tăng trưởng</b>: lợi nhuận thấp nhưng tăng. <b>Sản phẩm không bán được / lãi thấp / bán ít</b>: lợi nhuận thấp và không tăng.</li>
          <li>Xem theo vùng, kênh, nhóm hàng đang lọc thì 20% và mức tăng tính trong phạm vi lọc đó.</li>
        </ul>
        <h4>Phân loại khách</h4>
        <ul>
          <li>
            Mỗi nhân viên có một <b>danh sách khách phụ trách</b>: khách giao cho họ (nhân viên phụ trách ghi trên danh mục khách hàng) và đã có trong danh mục từ <b>trước đầu kỳ</b>. Khách mới thêm trong kỳ chưa nằm trong danh sách, sang kỳ sau mới thành khách phụ trách. Số liệu bán của nhân viên tính theo nhân viên ghi trên đơn, nên "Khách mua trong kỳ" có thể gồm cả khách của người khác.
          </li>
          <li>
            <b>Mới</b>: khách mới được thêm vào danh mục khách hàng trong kỳ đang xem (cột "Ngày thêm KH"), dù đã mua hay chưa. Xem theo một nhân viên thì là khách mới thêm và nằm trong danh sách phụ trách của nhân viên đó. Khách mua lần đầu mà đã có trong danh mục từ trước không tính là khách mới.
          </li>
          <li>
            <b>Khách mua trong kỳ</b>: mọi khách nhân viên bán trong kỳ. Nếu có khách của người khác thì cột trạng thái ghi "Ngoài danh sách phụ trách".
          </li>
          <li>
            <b>Khách không mua</b>: khách trong danh sách phụ trách mà kỳ này không mua gì. Khách mua qua nhân viên khác không tính là không mua (trạng thái "Mua qua NV khác"). "DT mất" = doanh thu của nhóm này ở kỳ so sánh. Ở trang tổng quan không có danh sách phụ trách nên "Khách mất" là khách có mua ở kỳ so sánh mà kỳ này không mua.
          </li>
          <li>
            Cột trạng thái: <b>Mất</b> (có mua ở kỳ so sánh, kỳ này không), <b>Lâu không mua</b> (từng mua nhưng không mua ở cả hai kỳ), <b>Chưa mua</b> (chưa có đơn nào).
          </li>
          <li>Chọn kỳ tháng, quý hoặc năm rồi xuất danh sách để có báo cáo khách không mua và khách mới của kỳ đó.</li>
          <li>"Cách đây (ngày)" tính từ lần mua gần nhất đến cuối kỳ (đến hôm nay nếu kỳ chưa kết thúc).</li>
        </ul>
        <h4>Mở chi tiết</h4>
        <ul>
          <li>Bấm đúp mặt hàng, vùng miền, kênh để xem khách, đơn, mặt hàng phía sau con số. Bấm đúp khách để xem hàng hóa khách đã mua, bấm đúp đơn để mở chứng từ bán.</li>
        </ul>
      </div>
    </Modal>
  );
}
