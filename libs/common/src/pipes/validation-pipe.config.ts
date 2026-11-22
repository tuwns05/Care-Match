import {
  BadRequestException,
  ValidationError,
  ValidationPipe,
  ValidationPipeOptions,
} from '@nestjs/common';
import { FieldErrorDetail } from '@app/contracts';

function flattenValidationErrors(errors: ValidationError[], parentPath = ''): FieldErrorDetail[] {
  const details: FieldErrorDetail[] = [];

  for (const err of errors) {
    const fieldPath = parentPath ? `${parentPath}.${err.property}` : err.property;
    if (err.constraints) {
      for (const msg of Object.values(err.constraints)) {
        details.push({
          field: fieldPath,
          message: msg,
        });
      }
    }
    if (err.children && err.children.length > 0) {
      details.push(...flattenValidationErrors(err.children, fieldPath));
    }
  }

  return details;
}

export function createValidationPipe(options: ValidationPipeOptions = {}): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: {
      enableImplicitConversion: true,
    },
    exceptionFactory: (errors: ValidationError[]) => {
      const details = flattenValidationErrors(errors);
      return new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu đầu vào không hợp lệ',
        details,
      });
    },
    ...options,
  });
}
