import { useEffect, useState } from 'react';
import { LockOutlined, SaveOutlined, UnlockOutlined } from '@ant-design/icons';
import type { Dayjs } from 'dayjs';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, ISO_DATE } from '@/shared/lib/format';
import { Alert, Button, DatePicker, Spin, useAppApi } from '@/shared/ui';
import { usePeriod, useSetLock, useSetOpeningDate } from '../hooks/usePeriod';

/** Hệ thống → Khóa sổ. Một CSDL chạy liên tục qua các năm; cuối năm khóa sổ để không ai sửa số đã chốt. */
export function PeriodPage() {
  const { message, modal } = useAppApi();
  const period = usePeriod();
  const setLock = useSetLock();
  const setOpening = useSetOpeningDate();
  const [lockTo, setLockTo] = useState<Dayjs | null>(null);
  const [openingAt, setOpeningAt] = useState<Dayjs | null>(null);

  useEffect(() => {
    if (!period.data) return;
    // Gợi ý khóa hết năm trước, là việc làm đầu năm.
    setLockTo(dayjs(period.data.lockDate ?? dayjs().subtract(1, 'year').endOf('year').format(ISO_DATE)));
    setOpeningAt(dayjs(period.data.openingDate));
  }, [period.data]);

  if (!period.data) return <Spin />;
  const { lockDate, openingDate } = period.data;
  const run = async (action: Promise<unknown>, done: string) => {
    try {
      await action;
      message.success(done);
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được.');
    }
  };

  const lock = () =>
    lockTo &&
    modal.confirm({
      title: `Khóa sổ đến hết ngày ${lockTo.format('DD/MM/YYYY')}?`,
      content: 'Chứng từ có ngày hạch toán từ ngày này trở về trước sẽ không thêm, sửa, xóa được cho tới khi mở khóa.',
      okText: 'Khóa sổ',
      cancelText: 'Không',
      onOk: () => run(setLock.mutateAsync(lockTo.format(ISO_DATE)), 'Đã khóa sổ.'),
    });
  const unlock = () =>
    modal.confirm({
      title: 'Mở khóa sổ?',
      content: `Chứng từ từ ${fmtDate(lockDate)} trở về trước sẽ sửa được trở lại. Nhớ khóa lại sau khi sửa xong.`,
      okText: 'Mở khóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: () => run(setLock.mutateAsync(null), 'Đã mở khóa sổ.'),
    });

  return (
    <div className="page">
      <h1 className="page-title">Khóa sổ</h1>
      <div style={{ maxWidth: 760, display: 'grid', gap: 16 }}>
        <Alert
          type={lockDate ? 'success' : 'info'}
          showIcon
          icon={lockDate ? <LockOutlined /> : <UnlockOutlined />}
          message={lockDate ? `Đã khóa sổ đến hết ngày ${fmtDate(lockDate)}` : 'Chưa khóa sổ'}
          description={
            lockDate
              ? 'Chứng từ có ngày hạch toán từ ngày này trở về trước không thêm, sửa, xóa được. Chứng từ sau ngày này làm bình thường.'
              : 'Mọi chứng từ đều sửa được. Cuối năm khóa sổ ngày 31/12 để giữ nguyên số liệu năm đã chốt.'
          }
        />
        <div className="filter-bar">
          <label htmlFor="lock-to">Khóa sổ đến hết ngày</label>
          <DatePicker id="lock-to" size="small" format="DD/MM/YYYY" allowClear={false} value={lockTo} disabledDate={(d) => d.isAfter(dayjs(), 'day')} onChange={setLockTo} />
          <Button type="primary" icon={<LockOutlined />} disabled={!lockTo || lockTo.format(ISO_DATE) === lockDate} loading={setLock.isPending} onClick={lock}>
            Khóa sổ
          </Button>
          <Button danger icon={<UnlockOutlined />} disabled={!lockDate} loading={setLock.isPending} onClick={unlock}>
            Mở khóa
          </Button>
        </div>
        <p className="transfer-hint">
          Phần mềm chạy một bộ dữ liệu liên tục qua các năm, không tách mỗi năm một bộ. Số dư đầu năm sau tự lấy từ cuối năm trước, không phải nhập lại.
          Sau khi khóa sổ cuối năm, chạy sao lưu ngay (<code>docker compose run --rm backup now</code>) để lưu file chốt năm.
        </p>

        <div className="filter-bar">
          <label htmlFor="opening-at">Ngày của số dư đầu kỳ</label>
          <DatePicker id="opening-at" size="small" format="DD/MM/YYYY" allowClear={false} disabled={!!lockDate} value={openingAt} onChange={setOpeningAt} />
          <Button
            icon={<SaveOutlined />}
            disabled={!!lockDate || !openingAt || openingAt.format(ISO_DATE) === openingDate}
            loading={setOpening.isPending}
            onClick={() => openingAt && void run(setOpening.mutateAsync(openingAt.format(ISO_DATE)), 'Đã lưu ngày số dư đầu kỳ.')}
          >
            Lưu
          </Button>
        </div>
        <p className="transfer-hint">
          Ngày bạn nhập số dư ban đầu (tồn kho, công nợ), thường là 31/12 năm trước ngày bắt đầu dùng phần mềm. Dùng để tính tuổi nợ của các khoản công nợ đầu kỳ và làm ngày mặc định khi nhập tồn kho đầu kỳ.
          {lockDate ? ' Đã khóa sổ nên không đổi được: mở khóa trước.' : ''}
        </p>
      </div>
    </div>
  );
}
