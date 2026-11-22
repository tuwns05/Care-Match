import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { BaseEnvironmentVariables, validateEnvironment } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';

export class SchedulingEnvVariables extends BaseEnvironmentVariables {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  SCHEDULING_SERVICE_PORT: number = SERVICE_PORTS['scheduling-service'];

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
  SCHEDULING_DB_SCHEMA: string = 'scheduling_db';

  @IsOptional()
  @IsString()
  SCHEDULING_DB_USER: string = 'scheduling_role';

  @IsOptional()
  @IsString()
  SCHEDULING_DB_PASSWORD: string = 'scheduling_example_password';

  @IsOptional()
  @IsString()
  REDIS_URL: string = 'redis://127.0.0.1:6379';
}

export function validateSchedulingEnv(config: Record<string, unknown>): SchedulingEnvVariables {
  return validateEnvironment(config, SchedulingEnvVariables);
}
