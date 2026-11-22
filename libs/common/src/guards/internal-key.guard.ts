import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import { INTERNAL_KEY_HEADER } from '@app/contracts';

@Injectable()
export class InternalKeyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const providedKey = request.headers[INTERNAL_KEY_HEADER];
    const expectedKey = process.env.INTERNAL_API_KEY;

    if (!expectedKey || !providedKey || providedKey !== expectedKey) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'INVALID_INTERNAL_KEY',
        message: 'Khóa xác thực nội bộ không hợp lệ hoặc bị thiếu',
        details: [],
      });
    }

    return true;
  }
}
