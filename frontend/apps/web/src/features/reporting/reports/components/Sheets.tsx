import { amountInWords, defaultReading, rangeLabels, type ConfirmationSheet, type NoticeSheet, type PaperSheet, type PaperTable, type ReportRow } from '@foodland/shared';
import { fmtDate, fmtNumber } from '@/shared/lib/format';
import { cellText } from '../config/table';
import { cellClass, groupHeaders } from './ReportTable';

const VND = defaultReading('VND', 'Đồng', 'vi');
const words = (value: number, prepaid = 'khách trả trước') => `${amountInWords(Math.abs(value), VND, 'vi')}${value < 0 ? ` (${prepaid})` : ''}`;

/** Độ rộng cột cố định để mọi trang (mỗi khách một trang) kẻ cột ở cùng vị trí. Bỏ trống = phần còn lại. */
const cols = (...widths: (string | undefined)[]) => (
  <colgroup>
    {widths.map((width, i) => (
      <col key={i} style={{ width }} />
    ))}
  </colgroup>
);

interface SheetProps {
  companyName: string;
  from: string;
  to: string;
}

export function ConfirmationSheetView(props: SheetProps & { sheet: ConfirmationSheet }) {
  return props.sheet.payable ? <PayableConfirmationView {...props} /> : <ReceivableConfirmationView {...props} />;
}

function ReceivableConfirmationView({ sheet, companyName, from, to }: SheetProps & { sheet: ConfirmationSheet }) {
  const { customer } = sheet;
  const line = (label: string, value: number | null, strong = false) => (
    <tr key={label} className={strong ? 'report-strong' : undefined}>
      <td>{label}</td>
      <td className="num">{value === null ? '' : fmtNumber(value)}</td>
    </tr>
  );
  return (
    <article className="report-paper">
      <header>
        <b>{companyName}</b>
        <h2>BIÊN BẢN ĐỐI CHIẾU &amp; XÁC NHẬN CÔNG NỢ</h2>
      </header>
      <p>
        <b>Bên bán:</b> {companyName}
      </p>
      <p>
        <b>Bên mua:</b> Mã khách hàng {customer.code}
      </p>
      <table className="report-paper-table">
        {cols('22%', undefined)}
        <tbody>
          <tr>
            <td>Khách hàng</td>
            <td>{customer.name}</td>
          </tr>
          <tr>
            <td>Địa chỉ</td>
            <td>{customer.address}</td>
          </tr>
          <tr>
            <td>Điện thoại</td>
            <td>{customer.phone}</td>
          </tr>
        </tbody>
      </table>
      <p>
        <b>Thời điểm xác nhận:</b> Từ ngày {fmtDate(from)} đến ngày {fmtDate(to)}
      </p>
      <div className="report-paper-caption">
        <b>Các nội dung đối chiếu:</b>
        <i>Đơn vị tính: VND</i>
      </div>
      <table className="report-paper-table">
        {cols(undefined, '22%')}
        <tbody>
          {line('1. Công nợ tồn đầu kỳ', sheet.opening, true)}
          {line('2. Phát sinh tăng trong kỳ (2 = 2.1 + 2.2)', sheet.fromSales + sheet.otherIncrease, true)}
          {line('2.1. Phải thu từ bán hàng', sheet.fromSales)}
          {line('2.2. Phải thu khác', sheet.otherIncrease)}
          {line('3. Phát sinh giảm trong kỳ (3 = 3.1 + 3.2 + 3.3)', sheet.paid + sheet.paymentDiscount + sheet.otherDecrease, true)}
          {line('3.1. Thanh toán trong kỳ', sheet.paid)}
          {line('3.2. Chiết khấu thanh toán', sheet.paymentDiscount)}
          {line('3.3. Giảm khác', sheet.otherDecrease)}
          {line('4. Công nợ cuối kỳ (4 = 1 + 2 − 3)', sheet.closing, true)}
          {line('5. Phát sinh tăng công nợ lũy kế năm', sheet.yearIncrease, true)}
          {line('6. Phát sinh giảm công nợ lũy kế năm', sheet.yearDecrease, true)}
          {line('7. Công nợ quá hạn thanh toán', sheet.overdue, true)}
        </tbody>
      </table>
      <p>
        <b>Số tiền công nợ cuối kỳ viết bằng chữ:</b> <i>{words(sheet.closing)}</i>
      </p>
      <p>Trân trọng cảm ơn!</p>
      <div className="report-signs">
        {['Xác nhận của khách hàng', 'Kế toán trưởng', 'Giám đốc'].map((title) => (
          <div key={title}>
            <b>{title}</b>
            <i>{title === 'Giám đốc' ? '(Ký, họ tên, đóng dấu)' : '(Ký, họ tên)'}</i>
          </div>
        ))}
      </div>
    </article>
  );
}

