import type { CompanyBankAccount } from '@foodland/shared';
import { Alert, Button, Modal } from '@/shared/ui';

/** Chưa có dịch vụ ngân hàng điện tử nên không hiển thị số liệu nào (không mô phỏng). */
function NotConnected({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <Modal open title={title} width={520} onCancel={onClose} footer={<Button onClick={onClose}>Đóng</Button>}>
      <Alert type="info" showIcon message="Chưa kết nối ngân hàng điện tử. Số dư và giao dịch theo sổ sách xem ở mục Ngân hàng." />
    </Modal>
  );
}

export function BankBalanceLookup({ account, onClose }: { account: CompanyBankAccount; onClose: () => void }) {
  return <NotConnected title={`Tra cứu số dư tài khoản - ${account.accountNumber}`} onClose={onClose} />;
}

export function BankHistoryLookup({ account, onClose }: { account: CompanyBankAccount; onClose: () => void }) {
  return <NotConnected title={`Tra cứu lịch sử giao dịch - ${account.accountNumber}`} onClose={onClose} />;
}
