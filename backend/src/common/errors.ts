import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';

/** Thông báo lỗi bằng tiếng Việt cho người dùng cuối; FE hiện nguyên văn. */
export const badRequest = (message: string) => new BadRequestException(message);
export const notFound = (message: string) => new NotFoundException(message);
export const conflict = (message: string) => new ConflictException(message);
export const forbidden = (message = 'Bạn không có quyền thực hiện thao tác này.') => new ForbiddenException(message);
export const unauthorized = (message = 'Chưa đăng nhập hoặc phiên đã hết hạn.') => new UnauthorizedException(message);
