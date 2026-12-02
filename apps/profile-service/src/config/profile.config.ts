import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { DatabaseEnvVariables, validateEnvironment } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';

export class ProfileEnvVariables extends DatabaseEnvVariables {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PROFILE_SERVICE_PORT: number = SERVICE_PORTS['profile-service'];

  @IsOptional()
  @IsString()
  PROFILE_DB_NAME: string = 'profile_db';

  @IsOptional()
  @IsString()
  PROFILE_DB_USER: string = 'profile_role';

  @IsOptional()
  @IsString()
  PROFILE_DB_PASSWORD: string = 'profile_example_password';

  @IsOptional()
  @IsString()
  REDIS_URL: string = 'redis://127.0.0.1:6379';

  @IsOptional()
  @IsString()
  EKYC_SERVICE_URL: string = 'http://127.0.0.1:3009';

  @IsOptional()
  @IsString()
  AUTH_SERVICE_URL: string = 'http://127.0.0.1:3001';

  @IsOptional()
  @IsString()
  CERT_VERIFIER_PROVIDER: string = 'auto';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1000)
  @Max(60000)
  CERT_VERIFIER_TIMEOUT_MS: number = 10000;
}

export function validateProfileEnv(config: Record<string, unknown>): ProfileEnvVariables {
  return validateEnvironment(config, ProfileEnvVariables);
}