/** Biên bản đối chiếu công nợ phải trả: công ty là bên mua, `sheet.customer` là nhà cung cấp. */
function PayableConfirmationView({ sheet, companyName, from, to }: SheetProps & { sheet: ConfirmationSheet }) {
  const supplier = sheet.customer;
  const line = (label: string, value: number, strong = false) => (
    <tr key={label} className={strong ? 'report-strong' : undefined}>
      <td>{label}</td>
      <td className="num">{value ? fmtNumber(value) : ''}</td>
    </tr>
  );
  return (
    <article className="report-paper">
      <header>
        <b>{companyName}</b>
        <h2>BIÊN BẢN ĐỐI CHIẾU &amp; XÁC NHẬN CÔNG NỢ</h2>
      </header>
      <p>
        <b>Bên mua:</b> {companyName}
      </p>
      <p>
        <b>Bên bán:</b> Mã nhà cung cấp {supplier.code}
      </p>
      <table className="report-paper-table">
        {cols('30%', undefined)}
        <tbody>
          <tr>
            <td>Nhà cung cấp</td>
            <td>{supplier.name}</td>
          </tr>
          <tr>
            <td>Địa chỉ</td>
            <td>{supplier.address}</td>
          </tr>
          <tr>
            <td>Điện thoại và ĐT di động</td>
            <td>{supplier.phone}</td>
          </tr>
        </tbody>
      </table>
      <p>
        <b>Thời điểm xác nhận:</b> Từ ngày {fmtDate(from)} đến ngày {fmtDate(to)}
      </p>
      <div className="report-paper-caption">
        <b>Các nội dung đối chiếu:</b>
        <i>Đơn vị tính: VND</i>
      </div>
      <table className="report-paper-table">
        {cols(undefined, '22%')}
        <tbody>
          {line('1. Công nợ tồn đầu kỳ', sheet.opening, true)}
          {line('2. Phát sinh tăng trong kỳ (2 = 2.1 + 2.2)', sheet.fromSales + sheet.otherIncrease, true)}
          {line('2.1. Phải trả từ mua hàng', sheet.fromSales)}
          {line('2.2. Phải trả khác', sheet.otherIncrease)}
          {line('3. Phát sinh giảm trong kỳ (3 = 3.1 + 3.2)', sheet.paid + sheet.paymentDiscount + sheet.otherDecrease, true)}
          {line('3.1. Thanh toán trong kỳ', sheet.paid)}
          {line('3.2. Giảm khác', sheet.paymentDiscount + sheet.otherDecrease)}
          {line('4. Công nợ cuối kỳ (4 = 1 + 2 − 3)', sheet.closing, true)}
          {line('5. Phát sinh công nợ lũy kế năm', sheet.yearIncrease, true)}
          {line('6. Công nợ quá hạn thanh toán', sheet.overdue, true)}
        </tbody>
      </table>
      <p>
        <b>Số tiền công nợ cuối kỳ viết bằng chữ:</b> <i>{words(sheet.closing, 'đã trả trước')}</i>
      </p>
      <p>Trân trọng cảm ơn!</p>
      <div className="report-signs">
        {['Xác nhận của nhà cung cấp', 'Phòng kinh doanh', 'Kế toán trưởng', 'Kế toán công nợ'].map((title) => (
          <div key={title}>
            <b>{title}</b>
            <i>(Ký, họ tên)</i>
          </div>
        ))}
      </div>
    </article>
  );
}

