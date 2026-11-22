import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { BaseEnvironmentVariables, validateEnvironment } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';

export class CareRecordEnvVariables extends BaseEnvironmentVariables {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  CARE_RECORD_SERVICE_PORT: number = SERVICE_PORTS['care-record-service'];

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
  CARE_RECORD_DB_SCHEMA: string = 'care_record_db';

  @IsOptional()
  @IsString()
  CARE_RECORD_DB_USER: string = 'care_record_role';

  @IsOptional()
  @IsString()
  CARE_RECORD_DB_PASSWORD: string = 'care_record_example_password';
}

export function validateCareRecordEnv(
  config: Record<string, unknown>,
): CareRecordEnvVariables {
  return validateEnvironment(config, CareRecordEnvVariables);
}
