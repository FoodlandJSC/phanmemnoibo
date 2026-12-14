import { ArgumentsHost, Catch, HttpException, HttpStatus, Logger, type ExceptionFilter } from '@nestjs/common';
import type { FastifyReply } from 'fastify';

interface PgError {
  code?: string;
  constraint?: string;
  detail?: string;
  message: string;
}

/** Lỗi trả về luôn có dạng { message }. Lỗi CSDL được đổi thành câu tiếng Việt, không lộ chi tiết nội bộ. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost) {
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    if (exception instanceof HttpException) {
      const body = exception.getResponse();
      const message = typeof body === 'string' ? body : ((body as { message?: string | string[] }).message ?? exception.message);
      return reply.status(exception.getStatus()).send({ message: Array.isArray(message) ? message.join('\n') : message });
    }
    const pg = exception as PgError;
    switch (pg.code) {
      case '23505':
        return reply.status(HttpStatus.CONFLICT).send({ message: 'Dữ liệu đã tồn tại (trùng mã, số chứng từ hoặc giá trị phải duy nhất).' });
      case '23503':
        return reply.status(HttpStatus.CONFLICT).send({ message: 'Dữ liệu đang được dùng ở nơi khác hoặc tham chiếu tới dữ liệu không tồn tại.' });
      case '23514':
      case '23502':
        return reply.status(HttpStatus.BAD_REQUEST).send({ message: `Dữ liệu không hợp lệ (${pg.constraint ?? 'vi phạm ràng buộc'}).` });
      case 'P0001': // RAISE EXCEPTION trong trigger kiểm tra (vd phân bổ kho)
        return reply.status(HttpStatus.BAD_REQUEST).send({ message: pg.message });
      default:
        this.logger.error(exception instanceof Error ? (exception.stack ?? exception.message) : String(exception));
        return reply.status(HttpStatus.INTERNAL_SERVER_ERROR).send({ message: 'Lỗi hệ thống, vui lòng thử lại hoặc báo quản trị viên.' });
    }
  }
}
