import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { BaseEnvironmentVariables, validateEnvironment } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';

export class PaymentEnvVariables extends BaseEnvironmentVariables {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PAYMENT_SERVICE_PORT: number = SERVICE_PORTS['payment-service'];

  @IsOptional()
  @IsString()
  POSTGRES_HOST: string = '127.0.0.1';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  POSTGRES_PORT: number = 5432;

  @IsOptional()
  @IsString()
  POSTGRES_DB: string = 'care_platform';

  @IsOptional()
  @IsString()
  PAYMENT_DB_SCHEMA: string = 'payment_db';

  @IsOptional()
  @IsString()
  PAYMENT_DB_USER: string = 'payment_role';

  @IsOptional()
  @IsString()
  PAYMENT_DB_PASSWORD: string = 'payment_example_password';

  @IsOptional()
  @IsString()
  BOOKING_PROCESS_SERVICE_URL: string = 'http://127.0.0.1:3007';
}

export function validatePaymentEnv(config: Record<string, unknown>): PaymentEnvVariables {
  return validateEnvironment(config, PaymentEnvVariables);
}