export function NoticeSheetView({
  sheet,
  companyName,
  from,
  to,
  noticeDate,
  ranges,
  onOpen,
}: SheetProps & { sheet: NoticeSheet; noticeDate: string; ranges: number[]; onOpen: (doc: NonNullable<ReportRow['doc']>) => void }) {
  const { customer } = sheet;
  const total = sheet.noDue + sheet.notDue + sheet.overdue.reduce((sum, v) => sum + v, 0);
  return (
    <article className="report-paper">
      <header>
        <b>{companyName}</b>
        <h2>THÔNG BÁO CÔNG NỢ</h2>
        <i>Ngày in: {fmtDate(noticeDate)}</i>
      </header>
      <div className="report-notice-head">
        <div>
          <p>
            <b>Kính gửi:</b> {customer.contactName || customer.name}
          </p>
          <p>Đơn vị: {customer.name}</p>
          <p>Địa chỉ: {customer.address}</p>
          <p>Mã số thuế: {customer.taxCode}</p>
        </div>
        <table className="report-paper-table">
          {cols('55%', '45%')}
          <tbody>
            <tr>
              <td colSpan={2}>
                Từ ngày {fmtDate(from)} đến ngày {fmtDate(to)}
              </td>
            </tr>
            <tr>
              <td>Số dư đầu kỳ</td>
              <td className="num">{fmtNumber(sheet.opening)}</td>
            </tr>
            <tr className="report-strong">
              <td>Số dư cuối kỳ</td>
              <td className="num">{fmtNumber(sheet.closing)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <table className="report-paper-table">
        {cols('12%', '14%', undefined, '16%', '16%')}
        <thead>
          <tr>
            <th>Ngày</th>
            <th>Số chứng từ</th>
            <th>Diễn giải</th>
            <th>Số tiền</th>
            <th>Số dư</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td />
            <td />
            <td>Dư đầu kỳ</td>
            <td className="num">{fmtNumber(sheet.opening)}</td>
            <td className="num">{fmtNumber(sheet.opening)}</td>
          </tr>
          {sheet.rows.map((r) => (
            <tr key={r.id}>
              <td className="center">{fmtDate(r.date)}</td>
              <td>
                {r.doc ? (
                  <button type="button" className="report-link" onClick={() => onOpen(r.doc!)}>
                    {r.voucherNo}
                  </button>
                ) : (
                  r.voucherNo
                )}
              </td>
              <td>{r.description}</td>
              <td className={r.amount < 0 ? 'num report-minus' : 'num'}>{r.amount < 0 ? `(${fmtNumber(-r.amount)})` : fmtNumber(r.amount)}</td>
              <td className="num">{fmtNumber(r.balance)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <table className="report-paper-table">
        {cols(...Array<string>(ranges.length + 4).fill(`${100 / (ranges.length + 4)}%`))}
        <thead>
          <tr>
            <th>Không có hạn nợ</th>
            <th>Chưa đến hạn</th>
            {rangeLabels(ranges, 1).map((label) => (
              <th key={label}>Quá hạn {label}</th>
            ))}
            <th>Tổng số dư nợ</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            {[sheet.noDue, sheet.notDue, ...sheet.overdue, total].map((value, i) => (
              <td key={i} className="num">
                {value ? fmtNumber(value) : ''}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      {total !== sheet.closing && (
        <p>
          Khách trả trước, giảm trừ chưa gắn hóa đơn: <b>{fmtNumber(total - sheet.closing)}</b> · Còn phải thu sau khi trừ:{' '}
          <b>{fmtNumber(sheet.closing)}</b>
        </p>
      )}
      <div className="report-signs report-signs-right">
        <div>
          <b>Người lập phiếu</b>
          <i>(Ký, họ tên)</i>
        </div>
      </div>
    </article>
  );
}

/** Bảng của một trang mẫu in: tiêu đề một hoặc hai tầng, độ rộng cột theo tỷ lệ để mọi trang thẳng nhau. */
function PaperGrid({ table, dense, onOpen }: { table: PaperTable; dense?: boolean; onOpen: (doc: NonNullable<ReportRow['doc']>) => void }) {
  const { columns } = table;
  const twoLevels = columns.some((c) => c.group);
  const total = columns.reduce((width, c) => width + (c.width ?? 100), 0);
  return (
    <table className={dense ? 'report-paper-table report-paper-table-dense' : 'report-paper-table'}>
      {cols(...columns.map((c) => `${((c.width ?? 100) / total) * 100}%`))}
      <thead>
        {twoLevels && (
          <tr>
            {groupHeaders(columns).map((g) => (
              <th key={g.key} colSpan={g.span} rowSpan={g.grouped ? 1 : 2}>
                {g.title}
              </th>
            ))}
          </tr>
        )}
        <tr>
          {columns
            .filter((c) => !twoLevels || c.group)
            .map((c) => (
              <th key={c.key}>{c.title}</th>
            ))}
        </tr>
        {table.letters && (
          <tr>
            {table.letters.map((letter) => (
              <th key={letter}>{letter}</th>
            ))}
          </tr>
        )}
      </thead>
      <tbody>
        {table.rows.map((row) => (
          <tr key={row.id} className={[(row.strong || row.banner) && 'report-strong', row.italic && 'report-italic'].filter(Boolean).join(' ') || undefined}>
            {row.banner && <td colSpan={columns.length}>{row.banner}</td>}
            {!row.banner && row.labelSpan !== undefined && <td colSpan={row.labelSpan}>{row.label}</td>}
            {!row.banner && columns.slice(row.labelSpan ?? 0).map((c) => {
              const text = cellText(c, row.cells[c.key]);
              return (
                <td key={c.key} className={cellClass(c, row.cells[c.key])}>
                  {c.link && row.doc && text ? (
                    <button type="button" className="report-link" onClick={() => onOpen(row.doc!)}>
                      {text}
                    </button>
                  ) : (
                    text
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Một trang của báo cáo dạng mẫu in. */
export function PaperSheetView({ sheet, companyName, onOpen }: { sheet: PaperSheet; companyName: string; onOpen: (doc: NonNullable<ReportRow['doc']>) => void }) {
  const className = [
    'report-paper',
    sheet.portrait ? 'report-paper-portrait' : 'report-paper-wide',
    sheet.tables.some((t) => t.columns.length > 14) && 'report-paper-dense',
  ];
  return (
    <article className={className.filter(Boolean).join(' ')}>
      <div className="report-paper-top">
        <b>{companyName}</b>
        {sheet.formCode && (
          <div>
            <b>Mẫu số: {sheet.formCode.code}</b>
            {sheet.formCode.basis.map((line) => (
              <i key={line}>{line}</i>
            ))}
          </div>
        )}
      </div>
      <header>
        <h2>{sheet.title.toUpperCase()}</h2>
        <i>{sheet.subtitle}</i>
        {sheet.heading && <b>{sheet.heading}</b>}
      </header>
      {sheet.unit && <p className="report-unit">{sheet.unit}</p>}
      {sheet.tables.map((table, i) => (
        <section key={table.caption ?? i} className={table.newPage ? 'report-new-page' : undefined}>
          {table.caption && (
            <p className="report-caption-lines">
              <b>{table.caption}</b>
            </p>
          )}
          {table.lines?.map((line, k) =>
            typeof line === 'string' ? (
              <p key={k}>{line}</p>
            ) : (
              <p key={k} className={line.bold ? 'report-line-bold' : undefined}>
                {line.text}
              </p>
            ),
          )}
          {table.columns.length > 0 && <PaperGrid table={table} dense={sheet.portrait && table.columns.length > 7} onOpen={onOpen} />}
        </section>
      ))}
      {sheet.notes?.map((note) => <p key={note}>{note}</p>)}
      {/* Ngày, ô ký và dòng cuối trang luôn nằm cùng một trang khi in. */}
      <div className="report-sign-block">
        {(sheet.formCode || sheet.signDate) && <p className="report-sign-date">{sheet.signDateText ?? 'Ngày ..... tháng ..... năm .........'}</p>}
        {sheet.signs.length > 0 && (
          <div className="report-signs report-signs-around">
            {sheet.signs.map((title, i) => (
              <div key={title}>
                <b>{title}</b>
                <i>{sheet.signHint ?? (title === 'Giám đốc' ? '(Ký, họ tên, đóng dấu)' : '(Ký, họ tên)')}</i>
                {sheet.signerNames?.[i] && <span className="report-signer">{sheet.signerNames[i]}</span>}
              </div>
            ))}
          </div>
        )}
        {sheet.footer?.map((line) => <p key={line}>{line}</p>)}
      </div>
    </article>
  );
}
