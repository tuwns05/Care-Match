import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { BaseEnvironmentVariables, validateEnvironment } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';

export class BookingEnvVariables extends BaseEnvironmentVariables {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  BOOKING_PROCESS_SERVICE_PORT: number = SERVICE_PORTS['booking-process-service'];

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
  BOOKING_DB_SCHEMA: string = 'booking_db';

  @IsOptional()
  @IsString()
  BOOKING_DB_USER: string = 'booking_role';

  @IsOptional()
  @IsString()
  BOOKING_DB_PASSWORD: string = 'booking_example_password';

  @IsOptional()
  @IsString()
  REDIS_URL: string = 'redis://127.0.0.1:6379';

  @IsOptional()
  @IsString()
  QDRANT_URL: string = 'http://127.0.0.1:6333';

  @IsOptional()
  @IsString()
  QDRANT_COLLECTION: string = 'caregivers';

  @IsOptional()
  @IsString()
  EMBEDDING_URL: string = 'http://127.0.0.1:8080';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  EMBEDDING_TIMEOUT_MS: number = 3000;

  @IsOptional()
  @IsIn(['simple', 'qdrant'])
  MATCHING_MODE: string = 'simple';

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  SIMILARITY_LOW: number = 0.3;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  SIMILARITY_HIGH: number = 0.8;
}

export function validateBookingEnv(config: Record<string, unknown>): BookingEnvVariables {
  return validateEnvironment(config, BookingEnvVariables);
}
