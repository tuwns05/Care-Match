import { HttpException, HttpStatus } from '@nestjs/common';
import { ErrorResponseBody, FieldErrorDetail } from '@app/contracts';

export class AppException extends HttpException {
  public readonly code: string;
  public readonly details: FieldErrorDetail[];

  constructor(
    statusCode: HttpStatus | number,
    code: string,
    message: string,
    details: FieldErrorDetail[] = [],
  ) {
    const body: ErrorResponseBody = {
      statusCode,
      code,
      message,
      details,
    };
    super(body, statusCode);
    this.code = code;
    this.details = details;
  }
}

export class NotImplementedAppException extends AppException {
  constructor(message = 'Chức năng này chưa được cài đặt ở giai đoạn hiện tại') {
    super(HttpStatus.NOT_IMPLEMENTED, 'NOT_IMPLEMENTED', message, []);
  }
}
