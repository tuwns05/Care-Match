import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { DatabaseEnvVariables, validateEnvironment } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';

export class CareRecordEnvVariables extends DatabaseEnvVariables {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  CARE_RECORD_SERVICE_PORT: number = SERVICE_PORTS['care-record-service'];

  @IsOptional()
  @IsString()
  CARE_RECORD_DB_NAME: string = 'care_record_db';

  @IsOptional()
  @IsString()
  CARE_RECORD_DB_USER: string = 'care_record_role';

  @IsOptional()
  @IsString()
  CARE_RECORD_DB_PASSWORD: string = 'care_record_example_password';

  @IsOptional()
  @IsString()
  BOOKING_PROCESS_SERVICE_URL: string = 'http://127.0.0.1:3007';
}

export function validateCareRecordEnv(config: Record<string, unknown>): CareRecordEnvVariables {
  return validateEnvironment(config, CareRecordEnvVariables);
}
