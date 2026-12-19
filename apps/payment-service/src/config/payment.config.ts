import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { DatabaseEnvVariables, validateEnvironment } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';

export class PaymentEnvVariables extends DatabaseEnvVariables {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PAYMENT_SERVICE_PORT: number = SERVICE_PORTS['payment-service'];

  @IsOptional()
  @IsString()
  PAYMENT_DB_NAME: string = 'payment_db';

  @IsOptional()
  @IsString()
  PAYMENT_DB_USER: string = 'payment_role';

  @IsOptional()
  @IsString()
  PAYMENT_DB_PASSWORD: string = 'payment_example_password';

  @IsOptional()
  @IsString()
  BOOKING_PROCESS_SERVICE_URL: string = 'http://127.0.0.1:3007';

  @IsOptional()
  @IsString()
  PAYOS_CLIENT_ID: string = '';

  @IsOptional()
  @IsString()
  PAYOS_API_KEY: string = '';

  @IsOptional()
  @IsString()
  PAYOS_CHECKSUM_KEY: string = '';

  @IsOptional()
  @IsString()
  PAYOS_API_URL: string = 'https://api-merchant.payos.vn';

  @IsOptional()
  @IsString()
  FRONTEND_URL: string = 'http://localhost:5173';
}

export function validatePaymentEnv(config: Record<string, unknown>): PaymentEnvVariables {
  return validateEnvironment(config, PaymentEnvVariables);
}
