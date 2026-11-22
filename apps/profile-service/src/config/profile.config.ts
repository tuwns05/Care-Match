import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { BaseEnvironmentVariables, validateEnvironment } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';

export class ProfileEnvVariables extends BaseEnvironmentVariables {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PROFILE_SERVICE_PORT: number = SERVICE_PORTS['profile-service'];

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
  PROFILE_DB_SCHEMA: string = 'profile_db';

  @IsOptional()
  @IsString()
  PROFILE_DB_USER: string = 'profile_role';

  @IsOptional()
  @IsString()
  PROFILE_DB_PASSWORD: string = 'profile_example_password';
}

export function validateProfileEnv(config: Record<string, unknown>): ProfileEnvVariables {
  return validateEnvironment(config, ProfileEnvVariables);
}
