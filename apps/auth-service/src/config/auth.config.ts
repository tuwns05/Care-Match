import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { BaseEnvironmentVariables, validateEnvironment } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';

export class AuthEnvVariables extends BaseEnvironmentVariables {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  AUTH_SERVICE_PORT: number = SERVICE_PORTS['auth-service'];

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
  AUTH_DB_SCHEMA: string = 'auth_db';

  @IsOptional()
  @IsString()
  AUTH_DB_USER: string = 'auth_role';

  @IsOptional()
  @IsString()
  AUTH_DB_PASSWORD: string = 'auth_example_password';

  @IsOptional()
  @IsString()
  REDIS_URL: string = 'redis://127.0.0.1:6379';
}

export function validateAuthEnv(config: Record<string, unknown>): AuthEnvVariables {
  return validateEnvironment(config, AuthEnvVariables);
}
