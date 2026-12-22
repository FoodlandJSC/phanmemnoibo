import { Injectable, Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { badRequest } from '@/common/errors';
import { loadEnv } from '@/config/env';

/** Thư đã "gửi" khi chạy kiểm thử (không có SMTP): test đọc mã ở đây. */
export const outbox: { to: string; subject: string; text: string }[] = [];

/** Gửi email qua SMTP của công ty (hoặc Gmail dùng mật khẩu ứng dụng). Cấu hình trong .env, xem deploy/.env.example. */
@Injectable()
export class MailService {
  private readonly logger = new Logger('Mail');
  private transport: Transporter | undefined;

  /** Đã cấu hình SMTP thật chưa. Chưa thì dev chỉ ghi nhật ký, production không gửi được. */
  get configured() {
    return loadEnv().SMTP_HOST !== '';
  }

  async send(to: string, subject: string, text: string): Promise<void> {
    const env = loadEnv();
    if (!this.configured) {
      if (env.NODE_ENV === 'test') {
        outbox.push({ to, subject, text });
        return;
      }
      if (env.NODE_ENV === 'production') throw badRequest('Chưa cấu hình gửi email trên máy chủ (SMTP_HOST). Hãy báo quản trị viên.');
      this.logger.warn(`[chưa cấu hình SMTP, chỉ dev] Thư tới ${to}: ${subject}\n${text}`);
      return;
    }
    this.transport ??= createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE === '' ? env.SMTP_PORT === 465 : env.SMTP_SECURE === 'true',
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    });
    await this.transport.sendMail({ from: env.MAIL_FROM, to, subject, text });
  }
}
