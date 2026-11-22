import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';
import { ErrorResponseBody, FieldErrorDetail } from '@app/contracts';

const DEFAULT_ERROR_MAP: Record<number, { code: string; message: string }> = {
  [HttpStatus.BAD_REQUEST]: {
    code: 'BAD_REQUEST',
    message: 'Yêu cầu không hợp lệ',
  },
  [HttpStatus.UNAUTHORIZED]: {
    code: 'UNAUTHORIZED',
    message: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ',
  },
  [HttpStatus.FORBIDDEN]: {
    code: 'FORBIDDEN',
    message: 'Bạn không có quyền thực hiện thao tác này',
  },
  [HttpStatus.NOT_FOUND]: {
    code: 'NOT_FOUND',
    message: 'Không tìm thấy tài nguyên yêu cầu',
  },
  [HttpStatus.CONFLICT]: {
    code: 'CONFLICT',
    message: 'Dữ liệu bị xung đột',
  },
  [HttpStatus.TOO_MANY_REQUESTS]: {
    code: 'RATE_LIMITED',
    message: 'Bạn đã gửi quá nhiều yêu cầu, vui lòng thử lại sau',
  },
  [HttpStatus.INTERNAL_SERVER_ERROR]: {
    code: 'INTERNAL_SERVER_ERROR',
    message: 'Lỗi hệ thống nội bộ',
  },
  [HttpStatus.NOT_IMPLEMENTED]: {
    code: 'NOT_IMPLEMENTED',
    message: 'Chức năng chưa được cài đặt',
  },
  [HttpStatus.SERVICE_UNAVAILABLE]: {
    code: 'SERVICE_UNAVAILABLE',
    message: 'Dịch vụ đích tạm thời không phản hồi',
  },
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = DEFAULT_ERROR_MAP[HttpStatus.INTERNAL_SERVER_ERROR].code;
    let message = DEFAULT_ERROR_MAP[HttpStatus.INTERNAL_SERVER_ERROR].message;
    let details: FieldErrorDetail[] = [];

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const fallback = DEFAULT_ERROR_MAP[statusCode] ?? {
        code: `HTTP_${statusCode}`,
        message: 'Đã xảy ra lỗi khi xử lý yêu cầu',
      };
      code = fallback.code;
      message = fallback.message;

      const res = exception.getResponse();
      if (typeof res === 'string') {
        if (!this.isDefaultEnglishStatusText(res)) {
          message = res;
        }
      } else if (typeof res === 'object' && res !== null) {
        const resObj = res as Record<string, unknown>;
        if (typeof resObj.code === 'string') {
          code = resObj.code;
        }
        if (Array.isArray(resObj.details)) {
          details = resObj.details as FieldErrorDetail[];
        }
        if (typeof resObj.message === 'string') {
          if (!this.isDefaultEnglishStatusText(resObj.message)) {
            message = resObj.message;
          }
        } else if (Array.isArray(resObj.message)) {
          code = 'VALIDATION_ERROR';
          message = 'Dữ liệu đầu vào không hợp lệ';
          if (details.length === 0) {
            details = resObj.message.map((msg) => ({
              field: 'unknown',
              message: String(msg),
            }));
          }
        }
      }
    }

    const body: ErrorResponseBody = {
      statusCode,
      code,
      message,
      details,
    };

    response.status(statusCode).json(body);
  }

  private isDefaultEnglishStatusText(msg: string): boolean {
    const englishDefaults = new Set([
      'Not Implemented',
      'Unauthorized',
      'Forbidden',
      'Not Found',
      'Bad Request',
      'Internal Server Error',
      'Service Unavailable',
      'Forbidden resource',
    ]);
    return englishDefaults.has(msg);
  }
}
